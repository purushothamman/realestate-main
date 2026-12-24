const pool = require('../config/db');
const { EMIRATE_LABELS, toNumericPrice } = require('../utils/uaePropertyUtils');
const { triggerSimilarityRefreshAfterWrite } = require('./propertySimilarityService');
const { invalidateInventoryRecommendationCache } = require('../utils/recommendationCache');

const VALID_RELATIONSHIP_FILTERS = new Set(['all', 'active', 'former']);
const VALID_LISTING_STATUS_FILTERS = new Set(['all', 'active', 'sold', 'rented']);
const VALID_ORIGIN_FILTERS = new Set(['all', 'builder_assigned', 'agent_submission_approved']);
const VALID_SORT_OPTIONS = new Set(['newest', 'oldest', 'price_asc', 'price_desc']);
const VALID_DEAL_TYPES = new Set(['sold', 'rented']);
const VALID_ATTRIBUTION_ROLES = new Set(['builder', 'agent']);

class ServiceError extends Error {
  constructor(status, message, code = null) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function parsePositiveInt(raw, label) {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    throw new ServiceError(400, `${label} must be a positive integer`);
  }
  return n;
}

function parsePagination(rawPage, rawLimit, defaultLimit = 20, maxLimit = 50) {
  const page = rawPage === undefined || rawPage === null || rawPage === ''
    ? 1
    : Number(rawPage);
  const limit = rawLimit === undefined || rawLimit === null || rawLimit === ''
    ? defaultLimit
    : Number(rawLimit);

  if (!Number.isInteger(page) || page < 1) {
    throw new ServiceError(400, 'page must be a positive integer');
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > maxLimit) {
    throw new ServiceError(400, `limit must be an integer between 1 and ${maxLimit}`);
  }
  return { page, limit, offset: (page - 1) * limit };
}

function toMysqlDateTime(raw) {
  if (raw === undefined || raw === null || raw === '') return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) {
    throw new ServiceError(400, 'closedAt must be a valid date/timestamp');
  }
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

function emptyMetrics() {
  return {
    totalAssignedListings: 0,
    activeListingsCount: 0,
    soldListingsCount: 0,
    rentedListingsCount: 0,
    currentActiveAssignmentsCount: 0,
    historicalAssignmentsCount: 0,
    builderAssignedOriginCount: 0,
    agentSubmittedOriginCount: 0,
    totalDealsClosed: 0,
    soldDealsCount: 0,
    rentedDealsCount: 0,
  };
}

/**
 * Computes strictly builder-scoped assignment listing counts and explicitly
 * attributed non-voided deal counts for one or more agents.
 * Builder-closed deals (attributed_to_role = 'builder', attributed_agent_id IS NULL)
 * and voided deals (deal_status = 'voided') are strictly excluded from agent counts.
 */
async function getBuilderScopedAgentMetricsMap(builderId, agentIds = null) {
  const map = new Map();
  if (Array.isArray(agentIds) && agentIds.length === 0) {
    return map;
  }

  const hasFilter = Array.isArray(agentIds) && agentIds.length > 0;
  const numericAgentIds = hasFilter
    ? Array.from(new Set(agentIds.map((id) => Number(id)).filter((n) => Number.isInteger(n) && n > 0)))
    : null;

  if (hasFilter && numericAgentIds.length === 0) {
    return map;
  }

  const assignWhere = hasFilter
    ? 'paa.builder_id = ? AND paa.agent_id IN (?)'
    : 'paa.builder_id = ?';
  const assignParams = hasFilter ? [builderId, numericAgentIds] : [builderId];

  const [listingRows] = await pool.query(
    `SELECT
       paa.agent_id,
       COUNT(DISTINCT paa.property_id) AS total_assigned_listings,
       COUNT(DISTINCT CASE WHEN p.status = 'active' THEN paa.property_id END) AS active_listings_count,
       COUNT(DISTINCT CASE WHEN p.status = 'sold' THEN paa.property_id END) AS sold_listings_count,
       COUNT(DISTINCT CASE WHEN p.status = 'rented' THEN paa.property_id END) AS rented_listings_count,
       COUNT(DISTINCT CASE WHEN paa.status = 'active' THEN paa.property_id END) AS current_active_assignments_count,
       COUNT(DISTINCT CASE WHEN paa.status = 'ended' THEN paa.property_id END) AS historical_assignments_count,
       COUNT(DISTINCT CASE WHEN paa.assignment_origin = 'builder_assigned' THEN paa.property_id END) AS builder_assigned_origin_count,
       COUNT(DISTINCT CASE WHEN paa.assignment_origin = 'agent_submission_approved' THEN paa.property_id END) AS agent_submitted_origin_count
     FROM property_agent_assignments paa
     JOIN properties p ON p.id = paa.property_id AND p.uploaded_by = paa.builder_id
     WHERE ${assignWhere}
     GROUP BY paa.agent_id`,
    assignParams
  );

  for (const r of listingRows || []) {
    const key = Number(r.agent_id);
    const m = emptyMetrics();
    m.totalAssignedListings = Number(r.total_assigned_listings || 0);
    m.activeListingsCount = Number(r.active_listings_count || 0);
    m.soldListingsCount = Number(r.sold_listings_count || 0);
    m.rentedListingsCount = Number(r.rented_listings_count || 0);
    m.currentActiveAssignmentsCount = Number(r.current_active_assignments_count || 0);
    m.historicalAssignmentsCount = Number(r.historical_assignments_count || 0);
    m.builderAssignedOriginCount = Number(r.builder_assigned_origin_count || 0);
    m.agentSubmittedOriginCount = Number(r.agent_submitted_origin_count || 0);
    map.set(key, m);
  }

  const dealWhere = hasFilter
    ? "pd.builder_id = ? AND pd.deal_status = 'closed' AND pd.attributed_to_role = 'agent' AND pd.attributed_agent_id IN (?)"
    : "pd.builder_id = ? AND pd.deal_status = 'closed' AND pd.attributed_to_role = 'agent' AND pd.attributed_agent_id IS NOT NULL";
  const dealParams = hasFilter ? [builderId, numericAgentIds] : [builderId];

  const [dealRows] = await pool.query(
    `SELECT
       pd.attributed_agent_id AS agent_id,
       COUNT(*) AS total_deals_closed,
       SUM(CASE WHEN pd.deal_type = 'sold' THEN 1 ELSE 0 END) AS sold_deals_count,
       SUM(CASE WHEN pd.deal_type = 'rented' THEN 1 ELSE 0 END) AS rented_deals_count
     FROM property_deals pd
     WHERE ${dealWhere}
     GROUP BY pd.attributed_agent_id`,
    dealParams
  );

  for (const r of dealRows || []) {
    const key = Number(r.agent_id);
    if (!map.has(key)) map.set(key, emptyMetrics());
    const m = map.get(key);
    m.totalDealsClosed = Number(r.total_deals_closed || 0);
    m.soldDealsCount = Number(r.sold_deals_count || 0);
    m.rentedDealsCount = Number(r.rented_deals_count || 0);
  }

  return map;
}

async function assertBuilderAgentAssociation(builderId, agentId) {
  const [baRows] = await pool.query(
    `SELECT id, status, hired_at, removed_at, removed_by, reactivated_at
     FROM builder_agents
     WHERE builder_id = ? AND agent_id = ?
     LIMIT 1`,
    [builderId, agentId]
  );

  if (baRows.length > 0) {
    return {
      relationship: baRows[0],
      relationshipStatus: baRows[0].status,
    };
  }

  const [[hist]] = await pool.query(
    `SELECT
       (SELECT COUNT(*) FROM property_agent_assignments WHERE builder_id = ? AND agent_id = ?) AS assign_cnt,
       (SELECT COUNT(*) FROM property_deals WHERE builder_id = ? AND attributed_to_role = 'agent' AND attributed_agent_id = ?) AS deal_cnt`,
    [builderId, agentId, builderId, agentId]
  );

  if (Number(hist?.assign_cnt || 0) > 0 || Number(hist?.deal_cnt || 0) > 0) {
    return {
      relationship: null,
      relationshipStatus: 'unaffiliated_history',
    };
  }

  throw new ServiceError(404, 'Agent is not associated with your team');
}

function formatAgentProfileRow(row, metrics) {
  const m = metrics || emptyMetrics();
  return {
    id: Number(row.id),
    name: row.name || '',
    email: row.email || '',
    phone: row.phone || '',
    profileImage: row.profile_image || null,
    professionalTitle: row.professional_title || 'Agent',
    agencyName: row.agency_name || null,
    licenseId: row.license_id || null,
    experienceYears: row.experience_years !== null && row.experience_years !== undefined
      ? Number(row.experience_years)
      : null,
    city: row.city || '',
    aboutMe: row.about_me || '',
    relationshipStatus: row.relationship_status || 'unaffiliated_history',
    hiredAt: row.hired_at || null,
    removedAt: row.removed_at || null,
    reactivatedAt: row.reactivated_at || null,
    totalDealsClosed: m.totalDealsClosed,
    soldDealsCount: m.soldDealsCount,
    rentedDealsCount: m.rentedDealsCount,
    assignedListingsCount: m.totalAssignedListings,
    activeListingsCount: m.activeListingsCount,
    soldListingsCount: m.soldListingsCount,
    rentedListingsCount: m.rentedListingsCount,
    currentActiveAssignmentsCount: m.currentActiveAssignmentsCount,
    historicalAssignmentsCount: m.historicalAssignmentsCount,
    builderAssignedOriginCount: m.builderAssignedOriginCount,
    agentSubmittedOriginCount: m.agentSubmittedOriginCount,
  };
}

/**
 * GET /api/builder/agents/performance
 */
async function getBuilderAgentPerformanceList(builderId, query = {}) {
  const relationshipStatus = String(query.relationshipStatus || 'all').trim().toLowerCase();
  if (!VALID_RELATIONSHIP_FILTERS.has(relationshipStatus)) {
    throw new ServiceError(400, "relationshipStatus must be one of: 'all', 'active', 'former'");
  }

  const search = String(query.search || '').trim();
  const { page, limit, offset } = parsePagination(query.page, query.limit, 20, 50);

  let agentRows = [];
  if (relationshipStatus === 'active' || relationshipStatus === 'former') {
    const params = [builderId, relationshipStatus];
    let searchSql = '';
    if (search) {
      const like = `%${search}%`;
      searchSql = ` AND (u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ? OR a.agency_name LIKE ? OR a.city LIKE ? OR a.professional_title LIKE ?)`;
      params.push(like, like, like, like, like, like);
    }

    const [rows] = await pool.query(
      `SELECT
         u.id, u.name, u.email, u.phone, u.profile_image,
         a.professional_title, a.agency_name, a.license_id, a.experience_years, a.city, a.about_me,
         ba.status AS relationship_status,
         ba.hired_at, ba.removed_at, ba.reactivated_at
       FROM builder_agents ba
       JOIN users u ON u.id = ba.agent_id
       LEFT JOIN agents a ON a.user_id = u.id
       WHERE ba.builder_id = ? AND ba.status = ? AND u.role = 'agent'${searchSql}
       ORDER BY ba.status ASC, COALESCE(ba.removed_at, ba.hired_at) DESC, u.name ASC`,
      params
    );
    agentRows = rows || [];
  } else {
    const params = [builderId, builderId, builderId];
    let searchSql = '';
    if (search) {
      const like = `%${search}%`;
      searchSql = ` AND (u.name LIKE ? OR u.email LIKE ? OR u.phone LIKE ? OR a.agency_name LIKE ? OR a.city LIKE ? OR a.professional_title LIKE ?)`;
      params.push(like, like, like, like, like, like);
    }

    const [rows] = await pool.query(
      `SELECT
         u.id, u.name, u.email, u.phone, u.profile_image,
         a.professional_title, a.agency_name, a.license_id, a.experience_years, a.city, a.about_me,
         COALESCE(ba.status, 'unaffiliated_history') AS relationship_status,
         ba.hired_at, ba.removed_at, ba.reactivated_at
       FROM (
         SELECT agent_id FROM builder_agents WHERE builder_id = ?
         UNION
         SELECT agent_id FROM property_agent_assignments WHERE builder_id = ?
         UNION
         SELECT attributed_agent_id AS agent_id FROM property_deals
         WHERE builder_id = ? AND attributed_to_role = 'agent' AND attributed_agent_id IS NOT NULL
       ) rel
       JOIN users u ON u.id = rel.agent_id AND u.role = 'agent'
       LEFT JOIN builder_agents ba ON ba.builder_id = ? AND ba.agent_id = u.id
       LEFT JOIN agents a ON a.user_id = u.id
       WHERE 1=1${searchSql}
       ORDER BY FIELD(COALESCE(ba.status, 'unaffiliated_history'), 'active', 'former', 'unaffiliated_history'),
                COALESCE(ba.reactivated_at, ba.hired_at, ba.removed_at) DESC,
                u.name ASC`,
      [builderId, builderId, builderId, builderId, ...(search ? params.slice(3) : [])]
    );
    agentRows = rows || [];
  }

  // Summary across all builder-associated agents (independent of current filter/page)
  const [[summaryRow]] = await pool.query(
    `SELECT
       COUNT(CASE WHEN status = 'active' THEN 1 END) AS active_agents,
       COUNT(CASE WHEN status = 'former' THEN 1 END) AS former_agents,
       COUNT(*) AS team_total
     FROM builder_agents
     WHERE builder_id = ?`,
    [builderId]
  );

  const total = agentRows.length;
  const pagedRows = agentRows.slice(offset, offset + limit);
  const metricsMap = await getBuilderScopedAgentMetricsMap(
    builderId,
    pagedRows.map((r) => r.id)
  );

  const agents = pagedRows.map((row) =>
    formatAgentProfileRow(row, metricsMap.get(Number(row.id)))
  );

  return {
    agents,
    summary: {
      totalAgents: Number(summaryRow?.team_total || 0),
      activeAgents: Number(summaryRow?.active_agents || 0),
      formerAgents: Number(summaryRow?.former_agents || 0),
    },
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      hasMore: offset + limit < total,
    },
  };
}

/**
 * GET /api/builder/agents/:agentId/performance
 */
async function getBuilderAgentPerformanceById(builderId, rawAgentId) {
  const agentId = parsePositiveInt(rawAgentId, 'agentId');
  const { relationship, relationshipStatus } = await assertBuilderAgentAssociation(builderId, agentId);

  const [rows] = await pool.query(
    `SELECT
       u.id, u.name, u.email, u.phone, u.profile_image,
       a.professional_title, a.agency_name, a.license_id, a.experience_years, a.city, a.about_me
     FROM users u
     LEFT JOIN agents a ON a.user_id = u.id
     WHERE u.id = ? AND u.role = 'agent'
     LIMIT 1`,
    [agentId]
  );
  if (rows.length === 0) {
    throw new ServiceError(404, 'Agent not found');
  }

  const metricsMap = await getBuilderScopedAgentMetricsMap(builderId, [agentId]);
  const agentProfile = formatAgentProfileRow(
    {
      ...rows[0],
      relationship_status: relationshipStatus,
      hired_at: relationship?.hired_at || null,
      removed_at: relationship?.removed_at || null,
      reactivated_at: relationship?.reactivated_at || null,
    },
    metricsMap.get(agentId)
  );

  const [recentDeals] = await pool.query(
    `SELECT
       pd.id, pd.property_id, p.title AS property_title, p.emirate, p.community, p.city,
       pd.deal_type, pd.deal_status, pd.deal_price, pd.currency_code, pd.closed_at,
       pd.assignment_id, pd.inquiry_id, pd.notes
     FROM property_deals pd
     JOIN properties p ON p.id = pd.property_id
     WHERE pd.builder_id = ?
       AND pd.attributed_to_role = 'agent'
       AND pd.attributed_agent_id = ?
       AND pd.deal_status = 'closed'
     ORDER BY pd.closed_at DESC, pd.id DESC
     LIMIT 10`,
    [builderId, agentId]
  );

  return {
    agent: agentProfile,
    recentDeals: (recentDeals || []).map((d) => ({
      id: d.id,
      propertyId: d.property_id,
      propertyTitle: d.property_title,
      emirate: d.emirate || null,
      emirateLabel: d.emirate ? EMIRATE_LABELS[d.emirate] || d.emirate : null,
      community: d.community || null,
      city: d.city || null,
      dealType: d.deal_type,
      dealStatus: d.deal_status,
      dealPrice: toNumericPrice(d.deal_price),
      currencyCode: d.currency_code || 'AED',
      closedAt: d.closed_at,
      assignmentId: d.assignment_id,
      inquiryId: d.inquiry_id,
      notes: d.notes || null,
    })),
  };
}

/**
 * GET /api/builder/agents/:agentId/listings
 * Strictly scoped to properties owned by builderId and associated with agentId
 * via `property_agent_assignments` (both `builder_assigned` and `agent_submission_approved`).
 */
async function getBuilderAgentListings(builderId, rawAgentId, query = {}) {
  const agentId = parsePositiveInt(rawAgentId, 'agentId');
  const status = String(query.status || 'all').trim().toLowerCase();
  const origin = String(query.origin || 'all').trim().toLowerCase();
  const sort = String(query.sort || 'newest').trim().toLowerCase();

  if (!VALID_LISTING_STATUS_FILTERS.has(status)) {
    throw new ServiceError(400, "status must be one of: 'all', 'active', 'sold', 'rented'");
  }
  if (!VALID_ORIGIN_FILTERS.has(origin)) {
    throw new ServiceError(400, "origin must be one of: 'all', 'builder_assigned', 'agent_submission_approved'");
  }
  if (!VALID_SORT_OPTIONS.has(sort)) {
    throw new ServiceError(400, "sort must be one of: 'newest', 'oldest', 'price_asc', 'price_desc'");
  }

  const { page, limit, offset } = parsePagination(query.page, query.limit, 20, 50);
  const { relationship, relationshipStatus } = await assertBuilderAgentAssociation(builderId, agentId);

  const [[agentRow]] = await pool.query(
    `SELECT u.id, u.name, u.email, u.phone, u.profile_image, a.professional_title, a.agency_name
     FROM users u
     LEFT JOIN agents a ON a.user_id = u.id
     WHERE u.id = ? AND u.role = 'agent'
     LIMIT 1`,
    [agentId]
  );
  if (!agentRow) {
    throw new ServiceError(404, 'Agent not found');
  }

  const originClause = origin === 'all' ? '' : ' AND paa_latest.assignment_origin = ?';
  const originParams = origin === 'all' ? [] : [origin];

  // Counts across all properties for this builder+agent (respecting origin filter)
  const [[countRow]] = await pool.query(
    `SELECT
       COUNT(*) AS cnt_all,
       SUM(CASE WHEN p.status = 'active' THEN 1 ELSE 0 END) AS cnt_active,
       SUM(CASE WHEN p.status = 'sold' THEN 1 ELSE 0 END) AS cnt_sold,
       SUM(CASE WHEN p.status = 'rented' THEN 1 ELSE 0 END) AS cnt_rented
     FROM (
       SELECT property_id, MAX(id) AS latest_paa_id
       FROM property_agent_assignments
       WHERE builder_id = ? AND agent_id = ?
       GROUP BY property_id
     ) grp
     JOIN property_agent_assignments paa_latest ON paa_latest.id = grp.latest_paa_id
     JOIN properties p ON p.id = grp.property_id AND p.uploaded_by = ?
     WHERE 1=1${originClause}`,
    [builderId, agentId, builderId, ...originParams]
  );

  const counts = {
    all: Number(countRow?.cnt_all || 0),
    active: Number(countRow?.cnt_active || 0),
    sold: Number(countRow?.cnt_sold || 0),
    rented: Number(countRow?.cnt_rented || 0),
  };

  const statusClause = status === 'all' ? '' : ' AND p.status = ?';
  const statusParams = status === 'all' ? [] : [status];

  let orderBy = 'paa_latest.assigned_at DESC, p.id DESC';
  if (sort === 'oldest') orderBy = 'paa_latest.assigned_at ASC, p.id ASC';
  else if (sort === 'price_asc') orderBy = 'p.price ASC, p.id DESC';
  else if (sort === 'price_desc') orderBy = 'p.price DESC, p.id DESC';

  const total = status === 'all' ? counts.all : counts[status];

  const [propRows] = await pool.query(
    `SELECT
       p.*,
       pt.name AS property_type_name,
       pt.category AS property_category,
       paa_latest.id AS assignment_id,
       paa_latest.assignment_origin,
       paa_latest.source_property_request_id,
       paa_latest.status AS assignment_status,
       paa_latest.end_reason AS assignment_end_reason,
       paa_latest.assigned_at AS assignment_assigned_at,
       paa_latest.ended_at AS assignment_ended_at,
       grp.total_assignment_count
     FROM (
       SELECT property_id, MAX(id) AS latest_paa_id, COUNT(*) AS total_assignment_count
       FROM property_agent_assignments
       WHERE builder_id = ? AND agent_id = ?
       GROUP BY property_id
     ) grp
     JOIN property_agent_assignments paa_latest ON paa_latest.id = grp.latest_paa_id
     JOIN properties p ON p.id = grp.property_id AND p.uploaded_by = ?
     LEFT JOIN property_types pt ON pt.id = p.property_type_id
     WHERE 1=1${originClause}${statusClause}
     ORDER BY ${orderBy}
     LIMIT ? OFFSET ?`,
    [builderId, agentId, builderId, ...originParams, ...statusParams, limit, offset]
  );

  const propertyIds = (propRows || []).map((p) => p.id);
  const imagesByProp = new Map();
  const historyByProp = new Map();
  const dealsByProp = new Map();

  if (propertyIds.length > 0) {
    const [imgRows] = await pool.query(
      `SELECT property_id, image_url, is_primary, sort_order
       FROM property_images
       WHERE property_id IN (?)
       ORDER BY property_id ASC, is_primary DESC, sort_order ASC, id ASC`,
      [propertyIds]
    );
    for (const img of imgRows || []) {
      if (!imagesByProp.has(img.property_id)) imagesByProp.set(img.property_id, []);
      imagesByProp.get(img.property_id).push({
        url: img.image_url,
        image_url: img.image_url,
        isPrimary: img.is_primary === 1,
      });
    }

    const [histRows] = await pool.query(
      `SELECT id, property_id, assignment_origin, source_property_request_id, status, end_reason, assigned_at, ended_at
       FROM property_agent_assignments
       WHERE builder_id = ? AND agent_id = ? AND property_id IN (?)
       ORDER BY assigned_at DESC, id DESC`,
      [builderId, agentId, propertyIds]
    );
    for (const h of histRows || []) {
      if (!historyByProp.has(h.property_id)) historyByProp.set(h.property_id, []);
      historyByProp.get(h.property_id).push({
        id: h.id,
        origin: h.assignment_origin,
        sourcePropertyRequestId: h.source_property_request_id,
        status: h.status,
        endReason: h.end_reason,
        assignedAt: h.assigned_at,
        endedAt: h.ended_at,
      });
    }

    const [dealRows] = await pool.query(
      `SELECT id, property_id, attributed_to_role, attributed_agent_id, deal_type, deal_status, deal_price, currency_code, closed_at
       FROM property_deals
       WHERE builder_id = ? AND property_id IN (?) AND deal_status = 'closed'
       ORDER BY closed_at DESC, id DESC`,
      [builderId, propertyIds]
    );
    for (const d of dealRows || []) {
      if (!dealsByProp.has(d.property_id)) dealsByProp.set(d.property_id, []);
      dealsByProp.get(d.property_id).push(d);
    }
  }

  const listings = (propRows || []).map((p) => {
    const imgs = imagesByProp.get(p.id) || [];
    const primaryImage = imgs.find((i) => i.isPrimary)?.url || imgs[0]?.url || null;
    const hist = historyByProp.get(p.id) || [];
    const propDeals = dealsByProp.get(p.id) || [];
    const agentDeals = propDeals.filter(
      (d) => d.attributed_to_role === 'agent' && Number(d.attributed_agent_id) === agentId
    );
    const builderDeals = propDeals.filter((d) => d.attributed_to_role === 'builder');
    const latestDeal = propDeals[0] || null;

    return {
      id: p.id,
      uploaded_by: p.uploaded_by,
      title: p.title,
      description: p.description,
      price: toNumericPrice(p.price),
      currency_code: p.currency_code || 'AED',
      listing_type: p.listing_type,
      listingType: p.listing_type,
      rental_period: p.rental_period || null,
      rentalPeriod: p.rental_period || null,
      property_type_id: p.property_type_id,
      property_type_name: p.property_type_name || null,
      propertyType: p.property_type_name || null,
      property_category: p.property_category || null,
      commercial_subtype: p.commercial_subtype || null,
      emirate: p.emirate || null,
      emirateLabel: p.emirate ? EMIRATE_LABELS[p.emirate] || p.emirate : null,
      community: p.community || null,
      building_name: p.building_name || null,
      address: p.address,
      city: p.city,
      state: p.state,
      bedrooms: p.bedrooms,
      is_studio: p.is_studio === null || p.is_studio === undefined ? null : Boolean(p.is_studio),
      bathrooms: p.bathrooms,
      area_sqft: p.area_sqft,
      built_up_area_sqft: p.built_up_area_sqft,
      plot_area_sqft: p.plot_area_sqft,
      status: p.status,
      is_verified: Boolean(p.is_verified),
      created_at: p.created_at,
      updated_at: p.updated_at,
      image: primaryImage,
      primaryImage,
      images: imgs,
      assignment: {
        id: p.assignment_id,
        origin: p.assignment_origin,
        sourcePropertyRequestId: p.source_property_request_id,
        status: p.assignment_status,
        endReason: p.assignment_end_reason,
        assignedAt: p.assignment_assigned_at,
        endedAt: p.assignment_ended_at,
        totalAssignmentCount: Number(p.total_assignment_count || hist.length),
        history: hist,
      },
      dealsSummary: {
        agentAttributedCount: agentDeals.length,
        agentSoldCount: agentDeals.filter((d) => d.deal_type === 'sold').length,
        agentRentedCount: agentDeals.filter((d) => d.deal_type === 'rented').length,
        builderClosedCount: builderDeals.length,
        totalClosedCount: propDeals.length,
        latestDeal: latestDeal
          ? {
              id: latestDeal.id,
              dealType: latestDeal.deal_type,
              attributedToRole: latestDeal.attributed_to_role,
              attributedAgentId: latestDeal.attributed_agent_id,
              creditedToThisAgent:
                latestDeal.attributed_to_role === 'agent' &&
                Number(latestDeal.attributed_agent_id) === agentId,
              dealPrice: toNumericPrice(latestDeal.deal_price),
              currencyCode: latestDeal.currency_code || 'AED',
              closedAt: latestDeal.closed_at,
            }
          : null,
      },
    };
  });

  return {
    agent: {
      id: Number(agentRow.id),
      name: agentRow.name,
      email: agentRow.email || '',
      phone: agentRow.phone || '',
      profileImage: agentRow.profile_image || null,
      professionalTitle: agentRow.professional_title || 'Agent',
      agencyName: agentRow.agency_name || null,
      relationshipStatus,
      hiredAt: relationship?.hired_at || null,
      removedAt: relationship?.removed_at || null,
    },
    listings,
    counts,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      hasMore: offset + limit < total,
    },
  };
}

/**
 * POST /api/builder/agents/:agentId/remove
 * Marks builder_agents row as 'former' and soft-ends active assignments while
 * preserving all historical assignment and deal records.
 */
async function removeAgentFromBuilderTeam(builderId, rawAgentId) {
  const agentId = parsePositiveInt(rawAgentId, 'agentId');
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [baRows] = await connection.query(
      'SELECT * FROM builder_agents WHERE builder_id = ? AND agent_id = ? FOR UPDATE',
      [builderId, agentId]
    );
    if (baRows.length === 0) {
      await connection.rollback();
      throw new ServiceError(404, 'Agent is not on your team');
    }

    const ba = baRows[0];
    if (ba.status === 'former') {
      await connection.rollback();
      throw new ServiceError(400, 'Agent is already marked as former');
    }

    await connection.query(
      `UPDATE builder_agents
       SET status = 'former', removed_at = CURRENT_TIMESTAMP, removed_by = ?
       WHERE id = ?`,
      [builderId, ba.id]
    );

    const [endedRes] = await connection.query(
      `UPDATE property_agent_assignments
       SET status = 'ended', end_reason = 'agent_removed', ended_at = CURRENT_TIMESTAMP, ended_by = ?
       WHERE builder_id = ? AND agent_id = ? AND status = 'active'`,
      [builderId, builderId, agentId]
    );

    const [[builderUser]] = await connection.query(
      'SELECT name FROM users WHERE id = ?',
      [builderId]
    );
    const builderName = builderUser?.name || 'A builder';

    await connection.query(
      `INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id)
       VALUES (?, 'team_removal', 'Removed from builder team', ?, 'builder', ?)`,
      [
        agentId,
        `${builderName} has marked your relationship as former. Historical assignments and deals are preserved.`,
        builderId,
      ]
    );

    const [[updated]] = await connection.query(
      'SELECT id, builder_id, agent_id, status, hired_at, removed_at, removed_by, reactivated_at FROM builder_agents WHERE id = ?',
      [ba.id]
    );

    await connection.commit();

    return {
      removed: true,
      endedAssignmentsCount: Number(endedRes.affectedRows || 0),
      relationship: {
        id: updated.id,
        builderId: updated.builder_id,
        agentId: updated.agent_id,
        status: updated.status,
        hiredAt: updated.hired_at,
        removedAt: updated.removed_at,
        removedBy: updated.removed_by,
        reactivatedAt: updated.reactivated_at,
      },
    };
  } catch (err) {
    try {
      await connection.rollback();
    } catch (_) {
      // Ignore rollback error if transaction already rolled back
    }
    throw err;
  } finally {
    connection.release();
  }
}

function formatDealRow(d) {
  return {
    id: d.id,
    propertyId: d.property_id,
    propertyTitle: d.property_title || null,
    propertyStatus: d.property_status || null,
    emirate: d.emirate || null,
    emirateLabel: d.emirate ? EMIRATE_LABELS[d.emirate] || d.emirate : null,
    community: d.community || null,
    city: d.city || null,
    builderId: d.builder_id,
    attributedToRole: d.attributed_to_role,
    attributedAgentId: d.attributed_agent_id,
    attributedAgentName: d.attributed_agent_name || null,
    assignmentId: d.assignment_id,
    inquiryId: d.inquiry_id,
    dealType: d.deal_type,
    dealStatus: d.deal_status,
    dealPrice: toNumericPrice(d.deal_price),
    currencyCode: d.currency_code || 'AED',
    closedByUserId: d.closed_by_user_id,
    closedAt: d.closed_at,
    voidedAt: d.voided_at || null,
    voidedByUserId: d.voided_by_user_id || null,
    voidReason: d.void_reason || null,
    notes: d.notes || null,
    createdAt: d.created_at,
    updatedAt: d.updated_at,
  };
}

/**
 * Validates attribution, assignment/relationship, and duplicate guards, then inserts
 * a `property_deals` row using an already-open DB transaction `connection` and locked `prop`.
 * Never trusts client-supplied builder IDs — always uses `owningBuilderId`.
 */
async function insertPropertyDealWithinTransaction(
  connection,
  {
    owningBuilderId,
    actorUserId,
    actorRole = 'builder',
    prop,
    payload = {},
    requirePropertyAssignment = false,
    defaultDealPriceToProperty = false,
  }
) {
  const propertyId = prop.id;
  const dealType = String(payload.dealType ?? payload.deal_type ?? '').trim().toLowerCase();
  const rawRole = payload.attributedToRole ?? payload.attributed_to_role;
  const attributedToRole =
    rawRole === undefined || rawRole === null ? '' : String(rawRole).trim().toLowerCase();

  if (!VALID_DEAL_TYPES.has(dealType)) {
    throw new ServiceError(400, "dealType must be 'sold' or 'rented'");
  }
  if (!attributedToRole) {
    throw new ServiceError(
      400,
      "Explicit deal attribution is required. Specify attributedToRole ('builder' or 'agent') and attributedAgentId when attributing to an agent.",
      'ATTRIBUTION_REQUIRED'
    );
  }
  if (!VALID_ATTRIBUTION_ROLES.has(attributedToRole)) {
    throw new ServiceError(400, "attributedToRole must be 'builder' or 'agent'");
  }

  const rawAgentId =
    payload.attributedAgentId !== undefined
      ? payload.attributedAgentId
      : payload.attributed_agent_id;
  const rawAssignmentId =
    payload.assignmentId !== undefined ? payload.assignmentId : payload.assignment_id;
  const rawInquiryId =
    payload.inquiryId !== undefined ? payload.inquiryId : payload.inquiry_id;
  const rawDealPrice =
    payload.dealPrice !== undefined ? payload.dealPrice : payload.deal_price;
  const rawCurrencyCode =
    payload.currencyCode !== undefined ? payload.currencyCode : payload.currency_code;
  const rawClosedAt =
    payload.closedAt !== undefined ? payload.closedAt : payload.closed_at;

  let attributedAgentId = null;
  if (attributedToRole === 'builder') {
    if (rawAgentId !== undefined && rawAgentId !== null && String(rawAgentId).trim() !== '') {
      throw new ServiceError(400, 'attributedAgentId must be null when attributedToRole is builder');
    }
    if (
      rawAssignmentId !== undefined &&
      rawAssignmentId !== null &&
      String(rawAssignmentId).trim() !== ''
    ) {
      throw new ServiceError(400, 'assignmentId cannot be set on builder-attributed deals');
    }
  } else {
    attributedAgentId = parsePositiveInt(rawAgentId, 'attributedAgentId');
    if (actorRole === 'agent' && Number(attributedAgentId) !== Number(actorUserId)) {
      throw new ServiceError(403, 'Agents can only attribute deals to themselves');
    }
  }

  let requestedAssignmentId = null;
  if (
    attributedToRole === 'agent' &&
    rawAssignmentId !== undefined &&
    rawAssignmentId !== null &&
    String(rawAssignmentId).trim() !== ''
  ) {
    requestedAssignmentId = parsePositiveInt(rawAssignmentId, 'assignmentId');
  }

  let inquiryId = null;
  if (rawInquiryId !== undefined && rawInquiryId !== null && String(rawInquiryId).trim() !== '') {
    inquiryId = parsePositiveInt(rawInquiryId, 'inquiryId');
  }

  let dealPrice = null;
  if (rawDealPrice !== undefined && rawDealPrice !== null && String(rawDealPrice).trim() !== '') {
    const parsed = Number(rawDealPrice);
    if (!Number.isFinite(parsed) || parsed < 0) {
      throw new ServiceError(400, 'dealPrice must be a non-negative number');
    }
    dealPrice = parsed;
  } else if (
    defaultDealPriceToProperty &&
    prop.price !== undefined &&
    prop.price !== null &&
    prop.price !== ''
  ) {
    const propPrice = Number(prop.price);
    if (Number.isFinite(propPrice) && propPrice >= 0) {
      dealPrice = propPrice;
    }
  }

  let currencyCode = null;
  if (rawCurrencyCode !== undefined && rawCurrencyCode !== null && String(rawCurrencyCode).trim() !== '') {
    const c = String(rawCurrencyCode).trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(c)) {
      throw new ServiceError(400, 'currencyCode must be a 3-letter ISO currency code');
    }
    currencyCode = c;
  }

  const closedAtMysql = toMysqlDateTime(rawClosedAt);
  const notes = payload.notes !== undefined && payload.notes !== null
    ? String(payload.notes).trim().slice(0, 2000) || null
    : null;

  if (prop.status === 'blocked') {
    throw new ServiceError(400, 'Cannot record a deal for a blocked or unapproved property');
  }

  // Prevent duplicate simultaneous sold closures or renting a currently sold property.
  // Legitimate sequences (rent -> rent, rent -> sale) are explicitly permitted.
  if (dealType === 'sold' && prop.status === 'sold') {
    const [existingSold] = await connection.query(
      "SELECT id FROM property_deals WHERE property_id = ? AND deal_status = 'closed' AND deal_type = 'sold' LIMIT 1",
      [propertyId]
    );
    if (existingSold.length > 0) {
      throw new ServiceError(
        409,
        'Property already has a closed sale deal. Void the existing deal before recording another sale.',
        'DEAL_ALREADY_EXISTS'
      );
    }
  }
  if (dealType === 'rented' && prop.status === 'sold') {
    throw new ServiceError(
      409,
      'Cannot record a rental deal on a property currently marked as sold',
      'PROPERTY_ALREADY_SOLD'
    );
  }

  if (inquiryId !== null) {
    const [inqRows] = await connection.query(
      'SELECT id, property_id FROM inquiries WHERE id = ? LIMIT 1',
      [inquiryId]
    );
    if (inqRows.length === 0 || Number(inqRows[0].property_id) !== Number(propertyId)) {
      throw new ServiceError(400, 'inquiryId does not match this property');
    }
    const [dupInq] = await connection.query(
      'SELECT id FROM property_deals WHERE inquiry_id = ? LIMIT 1',
      [inquiryId]
    );
    if (dupInq.length > 0) {
      throw new ServiceError(
        409,
        'A deal has already been recorded for this inquiry',
        'DEAL_ALREADY_EXISTS'
      );
    }
  }

  let resolvedAssignmentId = null;
  if (attributedToRole === 'agent') {
    const [agentUserRows] = await connection.query(
      "SELECT id FROM users WHERE id = ? AND role = 'agent' LIMIT 1",
      [attributedAgentId]
    );
    if (agentUserRows.length === 0) {
      throw new ServiceError(400, 'Invalid attributedAgentId: user is not an agent');
    }

    const [baRows] = await connection.query(
      'SELECT id, status FROM builder_agents WHERE builder_id = ? AND agent_id = ? LIMIT 1',
      [owningBuilderId, attributedAgentId]
    );
    const hasBuilderRelationship = baRows.length > 0;
    const isActiveTeamMember = hasBuilderRelationship && baRows[0].status === 'active';

    const [paaRows] = await connection.query(
      `SELECT id, status, assignment_origin FROM property_agent_assignments
       WHERE property_id = ? AND builder_id = ? AND agent_id = ?
       ORDER BY FIELD(status, 'active', 'ended'), assigned_at DESC, id DESC`,
      [propertyId, owningBuilderId, attributedAgentId]
    );

    if (requirePropertyAssignment) {
      const hasApprovedSubmissionAssignment = paaRows.some(
        (r) => r.assignment_origin === 'agent_submission_approved'
      );
      if (paaRows.length === 0 || (!hasBuilderRelationship && !hasApprovedSubmissionAssignment)) {
        throw new ServiceError(
          403,
          'Agent must have a valid relationship with the builder and a property assignment for this listing'
        );
      }
    } else if (!isActiveTeamMember && paaRows.length === 0) {
      throw new ServiceError(
        403,
        'Agent is not actively appointed to your team or assigned to this property'
      );
    }

    if (requestedAssignmentId !== null) {
      const matched = paaRows.find((r) => Number(r.id) === requestedAssignmentId);
      if (!matched) {
        throw new ServiceError(
          400,
          'assignmentId does not belong to this property, builder, and agent'
        );
      }
      resolvedAssignmentId = requestedAssignmentId;
    } else if (paaRows.length > 0) {
      resolvedAssignmentId = paaRows[0].id;
    }
  }

  const effectiveCurrency = currencyCode || prop.currency_code || 'AED';

  let insRes;
  if (closedAtMysql) {
    [insRes] = await connection.query(
      `INSERT INTO property_deals
       (property_id, builder_id, attributed_to_role, attributed_agent_id, assignment_id,
        inquiry_id, deal_type, deal_status, deal_price, currency_code, closed_by_user_id, closed_at, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'closed', ?, ?, ?, ?, ?)`,
      [
        propertyId,
        owningBuilderId,
        attributedToRole,
        attributedAgentId,
        resolvedAssignmentId,
        inquiryId,
        dealType,
        dealPrice,
        effectiveCurrency,
        actorUserId,
        closedAtMysql,
        notes,
      ]
    );
  } else {
    [insRes] = await connection.query(
      `INSERT INTO property_deals
       (property_id, builder_id, attributed_to_role, attributed_agent_id, assignment_id,
        inquiry_id, deal_type, deal_status, deal_price, currency_code, closed_by_user_id, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'closed', ?, ?, ?, ?)`,
      [
        propertyId,
        owningBuilderId,
        attributedToRole,
        attributedAgentId,
        resolvedAssignmentId,
        inquiryId,
        dealType,
        dealPrice,
        effectiveCurrency,
        actorUserId,
        notes,
      ]
    );
  }

  const [[dealRow]] = await connection.query(
    `SELECT
       pd.*,
       p.title AS property_title, p.status AS property_status, p.emirate, p.community, p.city,
       ua.name AS attributed_agent_name
     FROM property_deals pd
     JOIN properties p ON p.id = pd.property_id
     LEFT JOIN users ua ON ua.id = pd.attributed_agent_id
     WHERE pd.id = ?`,
    [insRes.insertId]
  );

  return formatDealRow(dealRow);
}

/**
 * POST /api/builder/deals
 * Explicitly records a sold/rented deal with strict attribution validation.
 * Supports multiple legitimate transactions per property (e.g., rent -> rent -> sale).
 */
async function recordPropertyDeal(builderId, payload = {}) {
  const propertyId = parsePositiveInt(payload.propertyId, 'propertyId');
  const dealType = String(payload.dealType ?? payload.deal_type ?? '').trim().toLowerCase();
  const syncPropertyStatus = payload.syncPropertyStatus !== false;

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [propRows] = await connection.query(
      'SELECT id, title, price, currency_code, listing_type, status, uploaded_by FROM properties WHERE id = ? FOR UPDATE',
      [propertyId]
    );
    if (propRows.length === 0) {
      await connection.rollback();
      throw new ServiceError(404, 'Property not found');
    }
    const prop = propRows[0];

    if (Number(prop.uploaded_by) !== Number(builderId)) {
      await connection.rollback();
      throw new ServiceError(403, 'You can only record deals for your own properties');
    }

    const deal = await insertPropertyDealWithinTransaction(connection, {
      owningBuilderId: builderId,
      actorUserId: builderId,
      actorRole: 'builder',
      prop,
      payload,
      requirePropertyAssignment: false,
      defaultDealPriceToProperty: false,
    });

    if (syncPropertyStatus) {
      await connection.query(
        'UPDATE properties SET status = ?, updated_at = NOW() WHERE id = ?',
        [dealType, propertyId]
      );
      deal.propertyStatus = dealType;
    }

    await connection.commit();

    if (syncPropertyStatus) {
      try {
        invalidateInventoryRecommendationCache();
        await triggerSimilarityRefreshAfterWrite(propertyId);
      } catch (cacheErr) {
        console.warn('[builderAgentPerformanceService] post-deal refresh warning:', cacheErr.message);
      }
    }

    return deal;
  } catch (err) {
    try {
      await connection.rollback();
    } catch (_) {
      // Ignore rollback error
    }
    if (err && err.code === 'ER_DUP_ENTRY') {
      throw new ServiceError(409, 'Duplicate deal record rejected by database constraint', 'DEAL_ALREADY_EXISTS');
    }
    throw err;
  } finally {
    connection.release();
  }
}

/**
 * GET /api/builder/deals
 */
async function listBuilderDeals(builderId, query = {}) {
  const { page, limit, offset } = parsePagination(query.page, query.limit, 20, 50);
  const includeVoided = String(query.includeVoided || 'false').toLowerCase() === 'true';

  const clauses = ['pd.builder_id = ?'];
  const params = [builderId];

  if (!includeVoided) {
    clauses.push("pd.deal_status = 'closed'");
  }

  if (query.propertyId !== undefined && query.propertyId !== '') {
    clauses.push('pd.property_id = ?');
    params.push(parsePositiveInt(query.propertyId, 'propertyId'));
  }

  if (query.agentId !== undefined && query.agentId !== '') {
    clauses.push("pd.attributed_to_role = 'agent' AND pd.attributed_agent_id = ?");
    params.push(parsePositiveInt(query.agentId, 'agentId'));
  }

  if (query.dealType !== undefined && query.dealType !== '') {
    const dt = String(query.dealType).trim().toLowerCase();
    if (!VALID_DEAL_TYPES.has(dt)) {
      throw new ServiceError(400, "dealType must be 'sold' or 'rented'");
    }
    clauses.push('pd.deal_type = ?');
    params.push(dt);
  }

  if (query.attributedToRole !== undefined && query.attributedToRole !== '') {
    const role = String(query.attributedToRole).trim().toLowerCase();
    if (!VALID_ATTRIBUTION_ROLES.has(role)) {
      throw new ServiceError(400, "attributedToRole must be 'builder' or 'agent'");
    }
    clauses.push('pd.attributed_to_role = ?');
    params.push(role);
  }

  const whereSql = clauses.join(' AND ');

  const [[totalRow]] = await pool.query(
    `SELECT COUNT(*) AS total FROM property_deals pd WHERE ${whereSql}`,
    params
  );
  const total = Number(totalRow?.total || 0);

  const [rows] = await pool.query(
    `SELECT
       pd.*,
       p.title AS property_title, p.status AS property_status, p.emirate, p.community, p.city,
       ua.name AS attributed_agent_name
     FROM property_deals pd
     JOIN properties p ON p.id = pd.property_id
     LEFT JOIN users ua ON ua.id = pd.attributed_agent_id
     WHERE ${whereSql}
     ORDER BY pd.closed_at DESC, pd.id DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  const [[summaryRow]] = await pool.query(
    `SELECT
       SUM(CASE WHEN deal_status = 'closed' THEN 1 ELSE 0 END) AS total_closed,
       SUM(CASE WHEN deal_status = 'closed' AND deal_type = 'sold' THEN 1 ELSE 0 END) AS sold_count,
       SUM(CASE WHEN deal_status = 'closed' AND deal_type = 'rented' THEN 1 ELSE 0 END) AS rented_count,
       SUM(CASE WHEN deal_status = 'closed' AND attributed_to_role = 'agent' THEN 1 ELSE 0 END) AS agent_attributed_count,
       SUM(CASE WHEN deal_status = 'closed' AND attributed_to_role = 'builder' THEN 1 ELSE 0 END) AS builder_attributed_count,
       SUM(CASE WHEN deal_status = 'voided' THEN 1 ELSE 0 END) AS voided_count
     FROM property_deals
     WHERE builder_id = ?`,
    [builderId]
  );

  return {
    deals: (rows || []).map(formatDealRow),
    summary: {
      totalClosed: Number(summaryRow?.total_closed || 0),
      soldCount: Number(summaryRow?.sold_count || 0),
      rentedCount: Number(summaryRow?.rented_count || 0),
      agentAttributedCount: Number(summaryRow?.agent_attributed_count || 0),
      builderAttributedCount: Number(summaryRow?.builder_attributed_count || 0),
      voidedCount: Number(summaryRow?.voided_count || 0),
    },
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      hasMore: offset + limit < total,
    },
  };
}

/**
 * PATCH /api/builder/deals/:dealId/void
 * Voids a deal with required reason and audit trail. Excludes voided deals from counts.
 */
async function voidPropertyDeal(builderId, rawDealId, payload = {}) {
  const dealId = parsePositiveInt(rawDealId, 'dealId');
  const reason = String(payload.reason || '').trim();
  const syncPropertyStatus = payload.syncPropertyStatus !== false;

  if (!reason || reason.length > 255) {
    throw new ServiceError(400, 'A non-empty void reason (max 255 characters) is required');
  }

  const connection = await pool.getConnection();
  let statusChanged = false;
  let propertyId = null;

  try {
    await connection.beginTransaction();

    const [dealRows] = await connection.query(
      'SELECT * FROM property_deals WHERE id = ? FOR UPDATE',
      [dealId]
    );
    if (dealRows.length === 0) {
      await connection.rollback();
      throw new ServiceError(404, 'Deal not found');
    }

    const deal = dealRows[0];
    if (Number(deal.builder_id) !== Number(builderId)) {
      await connection.rollback();
      throw new ServiceError(403, 'Not authorized to void this deal');
    }
    if (deal.deal_status === 'voided') {
      await connection.rollback();
      throw new ServiceError(400, 'Deal is already voided');
    }

    propertyId = deal.property_id;

    await connection.query(
      `UPDATE property_deals
       SET deal_status = 'voided',
           voided_at = CURRENT_TIMESTAMP,
           voided_by_user_id = ?,
           void_reason = ?
       WHERE id = ?`,
      [builderId, reason, dealId]
    );

    if (syncPropertyStatus) {
      const [[prop]] = await connection.query(
        'SELECT id, status FROM properties WHERE id = ? FOR UPDATE',
        [propertyId]
      );
      if (prop) {
        const [remaining] = await connection.query(
          `SELECT deal_type FROM property_deals
           WHERE property_id = ? AND deal_status = 'closed'
           ORDER BY closed_at DESC, id DESC
           LIMIT 1`,
          [propertyId]
        );
        let nextStatus = prop.status;
        if (remaining.length > 0) {
          nextStatus = remaining[0].deal_type;
        } else if (prop.status === deal.deal_type) {
          nextStatus = 'active';
        }
        if (nextStatus !== prop.status) {
          await connection.query(
            'UPDATE properties SET status = ?, updated_at = NOW() WHERE id = ?',
            [nextStatus, propertyId]
          );
          statusChanged = true;
        }
      }
    }

    const [[updatedDeal]] = await connection.query(
      `SELECT
         pd.*,
         p.title AS property_title, p.status AS property_status, p.emirate, p.community, p.city,
         ua.name AS attributed_agent_name
       FROM property_deals pd
       JOIN properties p ON p.id = pd.property_id
       LEFT JOIN users ua ON ua.id = pd.attributed_agent_id
       WHERE pd.id = ?`,
      [dealId]
    );

    await connection.commit();

    if (statusChanged && propertyId) {
      try {
        invalidateInventoryRecommendationCache();
        await triggerSimilarityRefreshAfterWrite(propertyId);
      } catch (cacheErr) {
        console.warn('[builderAgentPerformanceService] post-void refresh warning:', cacheErr.message);
      }
    }

    return formatDealRow(updatedDeal);
  } catch (err) {
    try {
      await connection.rollback();
    } catch (_) {
      // Ignore rollback error
    }
    throw err;
  } finally {
    connection.release();
  }
}

module.exports = {
  ServiceError,
  getBuilderScopedAgentMetricsMap,
  getBuilderAgentPerformanceList,
  getBuilderAgentPerformanceById,
  getBuilderAgentListings,
  removeAgentFromBuilderTeam,
  insertPropertyDealWithinTransaction,
  recordPropertyDeal,
  listBuilderDeals,
  voidPropertyDeal,
};
