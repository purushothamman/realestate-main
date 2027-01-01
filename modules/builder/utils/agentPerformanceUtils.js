/**
 * Shared pure helpers for Builder → Agent Performance & Deal Tracking UI (Phase 5).
 * Normalizes metrics across all three Phase 3 endpoints so My Agents,
 * Agents Directory → Appointed, and Agent Profile always display identical numbers.
 *
 * Also resolves authoritative property listing status without misclassifying
 * properties that have builder-attributed deals or multiple historical deals.
 */

export function toNonNegativeInt(val) {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.floor(num);
}

/**
 * Resolves normalized builder–agent relationship status across endpoint shapes.
 * Important: 'active' / 'former' takes precedence over historical requestStatus === 'accepted'.
 */
export function normalizeRelationshipStatus(agent) {
  if (!agent) return 'none';
  const raw = String(agent.relationshipStatus || '').trim().toLowerCase();
  if (raw === 'active' || raw === 'former' || raw === 'unaffiliated_history') {
    return raw;
  }
  if (agent.isConnected === true) return 'active';
  if (agent.isFormer === true) return 'former';
  return 'none';
}

/**
 * Normalizes performance metrics across:
 *   1. GET /api/builder/assign-agent/agents  (deals, totalDealsClosed, soldCount, rentedCount, assignedListingsCount)
 *   2. GET /api/builder/agents               (dealsClosed, soldCount, rentedCount, builderAssignedListingsCount)
 *   3. GET /api/builder/agents/:id/performance (totalDealsClosed, soldDealsCount, rentedDealsCount, assignedListingsCount)
 */
export function normalizeAgentPerformanceMetrics(agent) {
  if (!agent) {
    return {
      totalDeals: 0,
      soldDeals: 0,
      rentedDeals: 0,
      assignedListings: 0,
      activeListings: 0,
      soldListings: 0,
      rentedListings: 0,
      currentActiveAssignments: 0,
      historicalAssignments: 0,
      relationshipStatus: 'none',
    };
  }

  return {
    totalDeals: toNonNegativeInt(
      agent.totalDealsClosed ?? agent.dealsClosed ?? agent.deals ?? 0
    ),
    soldDeals: toNonNegativeInt(
      agent.soldDealsCount ?? agent.soldCount ?? 0
    ),
    rentedDeals: toNonNegativeInt(
      agent.rentedDealsCount ?? agent.rentedCount ?? 0
    ),
    assignedListings: toNonNegativeInt(
      agent.assignedListingsCount ?? agent.builderAssignedListingsCount ?? 0
    ),
    activeListings: toNonNegativeInt(agent.activeListingsCount ?? 0),
    soldListings: toNonNegativeInt(agent.soldListingsCount ?? 0),
    rentedListings: toNonNegativeInt(agent.rentedListingsCount ?? 0),
    currentActiveAssignments: toNonNegativeInt(
      agent.currentActiveAssignmentsCount ?? 0
    ),
    historicalAssignments: toNonNegativeInt(
      agent.historicalAssignmentsCount ?? 0
    ),
    relationshipStatus: normalizeRelationshipStatus(agent),
  };
}

/**
 * Normalizes agent profile fields across My Agents (avatar, spec, exp)
 * and Agents Directory / Performance (profileImage, professionalTitle, experienceYears).
 */
export function normalizeAgentProfilePayload(agent) {
  if (!agent) return null;
  const metrics = normalizeAgentPerformanceMetrics(agent);
  const expRaw = agent.experienceYears ?? agent.exp;
  const experienceYears =
    expRaw !== null && expRaw !== undefined && Number.isFinite(Number(expRaw))
      ? Math.max(0, Number(expRaw))
      : null;

  return {
    id: agent.id !== undefined && agent.id !== null ? String(agent.id) : '',
    name: agent.name || 'Agent',
    email: agent.email || '',
    phone: agent.phone || '',
    profileImage: agent.profileImage ?? agent.avatar ?? null,
    professionalTitle: agent.professionalTitle || agent.spec || 'Real Estate Agent',
    agencyName: agent.agencyName || null,
    licenseId: agent.licenseId || null,
    experienceYears,
    city: agent.city && agent.city !== '—' ? agent.city : '',
    aboutMe: agent.aboutMe || '',
    relationshipStatus: metrics.relationshipStatus,
    hiredAt: agent.hiredAt || agent.connectedAt || null,
    removedAt: agent.removedAt || null,
    reactivatedAt: agent.reactivatedAt || null,
    builderAssignedOriginCount: toNonNegativeInt(
      agent.builderAssignedOriginCount ?? 0
    ),
    agentSubmittedOriginCount: toNonNegativeInt(
      agent.agentSubmittedOriginCount ?? 0
    ),
    metrics,
  };
}

/**
 * Resolves authoritative current property status strictly from `listing.status`
 * and computes transparent deal-attribution messaging from `listing.dealsSummary`.
 *
 * Guarantees:
 * - An 'active' property is NEVER displayed as Sold/Rented even if past/builder deals exist.
 * - Multiple deals on one property (e.g. rented → rented → sold) report the current status
 *   from `listing.status` plus a separate multi-deal summary line.
 * - Builder-attributed deals are clearly labeled as not credited to the agent.
 */
export function resolveListingDisplayStatus(listing) {
  const rawStatus = String(listing?.status || '').trim().toLowerCase();
  let statusKey = rawStatus || 'active';
  let label = 'Active';
  let tone = 'green';

  if (statusKey === 'active') {
    label = 'Active';
    tone = 'green';
  } else if (statusKey === 'sold') {
    label = 'Sold';
    tone = 'blue';
  } else if (statusKey === 'rented') {
    label = 'Rented';
    tone = 'amber';
  } else {
    label = rawStatus.charAt(0).toUpperCase() + rawStatus.slice(1);
    tone = 'neutral';
  }

  const ds = listing?.dealsSummary || {};
  const agentAttributedCount = toNonNegativeInt(ds.agentAttributedCount ?? 0);
  const agentSoldCount = toNonNegativeInt(ds.agentSoldCount ?? 0);
  const agentRentedCount = toNonNegativeInt(ds.agentRentedCount ?? 0);
  const builderClosedCount = toNonNegativeInt(ds.builderClosedCount ?? 0);
  const totalClosedCount = toNonNegativeInt(
    ds.totalClosedCount ?? agentAttributedCount + builderClosedCount
  );
  const latestDeal = ds.latestDeal || null;

  let badgeText = null;
  let badgeTone = 'neutral';

  if (statusKey === 'sold' || statusKey === 'rented') {
    if (latestDeal && latestDeal.creditedToThisAgent) {
      badgeText =
        latestDeal.dealType === 'sold'
          ? 'Sold · Credited to Agent'
          : 'Rented · Credited to Agent';
      badgeTone = 'green';
    } else if (latestDeal && latestDeal.attributedToRole === 'builder') {
      badgeText = 'Closed by Builder · Not credited to agent';
      badgeTone = 'amber';
    } else if (agentAttributedCount > 0) {
      badgeText = 'Credited to Agent';
      badgeTone = 'green';
    } else {
      badgeText = 'Closed · No agent deal credited';
      badgeTone = 'neutral';
    }
  } else if (statusKey === 'active' && totalClosedCount > 0) {
    const dealWord = totalClosedCount === 1 ? 'deal' : 'deals';
    badgeText = `Past ${dealWord}: ${totalClosedCount} (${agentAttributedCount} agent · ${builderClosedCount} builder)`;
    badgeTone = 'neutral';
  }

  let historySummary = null;
  if (totalClosedCount > 1) {
    historySummary = `${totalClosedCount} total deals (${agentAttributedCount} agent · ${builderClosedCount} builder)`;
  }

  return {
    key: statusKey,
    label,
    tone,
    attribution: {
      agentAttributedCount,
      agentSoldCount,
      agentRentedCount,
      builderClosedCount,
      totalClosedCount,
      latestDeal,
      badgeText,
      badgeTone,
      historySummary,
    },
  };
}

/**
 * Formats assignment origin value from `property_agent_assignments.assignment_origin`.
 */
export function formatAssignmentOrigin(origin) {
  const raw = String(origin || '').trim().toLowerCase();
  if (raw === 'agent_submission_approved') return 'Agent Submitted';
  if (raw === 'builder_assigned') return 'Builder Assigned';
  return 'Assigned';
}

/**
 * Safely formats an ISO timestamp/date string into a compact readable date.
 */
export function formatDealDate(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}
