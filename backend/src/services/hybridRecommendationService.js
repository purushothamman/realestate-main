/**
 * Phase 6 — Reusable Hybrid Recommendation Service.
 *
 * Combines:
 *   - Phase 1 explicit preferences (`user_preferences` + child tables)
 *   - Phase 4 stored inferred interests (`user_interest_profiles`, `user_inferred_interests`)
 *   - Phase 5 precomputed property similarities (`property_similarities`)
 *   - Activity anchors & exposure sets (`favorites`, `inquiries`, `property_views`, `user_search_activities`)
 *   - General discovery baseline
 *
 * PERFORMANCE & CACHING NOTES (for Phase 7 API / caching integration):
 *   - Zero N+1 queries: all data loaded via bounded batch queries.
 *   - NEVER recalculates Phase 4 interests or Phase 5 similarities inline.
 *   - Cache invalidation triggers when caching is added in Phase 7:
 *       1. User saves/updates/deletes explicit preferences (`user_preferences*`)
 *       2. User favorites/unfavorites a property or submits an inquiry
 *       3. Phase 4 recalculates `user_inferred_interests` for that user
 *       4. Property created, updated, blocked/unblocked, sold/rented, or deleted
 *       5. Phase 5 updates `property_similarities`
 */

const pool = require('../config/db');
const {
  BEHAVIOUR_ANALYSIS_CONFIG,
  computeAgeDays,
  computeDecayedWeight,
} = require('../utils/behaviourAnalysisConfig');
const { RECOMMENDATION_ENGINE_CONFIG } = require('../utils/recommendationEngineConfig');
const {
  resolveTargetCurrency,
  evaluateCandidateEligibility,
  normStr,
} = require('../utils/recommendationEligibility');
const {
  scoreExplicitPreferred,
  buildInferredDimensionIndex,
  scoreInferredInterests,
  scorePropertySimilarity,
  scoreGeneralDiscovery,
  combineHybridScores,
} = require('../utils/recommendationScoring');
const {
  applyExposureAdjustments,
  rankWithDiversity,
  generateRecommendationExplanation,
} = require('../utils/recommendationRanking');

function parseJsonSafe(val) {
  if (val === null || val === undefined) return null;
  if (typeof val === 'object') return val;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val);
    } catch {
      return null;
    }
  }
  return null;
}

async function loadExplicitPreferences(userId) {
  const [prefRows] = await pool.query(
    'SELECT * FROM user_preferences WHERE user_id = ? LIMIT 1',
    [userId]
  );
  if (prefRows.length === 0) return null;

  const pref = prefRows[0];
  const prefId = pref.id;

  const [locations, propertyTypes, bedrooms, features, views] = await Promise.all([
    pool.query(
      'SELECT id, emirate, community, priority FROM user_preference_locations WHERE preference_id = ?',
      [prefId]
    ),
    pool.query(
      `SELECT uppt.id, uppt.property_type_id, uppt.commercial_subtype, uppt.priority,
              pt.name AS property_type_name, pt.category AS property_category
       FROM user_preference_property_types uppt
       JOIN property_types pt ON pt.id = uppt.property_type_id
       WHERE uppt.preference_id = ?`,
      [prefId]
    ),
    pool.query(
      'SELECT id, is_studio, bedrooms, priority FROM user_preference_bedrooms WHERE preference_id = ?',
      [prefId]
    ),
    pool.query(
      'SELECT id, feature_name, priority FROM user_preference_features WHERE preference_id = ?',
      [prefId]
    ),
    pool.query(
      `SELECT upv.id, upv.view_option_id, upv.priority, pvo.slug, pvo.label
       FROM user_preference_views upv
       JOIN property_view_options pvo ON pvo.id = upv.view_option_id
       WHERE upv.preference_id = ?`,
      [prefId]
    ),
  ]);

  return {
    ...pref,
    locations: locations[0],
    propertyTypes: propertyTypes[0],
    bedrooms: bedrooms[0],
    features: features[0],
    views: views[0],
  };
}

async function loadInferredProfileAndInterests(userId) {
  const [[profileRows], [interestRows]] = await Promise.all([
    pool.query(
      `SELECT user_id, is_stale, last_activity_at, last_calculated_at, activity_signal_count, decay_half_life_days
       FROM user_interest_profiles
       WHERE user_id = ?
       LIMIT 1`,
      [userId]
    ),
    pool.query(
      `SELECT dimension, interest_value, interest_score, normalized_score, confidence_score,
              positive_signal_count, distinct_source_count, metadata_json, last_observed_at, calculated_at
       FROM user_inferred_interests
       WHERE user_id = ?`,
      [userId]
    ),
  ]);

  const profile = profileRows[0] || null;
  const interests = interestRows.map((r) => ({
    dimension: r.dimension,
    value: r.interest_value,
    interest_score: Number(r.interest_score),
    normalized_score: Number(r.normalized_score),
    confidence_score: Number(r.confidence_score),
    positive_signal_count: Number(r.positive_signal_count),
    distinct_source_count: Number(r.distinct_source_count),
    metadata: parseJsonSafe(r.metadata_json),
    last_observed_at: r.last_observed_at,
    calculated_at: r.calculated_at,
  }));

  return {
    profile,
    interests,
    exists: interests.length > 0,
    isStale: profile ? Number(profile.is_stale) === 1 : true,
  };
}

/**
 * Load user's raw activity rows in one batched round-trip.
 */
async function loadRawUserActivity(userId, refNow) {
  const lookbackDays = RECOMMENDATION_ENGINE_CONFIG.SIMILARITY_CONFIG.ACTIVITY_LOOKBACK_DAYS;
  const lookbackDate = new Date(refNow.getTime() - lookbackDays * 24 * 60 * 60 * 1000);

  const [[favorites], [inquiries], [views], [searchRows]] = await Promise.all([
    pool.query(
      'SELECT property_id, created_at FROM favorites WHERE user_id = ? ORDER BY created_at DESC',
      [userId]
    ),
    pool.query(
      'SELECT property_id, created_at FROM inquiries WHERE user_id = ? ORDER BY created_at DESC',
      [userId]
    ),
    pool.query(
      'SELECT property_id, viewed_at FROM property_views WHERE user_id = ? AND viewed_at >= ? ORDER BY viewed_at DESC',
      [userId, lookbackDate]
    ),
    pool.query(
      'SELECT created_at FROM user_search_activities WHERE user_id = ? ORDER BY created_at DESC LIMIT 1',
      [userId]
    ),
  ]);

  return { favorites, inquiries, views, searchRows };
}

/**
 * Build activity anchors and temporary exposure sets from raw activity rows.
 * Strictly respects `activityClearedAt`:
 *   - `favoritedPropertyIds` ALWAYS includes all current favorites so saved items stay excluded from feed.
 *   - Similarity anchors, recent exposure flags, and `hasSearchActivity` ignore signals on or before `activityClearedAt`.
 * Reuses Phase 4 `SIGNAL_WEIGHTS`, `MAX_VIEW_EVENTS_PER_PROPERTY`, and `computeDecayedWeight`.
 */
function buildUserActivityAndAnchors(
  { favorites = [], inquiries = [], views = [], searchRows = [] },
  refNow,
  activityClearedAt = null
) {
  const recentViewCutoff = new Date(
    refNow.getTime() - RECOMMENDATION_ENGINE_CONFIG.EXPOSURE_AND_DIVERSITY.RECENT_VIEW_WINDOW_HOURS * 3600000
  );
  const recentInquiryCutoff = new Date(
    refNow.getTime() - RECOMMENDATION_ENGINE_CONFIG.EXPOSURE_AND_DIVERSITY.INQUIRED_WINDOW_DAYS * 86400000
  );

  const cutoffDate = activityClearedAt ? new Date(activityClearedAt) : null;
  const cutoffMs = cutoffDate && Number.isFinite(cutoffDate.getTime()) ? cutoffDate.getTime() : null;
  const isAfterCutoff = (rawTs) => {
    if (cutoffMs === null) return true;
    if (!rawTs) return false;
    const d = rawTs instanceof Date ? rawTs : new Date(rawTs);
    return Number.isFinite(d.getTime()) && d.getTime() > cutoffMs;
  };

  // All current favorites remain excluded from the recommendation feed (business records are preserved)
  const favoritedPropertyIds = new Set(favorites.map((f) => Number(f.property_id)));
  const recentlyViewedIds = new Set();
  const recentlyInquiredIds = new Set();

  const { SIGNAL_WEIGHTS, DEFAULT_HALF_LIFE_DAYS, MAX_VIEW_EVENTS_PER_PROPERTY } =
    BEHAVIOUR_ANALYSIS_CONFIG;

  // Build strongest weighted anchor per property using Phase 4 weights & decay
  const anchorByProperty = new Map();
  const registerAnchor = (propId, source, weight) => {
    if (!Number.isInteger(propId) || propId <= 0 || weight <= 0) return;
    const prev = anchorByProperty.get(propId);
    if (!prev || weight > prev.weight) {
      anchorByProperty.set(propId, { propertyId: propId, source, weight });
    }
  };

  for (const inq of inquiries) {
    if (!isAfterCutoff(inq.created_at)) continue;
    const pid = Number(inq.property_id);
    const ts = inq.created_at ? new Date(inq.created_at) : refNow;
    if (ts.getTime() >= recentInquiryCutoff.getTime()) {
      recentlyInquiredIds.add(pid);
    }
    const ageDays = computeAgeDays(ts, refNow);
    const w = computeDecayedWeight(SIGNAL_WEIGHTS.inquiry, ageDays, DEFAULT_HALF_LIFE_DAYS);
    registerAnchor(pid, 'inquiry', w);
  }

  for (const fav of favorites) {
    if (!isAfterCutoff(fav.created_at)) continue;
    const pid = Number(fav.property_id);
    const ts = fav.created_at ? new Date(fav.created_at) : refNow;
    const ageDays = computeAgeDays(ts, refNow);
    const w = computeDecayedWeight(SIGNAL_WEIGHTS.favorite, ageDays, DEFAULT_HALF_LIFE_DAYS);
    registerAnchor(pid, 'favorite', w);
  }

  // Group views per property, cap at MAX_VIEW_EVENTS_PER_PROPERTY, sum decayed weight
  const viewsByProp = new Map();
  for (const v of views) {
    if (!isAfterCutoff(v.viewed_at)) continue;
    const pid = Number(v.property_id);
    const ts = v.viewed_at ? new Date(v.viewed_at) : refNow;
    if (ts.getTime() >= recentViewCutoff.getTime()) {
      recentlyViewedIds.add(pid);
    }
    if (!viewsByProp.has(pid)) viewsByProp.set(pid, []);
    viewsByProp.get(pid).push(ts);
  }
  for (const [pid, timestamps] of viewsByProp.entries()) {
    timestamps.sort((a, b) => b.getTime() - a.getTime());
    const capped = timestamps.slice(0, MAX_VIEW_EVENTS_PER_PROPERTY).reverse();
    let totalViewWeight = 0;
    capped.forEach((ts, idx) => {
      const base = idx === 0 ? SIGNAL_WEIGHTS.single_view : SIGNAL_WEIGHTS.repeated_view;
      totalViewWeight += computeDecayedWeight(base, computeAgeDays(ts, refNow), DEFAULT_HALF_LIFE_DAYS);
    });
    registerAnchor(pid, 'view', totalViewWeight);
  }

  const topAnchors = Array.from(anchorByProperty.values())
    .sort((a, b) => b.weight - a.weight || a.propertyId - b.propertyId)
    .slice(0, RECOMMENDATION_ENGINE_CONFIG.SIMILARITY_CONFIG.MAX_ANCHOR_PROPERTIES);

  const hasSearchActivity = searchRows.some((r) => isAfterCutoff(r.created_at));

  return {
    favoritedPropertyIds,
    recentlyViewedIds,
    recentlyInquiredIds,
    hasSearchActivity,
    anchors: topAnchors,
  };
}

/**
 * Batch-load Phase 5 precomputed similarity edges for the user's anchor properties.
 * Returns Map<candidatePropertyId, Array<{ anchorPropertyId, anchorSource, anchorWeight, similarityScore }>>.
 */
async function loadSimilarityLinksForAnchors(anchors) {
  const byCandidate = new Map();
  if (!Array.isArray(anchors) || anchors.length === 0) return byCandidate;

  const anchorMap = new Map(anchors.map((a) => [a.propertyId, a]));
  const anchorIds = anchors.map((a) => a.propertyId);

  const [rows] = await pool.query(
    `SELECT source_property_id, similar_property_id, similarity_score
     FROM property_similarities
     WHERE source_property_id IN (?)`,
    [anchorIds]
  );

  for (const row of rows) {
    const anchor = anchorMap.get(Number(row.source_property_id));
    if (!anchor) continue;
    const candId = Number(row.similar_property_id);
    if (!byCandidate.has(candId)) byCandidate.set(candId, []);
    byCandidate.get(candId).push({
      anchorPropertyId: anchor.propertyId,
      anchorSource: anchor.source,
      anchorWeight: anchor.weight,
      similarityScore: Number(row.similarity_score),
    });
  }

  return byCandidate;
}

/**
 * Batch-load active candidate properties with SQL-level hard filters where safe,
 * then enrich with features, scenic views, image counts, and popularity metrics.
 */
async function loadCandidateProperties({
  targetCurrency,
  preferences,
  referencePropertyId,
  favoritedPropertyIds,
  excludePropertyIds,
  excludeFavorited,
}) {
  const whereClauses = ["p.status = 'active'", 'p.currency_code = ?'];
  const params = [String(targetCurrency).toUpperCase()];

  if (referencePropertyId !== null) {
    whereClauses.push('p.id <> ?');
    params.push(Number(referencePropertyId));
  }

  const excludedSet = new Set();
  if (excludeFavorited && favoritedPropertyIds) {
    for (const fid of favoritedPropertyIds) excludedSet.add(Number(fid));
  }
  if (excludePropertyIds) {
    for (const eid of excludePropertyIds) excludedSet.add(Number(eid));
  }
  if (excludedSet.size > 0) {
    whereClauses.push('p.id NOT IN (?)');
    params.push(Array.from(excludedSet));
  }

  // Safe SQL push-down for unambiguous Must-have gates
  if (preferences) {
    if (preferences.listing_type && preferences.listing_type_priority === 'must_have') {
      whereClauses.push('p.listing_type = ?');
      params.push(normStr(preferences.listing_type));
      if (normStr(preferences.listing_type) === 'rent' && preferences.rental_period) {
        whereClauses.push('p.rental_period = ?');
        params.push(normStr(preferences.rental_period));
      }
    }

    const mustHaveTypes = (preferences.propertyTypes || []).filter((t) => t.priority === 'must_have');
    if (mustHaveTypes.length > 0) {
      const typeIds = Array.from(new Set(mustHaveTypes.map((t) => Number(t.property_type_id))));
      whereClauses.push('p.property_type_id IN (?)');
      params.push(typeIds);
    }

    const mustHaveLocs = (preferences.locations || []).filter((l) => l.priority === 'must_have');
    if (mustHaveLocs.length > 0) {
      const emirates = Array.from(new Set(mustHaveLocs.map((l) => normStr(l.emirate)).filter(Boolean)));
      if (emirates.length > 0) {
        whereClauses.push('p.emirate IN (?)');
        params.push(emirates);
      }
    }
  }

  const [propRows] = await pool.query(
    `SELECT p.*, pt.name AS property_type_name, pt.category AS property_category
     FROM properties p
     LEFT JOIN property_types pt ON pt.id = p.property_type_id
     WHERE ${whereClauses.join(' AND ')}`,
    params
  );

  if (propRows.length === 0) {
    return { candidates: [], maxPopularity: 0 };
  }

  const candIds = propRows.map((p) => Number(p.id));
  const candMap = new Map(
    propRows.map((p) => [
      Number(p.id),
      { ...p, features: [], scenic_views: [], image_count: 0, popularity_score: 0 },
    ])
  );

  // Batch enrich in 4 parallel queries (zero N+1)
  const [[featureRows], [viewRows], [imgRows], [popRows]] = await Promise.all([
    pool.query(
      'SELECT property_id, feature_name, feature_value FROM property_features WHERE property_id IN (?)',
      [candIds]
    ),
    pool.query(
      `SELECT pvm.property_id, pvo.id, pvo.slug
       FROM property_view_mappings pvm
       JOIN property_view_options pvo ON pvo.id = pvm.view_option_id
       WHERE pvm.property_id IN (?)`,
      [candIds]
    ),
    pool.query(
      'SELECT property_id, COUNT(*) AS cnt FROM property_images WHERE property_id IN (?) GROUP BY property_id',
      [candIds]
    ),
    pool.query(
      `SELECT p.id AS property_id,
              (SELECT COUNT(*) FROM favorites f WHERE f.property_id = p.id) * 2 +
              (SELECT COUNT(*) FROM inquiries i WHERE i.property_id = p.id) * 3 +
              (SELECT COUNT(*) FROM property_views pv WHERE pv.property_id = p.id) AS pop_score
       FROM properties p
       WHERE p.id IN (?)`,
      [candIds]
    ),
  ]);

  for (const f of featureRows) {
    const target = candMap.get(Number(f.property_id));
    if (target) target.features.push(f);
  }
  for (const v of viewRows) {
    const target = candMap.get(Number(v.property_id));
    if (target) target.scenic_views.push({ id: Number(v.id), slug: v.slug });
  }
  for (const im of imgRows) {
    const target = candMap.get(Number(im.property_id));
    if (target) target.image_count = Number(im.cnt);
  }

  let maxPopularity = 0;
  for (const pr of popRows) {
    const target = candMap.get(Number(pr.property_id));
    const pop = Number(pr.pop_score) || 0;
    if (target) target.popularity_score = pop;
    if (pop > maxPopularity) maxPopularity = pop;
  }

  return {
    candidates: Array.from(candMap.values()),
    maxPopularity,
  };
}

async function loadUserSettingsAndFeedback(userId, refNow) {
  const [[settingRows], [feedbackRows]] = await Promise.all([
    pool.query(
      `SELECT personalization_enabled, activity_cleared_at, inferred_reset_at
       FROM user_recommendation_settings
       WHERE user_id = ?
       LIMIT 1`,
      [userId]
    ),
    pool.query(
      `SELECT property_id, feedback_type, expires_at, updated_at, created_at
       FROM user_recommendation_feedback
       WHERE user_id = ?
         AND (expires_at IS NULL OR expires_at > ?)`,
      [userId, refNow]
    ),
  ]);

  const personalizationEnabled =
    settingRows.length === 0 ? true : Number(settingRows[0].personalization_enabled) === 1;

  const notInterestedIds = new Set();
  const notInterestedRows = [];
  const moreLikeThisRows = [];

  for (const row of feedbackRows) {
    const pid = Number(row.property_id);
    if (row.feedback_type === 'not_interested') {
      notInterestedIds.add(pid);
      notInterestedRows.push({
        propertyId: pid,
        updatedAt: row.updated_at || row.created_at || refNow,
      });
    } else if (row.feedback_type === 'more_like_this') {
      moreLikeThisRows.push({
        propertyId: pid,
        updatedAt: row.updated_at || row.created_at || refNow,
      });
    }
  }

  return {
    personalizationEnabled,
    activityClearedAt: settingRows[0]?.activity_cleared_at || null,
    notInterestedIds,
    notInterestedRows,
    moreLikeThisRows,
    activeFeedbackCount: feedbackRows.length,
  };
}

async function loadNegativeFeedbackPenalties(notInterestedRows, refNow) {
  const penalties = new Map();
  if (!Array.isArray(notInterestedRows) || notInterestedRows.length === 0) return penalties;

  const cfg = RECOMMENDATION_ENGINE_CONFIG.FEEDBACK_CONFIG;
  const sourceIds = notInterestedRows.map((r) => r.propertyId);
  const decayBySource = new Map();
  for (const r of notInterestedRows) {
    const ageDays = computeAgeDays(r.updatedAt, refNow);
    const decay = Math.pow(2, -ageDays / cfg.NOT_INTERESTED_SIMILAR_HALF_LIFE_DAYS);
    decayBySource.set(r.propertyId, decay);
  }

  const [rows] = await pool.query(
    `SELECT source_property_id, similar_property_id, similarity_score
     FROM property_similarities
     WHERE source_property_id IN (?)`,
    [sourceIds]
  );

  for (const row of rows) {
    const decay = decayBySource.get(Number(row.source_property_id)) || 0;
    const simRatio = Math.max(0, Math.min(1, Number(row.similarity_score) / 100));
    const penalty = cfg.NOT_INTERESTED_SIMILAR_MAX_PENALTY * simRatio * decay;
    const mult = Math.max(1 - cfg.NOT_INTERESTED_SIMILAR_MAX_PENALTY, 1 - penalty);
    const candId = Number(row.similar_property_id);
    const prev = penalties.get(candId);
    if (prev === undefined || mult < prev) {
      penalties.set(candId, mult);
    }
  }

  return penalties;
}

/**
 * Compute ranked, diversified, explained hybrid recommendations for an authenticated user.
 */
async function getHybridRecommendations(userId, context = {}) {
  const uid = Number(userId);
  if (!Number.isInteger(uid) || uid <= 0) {
    throw new Error('Valid authenticated userId is required');
  }

  const refNow = context.now instanceof Date ? context.now : context.now ? new Date(context.now) : new Date();
  const limit = context.limit ?? RECOMMENDATION_ENGINE_CONFIG.DEFAULT_LIMIT;
  const offset = context.offset ?? 0;
  const referencePropertyId =
    context.referencePropertyId !== undefined && context.referencePropertyId !== null
      ? Number(context.referencePropertyId)
      : null;
  const excludeFavorited = context.excludeFavorited !== false;
  const callerExcludeIds = new Set(
    (context.excludePropertyIds || []).map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0)
  );
  const recentlyShownIds = new Set(
    (context.recentlyShownIds || []).map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0)
  );

  // 1. Batch-load user preferences, Phase 4 inferred interests, raw activity, and Phase 8 settings/feedback
  const [preferences, inferredData, rawActivity, settingsData] = await Promise.all([
    loadExplicitPreferences(uid),
    loadInferredProfileAndInterests(uid),
    loadRawUserActivity(uid, refNow),
    loadUserSettingsAndFeedback(uid, refNow),
  ]);

  const activityData = buildUserActivityAndAnchors(
    rawActivity,
    refNow,
    settingsData.activityClearedAt
  );

  const personalizationEnabled = settingsData.personalizationEnabled;

  // When personalization is disabled: return General UAE Discovery feed only
  // (still respecting active listings, currency scope, exclusions & favorites, without deleting saved data).
  if (!personalizationEnabled) {
    const targetCurrency = resolveTargetCurrency(null, [], context);
    const candidateBundle = await loadCandidateProperties({
      targetCurrency,
      preferences: null,
      referencePropertyId,
      favoritedPropertyIds: activityData.favoritedPropertyIds,
      excludePropertyIds: callerExcludeIds,
      excludeFavorited,
    });

    const eligibleCandidates = candidateBundle.candidates.filter((prop) =>
      evaluateCandidateEligibility(prop, {
        preferences: null,
        targetCurrency,
        referencePropertyId,
        favoritedPropertyIds: activityData.favoritedPropertyIds,
        excludePropertyIds: callerExcludeIds,
        excludeFavorited,
      }).eligible
    );

    const scoredCandidates = eligibleCandidates.map((prop) => {
      const discovery = scoreGeneralDiscovery(prop, {
        now: refNow,
        maxPopularity: candidateBundle.maxPopularity,
      });
      return {
        property_id: Number(prop.id),
        property: prop,
        overall_score: discovery.score,
        base_score: discovery.score,
        contributions: {
          explicit_preferred: 0,
          inferred_interests: 0,
          property_similarity: 0,
          general_discovery: discovery.score,
        },
        effective_weights: {
          explicit_preferred: 0,
          inferred_interests: 0,
          property_similarity: 0,
          general_discovery: 1,
        },
        exposure_adjustments: { multiplier: 1, flags: [] },
        score_breakdown: {
          explicit_preferred: { available: false, score: 0, top_signal: null, matched_signals: [] },
          inferred_interests: { available: false, score: 0, top_signal: null, matched_signals: [], avg_confidence: 0 },
          property_similarity: { available: false, score: 0, best_anchor_source: null, matched_anchors: [] },
          general_discovery: discovery,
        },
      };
    });

    const ranked = rankWithDiversity(scoredCandidates, { limit, offset });
    const recommendations = ranked.map((item) => {
      const p = item.property;
      return {
        property_id: item.property_id,
        overall_score: item.overall_score,
        base_score: item.base_score,
        diversity_multiplier: item.diversity_multiplier,
        explanation: 'Popular listing available now',
        explanation_source: 'general_discovery',
        score_breakdown: {
          effective_weights: item.effective_weights,
          contributions: item.contributions,
          ...item.score_breakdown,
        },
        exposure_adjustments: item.exposure_adjustments,
        property_summary: {
          title: p.title,
          property_type_name: p.property_type_name,
          commercial_subtype: p.commercial_subtype,
          listing_type: p.listing_type,
          rental_period: p.rental_period,
          price: Number(p.price),
          currency_code: p.currency_code,
          emirate: p.emirate,
          community: p.community,
          building_name: p.building_name,
          is_studio: p.is_studio,
          bedrooms: p.bedrooms,
          built_up_area_sqft: p.built_up_area_sqft,
          plot_area_sqft: p.plot_area_sqft,
        },
      };
    });

    return {
      user_id: uid,
      currency_scope: targetCurrency,
      total_eligible: eligibleCandidates.length,
      recommendations,
      meta: {
        personalization_enabled: false,
        active_feedback_count: settingsData.activeFeedbackCount,
        available_components: ['general_discovery'],
        effective_weights: {
          explicit_preferred: 0,
          inferred_interests: 0,
          property_similarity: 0,
          general_discovery: 1,
        },
        inferred_profile_exists: inferredData.exists,
        inferred_profile_stale: inferredData.isStale,
        anchor_count: 0,
        generated_at: refNow,
      },
    };
  }

  // Merge active `not_interested` suppressions into exclusion set
  const excludePropertyIds = new Set(callerExcludeIds);
  for (const nid of settingsData.notInterestedIds) {
    excludePropertyIds.add(nid);
  }

  // Merge active `more_like_this` feedback properties as controlled similarity anchors
  const mergedAnchorsMap = new Map(activityData.anchors.map((a) => [a.propertyId, a]));
  const fbCfg = RECOMMENDATION_ENGINE_CONFIG.FEEDBACK_CONFIG;
  for (const row of settingsData.moreLikeThisRows) {
    const w = computeDecayedWeight(
      fbCfg.MORE_LIKE_THIS_ANCHOR_WEIGHT,
      computeAgeDays(row.updatedAt, refNow),
      BEHAVIOUR_ANALYSIS_CONFIG.DEFAULT_HALF_LIFE_DAYS
    );
    const prev = mergedAnchorsMap.get(row.propertyId);
    if (!prev || w >= prev.weight) {
      mergedAnchorsMap.set(row.propertyId, {
        propertyId: row.propertyId,
        source: 'feedback_more_like_this',
        weight: w,
      });
    }
  }
  const mergedAnchors = Array.from(mergedAnchorsMap.values())
    .sort((a, b) => b.weight - a.weight || a.propertyId - b.propertyId)
    .slice(0, RECOMMENDATION_ENGINE_CONFIG.SIMILARITY_CONFIG.MAX_ANCHOR_PROPERTIES);

  const targetCurrency = resolveTargetCurrency(preferences, inferredData.interests, context);

  // 2. Batch-load Phase 5 precomputed similarity edges, negative feedback penalties, and candidates
  const [similarityLinksByCandidate, feedbackPenaltiesByCandidate, candidateBundle] =
    await Promise.all([
      loadSimilarityLinksForAnchors(mergedAnchors),
      loadNegativeFeedbackPenalties(settingsData.notInterestedRows, refNow),
      loadCandidateProperties({
        targetCurrency,
        preferences,
        referencePropertyId,
        favoritedPropertyIds: activityData.favoritedPropertyIds,
        excludePropertyIds,
        excludeFavorited,
      }),
    ]);

  // 3. Enforce strict hard eligibility & Must-have constraints BEFORE scoring
  const eligibleCandidates = candidateBundle.candidates.filter((prop) => {
    const check = evaluateCandidateEligibility(prop, {
      preferences,
      targetCurrency,
      referencePropertyId,
      favoritedPropertyIds: activityData.favoritedPropertyIds,
      excludePropertyIds,
      excludeFavorited,
    });
    return check.eligible;
  });

  if (eligibleCandidates.length === 0) {
    return {
      user_id: uid,
      currency_scope: targetCurrency,
      total_eligible: 0,
      recommendations: [],
      meta: {
        personalization_enabled: true,
        active_feedback_count: settingsData.activeFeedbackCount,
        available_components: [],
        effective_weights: {},
        inferred_profile_exists: inferredData.exists,
        inferred_profile_stale: inferredData.isStale,
        anchor_count: mergedAnchors.length,
        generated_at: refNow,
      },
    };
  }

  // 4. Score each eligible candidate across the 4 components
  const inferredIndex = buildInferredDimensionIndex(inferredData.interests, targetCurrency);
  const availableComponentSet = new Set();
  let sampleEffectiveWeights = {};

  const scoredCandidates = eligibleCandidates.map((prop) => {
    const explicit = scoreExplicitPreferred(prop, preferences);
    const inferred = scoreInferredInterests(prop, inferredIndex);
    const similarity = scorePropertySimilarity(prop, similarityLinksByCandidate);
    const discovery = scoreGeneralDiscovery(prop, {
      now: refNow,
      maxPopularity: candidateBundle.maxPopularity,
    });

    if (explicit.available) availableComponentSet.add('explicit_preferred');
    if (inferred.available) availableComponentSet.add('inferred_interests');
    if (similarity.available) availableComponentSet.add('property_similarity');
    if (discovery.available) availableComponentSet.add('general_discovery');

    const combined = combineHybridScores({ explicit, inferred, similarity, discovery });
    sampleEffectiveWeights = combined.effective_weights;

    return {
      property_id: Number(prop.id),
      property: prop,
      overall_score: combined.overall_score,
      contributions: combined.contributions,
      effective_weights: combined.effective_weights,
      score_breakdown: {
        explicit_preferred: explicit,
        inferred_interests: inferred,
        property_similarity: similarity,
        general_discovery: discovery,
      },
    };
  });

  // 5. Apply temporary exposure & negative feedback adjustments + diversity ranking
  const exposureAdjusted = applyExposureAdjustments(scoredCandidates, {
    recentlyViewedIds: activityData.recentlyViewedIds,
    recentlyInquiredIds: activityData.recentlyInquiredIds,
    recentlyShownIds,
    feedbackPenaltiesByCandidate,
  });

  const ranked = rankWithDiversity(exposureAdjusted, { limit, offset });

  // 6. Attach evidence-based explanation and clean output payload
  const recommendations = ranked.map((item) => {
    const exp = generateRecommendationExplanation(item, {
      hasSearchActivity: activityData.hasSearchActivity,
    });
    const p = item.property;

    return {
      property_id: item.property_id,
      overall_score: item.overall_score,
      base_score: item.base_score,
      diversity_multiplier: item.diversity_multiplier,
      explanation: exp.explanation,
      explanation_source: exp.explanation_source,
      score_breakdown: {
        effective_weights: item.effective_weights,
        contributions: item.contributions,
        explicit_preferred: item.score_breakdown.explicit_preferred,
        inferred_interests: item.score_breakdown.inferred_interests,
        property_similarity: item.score_breakdown.property_similarity,
        general_discovery: item.score_breakdown.general_discovery,
      },
      exposure_adjustments: item.exposure_adjustments,
      property_summary: {
        title: p.title,
        property_type_name: p.property_type_name,
        commercial_subtype: p.commercial_subtype,
        listing_type: p.listing_type,
        rental_period: p.rental_period,
        price: Number(p.price),
        currency_code: p.currency_code,
        emirate: p.emirate,
        community: p.community,
        building_name: p.building_name,
        is_studio: p.is_studio,
        bedrooms: p.bedrooms,
        built_up_area_sqft: p.built_up_area_sqft,
        plot_area_sqft: p.plot_area_sqft,
      },
    };
  });

  return {
    user_id: uid,
    currency_scope: targetCurrency,
    total_eligible: eligibleCandidates.length,
    recommendations,
    meta: {
      personalization_enabled: true,
      active_feedback_count: settingsData.activeFeedbackCount,
      available_components: Array.from(availableComponentSet),
      effective_weights: sampleEffectiveWeights,
      inferred_profile_exists: inferredData.exists,
      inferred_profile_stale: inferredData.isStale,
      anchor_count: mergedAnchors.length,
      generated_at: refNow,
    },
  };
}

module.exports = {
  getHybridRecommendations,
};
