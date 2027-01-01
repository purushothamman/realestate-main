/**
 * Frontend helpers for Phase 4 explicit deal attribution when closing an inquiry deal
 * via `PUT /api/inquiries/:id/close-deal`.
 *
 * Uses existing Phase 3 backend endpoints without silent attribution defaults.
 */

export function normalizeActorRole(rawRole) {
  const r = String(rawRole || '').trim().toLowerCase();
  if (r === 'builder' || r === 'developer') return 'builder';
  if (r === 'agent') return 'agent';
  return r;
}

function parsePositiveInt(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/**
 * Determines whether the Confirm Close Deal action is allowed for the current actor
 * and UI selection state. Never allows silent defaulting for builders or missing agent selection.
 */
export function canConfirmDealClosure({
  actorRole,
  actorUserId,
  selectedAttributionRole,
  selectedAgentId,
  eligibleAgents = [],
  isSubmitting = false,
}) {
  if (isSubmitting) return false;
  const role = normalizeActorRole(actorRole);

  if (role === 'agent') {
    const selfId = parsePositiveInt(actorUserId);
    return (
      selfId !== null &&
      selectedAttributionRole === 'agent' &&
      parsePositiveInt(selectedAgentId) === selfId
    );
  }

  if (role === 'builder') {
    if (selectedAttributionRole === 'builder') {
      return true;
    }
    if (selectedAttributionRole === 'agent') {
      const chosenId = parsePositiveInt(selectedAgentId);
      if (chosenId === null) return false;
      return eligibleAgents.some((a) => parsePositiveInt(a?.id) === chosenId);
    }
    return false;
  }

  return false;
}

/**
 * Builds the exact Phase 3 request body for `PUT /api/inquiries/:id/close-deal`.
 * Throws a descriptive error if attribution requirements are not satisfied.
 */
export function buildCloseDealPayload({
  actorRole,
  actorUserId,
  selectedAttributionRole,
  selectedAgentId,
}) {
  const role = normalizeActorRole(actorRole);

  if (role === 'agent') {
    const selfId = parsePositiveInt(actorUserId);
    if (selfId === null) {
      throw new Error('Logged-in agent ID is missing.');
    }
    if (
      selectedAttributionRole &&
      (selectedAttributionRole !== 'agent' ||
        (selectedAgentId != null && parsePositiveInt(selectedAgentId) !== selfId))
    ) {
      throw new Error('Agents can only attribute inquiry deals to themselves.');
    }
    return {
      attributedToRole: 'agent',
      attributedAgentId: selfId,
    };
  }

  if (role === 'builder') {
    if (selectedAttributionRole === 'builder') {
      return {
        attributedToRole: 'builder',
      };
    }
    if (selectedAttributionRole === 'agent') {
      const agentId = parsePositiveInt(selectedAgentId);
      if (agentId === null) {
        throw new Error('Please select an eligible agent before confirming.');
      }
      return {
        attributedToRole: 'agent',
        attributedAgentId: agentId,
      };
    }
    throw new Error('Please choose whether to attribute this deal to Builder or Agent.');
  }

  throw new Error('Only builders and agents can close inquiry deals.');
}

async function fetchJsonWithAuth(url, token, fetchImpl = fetch) {
  const res = await fetchImpl(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.success === false) {
    throw new Error(data?.message || `Request failed (${res.status})`);
  }
  return data;
}

/**
 * Resolves ONLY the agents who are eligible to be credited for `propertyId`
 * under the currently authenticated builder, reusing existing Phase 3 endpoints:
 *   1. `GET /api/builder/assign-agent/assignments` (active property -> agent map)
 *   2. `GET /api/builder/agents/performance?relationshipStatus=all` (all builder-associated agents)
 *   3. `GET /api/builder/agents/:agentId/listings` (verifies exact property assignment + origin)
 *
 * Matches backend `requirePropertyAssignment: true` rules so appointed agents who were
 * never assigned to `propertyId` are NOT mistakenly shown as eligible.
 */
export async function fetchEligibleAgentsForProperty({
  apiBaseUrl,
  token,
  propertyId,
  fetchImpl = fetch,
}) {
  const targetPropId = parsePositiveInt(propertyId);
  if (!targetPropId) {
    return [];
  }
  if (!token) {
    throw new Error('Authentication required');
  }

  const [assignmentsData, firstPerfPage] = await Promise.all([
    fetchJsonWithAuth(`${apiBaseUrl}/builder/assign-agent/assignments`, token, fetchImpl),
    fetchJsonWithAuth(
      `${apiBaseUrl}/builder/agents/performance?relationshipStatus=all&page=1&limit=50`,
      token,
      fetchImpl
    ),
  ]);

  const activeMap = assignmentsData?.assignments || {};
  const activeAgentId = parsePositiveInt(activeMap[String(targetPropId)]);

  const allPerfAgents = Array.isArray(firstPerfPage?.agents) ? [...firstPerfPage.agents] : [];
  let currentPage = 1;
  let hasMore = Boolean(firstPerfPage?.pagination?.hasMore);
  while (hasMore && currentPage < 10) {
    currentPage += 1;
    const nextData = await fetchJsonWithAuth(
      `${apiBaseUrl}/builder/agents/performance?relationshipStatus=all&page=${currentPage}&limit=50`,
      token,
      fetchImpl
    );
    if (Array.isArray(nextData?.agents)) {
      allPerfAgents.push(...nextData.agents);
    }
    hasMore = Boolean(nextData?.pagination?.hasMore);
  }

  // Only agents who have at least one assignment under this builder (or match activeAgentId)
  // can possibly hold a `property_agent_assignments` row for `targetPropId`.
  const candidates = allPerfAgents.filter((a) => {
    const aid = parsePositiveInt(a?.id);
    if (!aid) return false;
    if (aid === activeAgentId) return true;
    return Number(a?.assignedListingsCount || 0) > 0;
  });

  const eligibleResults = await Promise.all(
    candidates.map(async (agent) => {
      const aid = parsePositiveInt(agent.id);
      let matchedListing = null;
      let page = 1;
      let moreListings = true;

      while (moreListings && page <= 10) {
        const listData = await fetchJsonWithAuth(
          `${apiBaseUrl}/builder/agents/${aid}/listings?status=all&page=${page}&limit=50`,
          token,
          fetchImpl
        );
        const rows = Array.isArray(listData?.listings) ? listData.listings : [];
        matchedListing = rows.find((item) => parsePositiveInt(item?.id) === targetPropId) || null;
        if (matchedListing) break;
        moreListings = Boolean(listData?.pagination?.hasMore);
        page += 1;
      }

      if (!matchedListing && aid !== activeAgentId) {
        return null;
      }

      const assignment = matchedListing?.assignment || null;
      const origin = assignment?.origin || 'builder_assigned';
      const assignmentStatus =
        aid === activeAgentId ? 'active' : assignment?.status || 'ended';
      const relStatus = agent.relationshipStatus || 'active';

      // Match backend validation: requires builder_agents relationship (active or former)
      // OR an approved agent-submitted assignment on this property.
      const hasValidRelationship =
        relStatus === 'active' ||
        relStatus === 'former' ||
        origin === 'agent_submission_approved' ||
        (Array.isArray(assignment?.history) &&
          assignment.history.some((h) => h?.origin === 'agent_submission_approved'));

      if (!hasValidRelationship) {
        return null;
      }

      return {
        id: aid,
        name: agent.name || 'Agent',
        email: agent.email || '',
        phone: agent.phone || '',
        profileImage: agent.profileImage || null,
        professionalTitle: agent.professionalTitle || 'Agent',
        agencyName: agent.agencyName || null,
        relationshipStatus: relStatus,
        assignmentStatus,
        assignmentOrigin: origin,
        isCurrentlyAssigned: assignmentStatus === 'active',
      };
    })
  );

  const filtered = eligibleResults.filter(Boolean);
  filtered.sort((a, b) => {
    if (a.isCurrentlyAssigned !== b.isCurrentlyAssigned) {
      return a.isCurrentlyAssigned ? -1 : 1;
    }
    return String(a.name).localeCompare(String(b.name));
  });

  return filtered;
}
