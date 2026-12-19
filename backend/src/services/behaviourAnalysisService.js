/**
 * Phase 4 — Behaviour Analysis and Inferred Interests Service.
 *
 * Deterministic, rule-based engine that analyses existing activity records:
 *   - property_views (page-view analytics — NOT scenic views)
 *   - favorites
 *   - inquiries
 *   - user_search_activities
 *
 * Stores inferred interests separately in `user_inferred_interests` and
 * tracks staleness/refresh metadata in `user_interest_profiles`.
 *
 * STRICT GUARANTEES:
 *   - NEVER reads/writes/overwrites `user_preferences` or its child tables.
 *   - NEVER modifies or duplicates activity rows.
 *   - NEVER mixes AED and INR budgets.
 *   - NEVER substitutes legacy `area_sqft` for UAE `built_up_area_sqft`.
 */

const pool = require('../config/db');
const { VALID_EMIRATES, EMIRATE_ALIAS_MAP } = require('../utils/uaePropertyUtils');
const {
  BEHAVIOUR_ANALYSIS_CONFIG,
  clamp,
  round2,
  round4,
  computeAgeDays,
  computeDecayedWeight,
  computeConfidenceScore,
} = require('../utils/behaviourAnalysisConfig');
const { invalidateUserRecommendationCache } = require('../utils/recommendationCache');

const VALID_EMIRATE_SET = new Set(VALID_EMIRATES);
const FALSY_FEATURE_VALUES = new Set(['false', '0', 'no', 'n', 'off', 'disabled', 'none', 'null', '']);
const VALID_LISTING_TYPES = new Set(['sale', 'rent']);
const VALID_RENTAL_PERIODS = new Set(['monthly', 'yearly']);
const VALID_COMPLETION_STATUSES = new Set(['ready', 'off_plan']);
const VALID_OWNERSHIP_TYPES = new Set(['freehold', 'leasehold']);
const VALID_FURNISHING_STATUSES = new Set([
  'unfurnished',
  'semi_furnished',
  'furnished',
  'bare_shell',
  'warm_shell',
]);

function normalizeEmirateSlug(value) {
  if (value === null || value === undefined) return null;
  const raw = String(value).trim().toLowerCase();
  if (!raw) return null;
  if (VALID_EMIRATE_SET.has(raw)) return raw;
  return EMIRATE_ALIAS_MAP[raw] || null;
}

function normalizePositiveNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return null;
  return num;
}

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

function isFeatureEnabled(featureValue) {
  if (featureValue === null || featureValue === undefined) return false;
  if (typeof featureValue === 'boolean') return featureValue;
  if (typeof featureValue === 'number') return featureValue !== 0;
  const norm = String(featureValue).trim().toLowerCase();
  return !FALSY_FEATURE_VALUES.has(norm);
}

function bucketParkingValue(spaces) {
  const num = normalizePositiveNumber(spaces);
  if (num === null) return null;
  const intVal = Math.floor(num);
  if (intVal <= 0) return null;
  return intVal >= 4 ? '4+' : String(intVal);
}

function formatDateOrNull(value) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isFinite(d.getTime()) ? d : null;
}

/**
 * Lightweight, non-blocking helper to flag a user's inferred profile as stale
 * whenever meaningful activity occurs. Never throws so primary writes never fail.
 */
async function markUserInterestProfileStale(userId) {
  const uid = Number(userId);
  if (!Number.isInteger(uid) || uid <= 0) return;

  try {
    await pool.query(
      `INSERT INTO user_interest_profiles (user_id, is_stale, last_activity_at)
       VALUES (?, 1, NOW())
       ON DUPLICATE KEY UPDATE
         is_stale = 1,
         last_activity_at = NOW()`,
      [uid]
    );
  } catch (err) {
    console.warn(`[behaviourAnalysis] Failed to mark profile stale for user ${uid}:`, err.message);
  }
}

/**
 * Extract categorical dimension entries (non-numeric) from a property row.
 * Missing/NULL attributes are strictly omitted.
 */
function extractPropertyCategoricalAttributes(prop) {
  const attrs = [];
  if (!prop) return attrs;

  const emirate = normalizeEmirateSlug(prop.emirate);
  if (emirate) attrs.push({ dimension: 'emirate', value: emirate });

  if (typeof prop.community === 'string' && prop.community.trim().length > 0) {
    attrs.push({
      dimension: 'community',
      value: prop.community.trim().slice(0, 150),
      bucketKey: prop.community.trim().toLowerCase(),
    });
  }

  const propTypeName =
    typeof prop.property_type_name === 'string'
      ? prop.property_type_name.trim().toLowerCase()
      : null;
  if (propTypeName) {
    attrs.push({ dimension: 'property_type', value: propTypeName });
  }

  const commercialSubtype =
    typeof prop.commercial_subtype === 'string'
      ? prop.commercial_subtype.trim().toLowerCase()
      : null;
  if (commercialSubtype) {
    attrs.push({ dimension: 'commercial_subtype', value: commercialSubtype });
  }

  const listingType =
    typeof prop.listing_type === 'string' ? prop.listing_type.trim().toLowerCase() : null;
  if (listingType && VALID_LISTING_TYPES.has(listingType)) {
    attrs.push({ dimension: 'listing_type', value: listingType });
  }

  if (listingType === 'rent' && typeof prop.rental_period === 'string') {
    const rentalPeriod = prop.rental_period.trim().toLowerCase();
    if (VALID_RENTAL_PERIODS.has(rentalPeriod)) {
      attrs.push({ dimension: 'rental_period', value: rentalPeriod });
    }
  }

  // Bedrooms / Studio: never infer for Plot or Commercial, never infer from NULL or 0
  const isPlotOrCommercial =
    propTypeName === 'plot' ||
    propTypeName === 'commercial' ||
    prop.property_category === 'land' ||
    prop.property_category === 'commercial';

  if (!isPlotOrCommercial) {
    if (Number(prop.is_studio) === 1) {
      attrs.push({ dimension: 'bedrooms', value: 'studio' });
    } else if (prop.bedrooms !== null && prop.bedrooms !== undefined && Number(prop.bedrooms) > 0) {
      attrs.push({ dimension: 'bedrooms', value: String(Math.floor(Number(prop.bedrooms))) });
    }
  }

  const furnishing =
    typeof prop.furnishing_status === 'string'
      ? prop.furnishing_status.trim().toLowerCase()
      : null;
  if (furnishing && VALID_FURNISHING_STATUSES.has(furnishing)) {
    attrs.push({ dimension: 'furnishing', value: furnishing });
  }

  const completion =
    typeof prop.completion_status === 'string'
      ? prop.completion_status.trim().toLowerCase()
      : null;
  if (completion && VALID_COMPLETION_STATUSES.has(completion)) {
    attrs.push({ dimension: 'completion_status', value: completion });
  }

  const ownership =
    typeof prop.ownership_type === 'string' ? prop.ownership_type.trim().toLowerCase() : null;
  if (ownership && VALID_OWNERSHIP_TYPES.has(ownership)) {
    attrs.push({ dimension: 'ownership_type', value: ownership });
  }

  if (Number(prop.maids_room) === 1) {
    attrs.push({ dimension: 'maids_room', value: 'true' });
  }

  const parkingBucket = bucketParkingValue(prop.parking_spaces);
  if (parkingBucket) {
    attrs.push({ dimension: 'parking', value: parkingBucket });
  }

  // Enabled property features only (skip falsy values like 'false', '0', 'no')
  if (Array.isArray(prop.features)) {
    const seenFeatures = new Set();
    for (const feat of prop.features) {
      if (!feat || !feat.feature_name) continue;
      if (!isFeatureEnabled(feat.feature_value)) continue;
      const key = String(feat.feature_name).trim().toLowerCase().slice(0, 150);
      if (!key || seenFeatures.has(key)) continue;
      seenFeatures.add(key);
      attrs.push({ dimension: 'feature', value: key });
    }
  }

  // Scenic property views (from property_view_mappings + property_view_options)
  if (Array.isArray(prop.scenic_views)) {
    const seenViews = new Set();
    for (const slugRaw of prop.scenic_views) {
      if (!slugRaw) continue;
      const slug = String(slugRaw).trim().toLowerCase().slice(0, 150);
      if (!slug || seenViews.has(slug)) continue;
      seenViews.add(slug);
      attrs.push({ dimension: 'scenic_view', value: slug });
    }
  }

  return attrs;
}

/**
 * Extract numeric observations (budget separated by currency, BUA, Plot Area) from a property.
 */
function extractPropertyNumericObservations(prop) {
  const obs = [];
  if (!prop) return obs;

  const currency =
    typeof prop.currency_code === 'string' ? prop.currency_code.trim().toUpperCase() : null;
  const price = normalizePositiveNumber(prop.price);
  if (price !== null && currency === 'AED') {
    obs.push({
      dimension: 'budget_aed',
      low: price,
      high: price,
      unit: 'AED',
      currency_code: 'AED',
      isExplicitRange: false,
    });
  } else if (price !== null && currency === 'INR') {
    obs.push({
      dimension: 'budget_inr',
      low: price,
      high: price,
      unit: 'INR',
      currency_code: 'INR',
      isExplicitRange: false,
    });
  }

  const propTypeName =
    typeof prop.property_type_name === 'string'
      ? prop.property_type_name.trim().toLowerCase()
      : null;
  const isPlot = propTypeName === 'plot' || prop.property_category === 'land';

  if (!isPlot) {
    const bua = normalizePositiveNumber(prop.built_up_area_sqft);
    if (bua !== null) {
      obs.push({
        dimension: 'bua_sqft',
        low: bua,
        high: bua,
        unit: 'sqft',
        currency_code: null,
        isExplicitRange: false,
      });
    }
  }

  const plotArea = normalizePositiveNumber(prop.plot_area_sqft);
  if (plotArea !== null) {
    obs.push({
      dimension: 'plot_area_sqft',
      low: plotArea,
      high: plotArea,
      unit: 'sqft',
      currency_code: null,
      isExplicitRange: false,
    });
  }

  return obs;
}

/**
 * Extract categorical attributes from a submitted `user_search_activities` row.
 */
function extractSearchCategoricalAttributes(search, viewOptionSlugById) {
  const attrs = [];
  if (!search) return attrs;

  const emirate = normalizeEmirateSlug(search.emirate);
  if (emirate) attrs.push({ dimension: 'emirate', value: emirate });

  if (typeof search.community === 'string' && search.community.trim().length > 0) {
    attrs.push({
      dimension: 'community',
      value: search.community.trim().slice(0, 150),
      bucketKey: search.community.trim().toLowerCase(),
    });
  }

  const propTypeName =
    typeof search.property_type_name === 'string'
      ? search.property_type_name.trim().toLowerCase()
      : null;
  if (propTypeName) {
    attrs.push({ dimension: 'property_type', value: propTypeName });
  }

  const commercialSubtype =
    typeof search.commercial_subtype === 'string'
      ? search.commercial_subtype.trim().toLowerCase()
      : null;
  if (commercialSubtype) {
    attrs.push({ dimension: 'commercial_subtype', value: commercialSubtype });
  }

  const listingType =
    typeof search.listing_type === 'string' ? search.listing_type.trim().toLowerCase() : null;
  if (listingType && VALID_LISTING_TYPES.has(listingType)) {
    attrs.push({ dimension: 'listing_type', value: listingType });
  }

  if (listingType === 'rent' && typeof search.rental_period === 'string') {
    const rentalPeriod = search.rental_period.trim().toLowerCase();
    if (VALID_RENTAL_PERIODS.has(rentalPeriod)) {
      attrs.push({ dimension: 'rental_period', value: rentalPeriod });
    }
  }

  if (Number(search.is_studio) === 1) {
    attrs.push({ dimension: 'bedrooms', value: 'studio' });
  } else if (search.bedrooms !== null && search.bedrooms !== undefined && Number(search.bedrooms) > 0) {
    attrs.push({ dimension: 'bedrooms', value: String(Math.floor(Number(search.bedrooms))) });
  } else if (
    search.min_bedrooms !== null &&
    search.min_bedrooms !== undefined &&
    Number(search.min_bedrooms) > 0
  ) {
    attrs.push({ dimension: 'bedrooms', value: String(Math.floor(Number(search.min_bedrooms))) });
  }

  const furnishing =
    typeof search.furnishing_status === 'string'
      ? search.furnishing_status.trim().toLowerCase()
      : null;
  if (furnishing && VALID_FURNISHING_STATUSES.has(furnishing)) {
    attrs.push({ dimension: 'furnishing', value: furnishing });
  }

  const completion =
    typeof search.completion_status === 'string'
      ? search.completion_status.trim().toLowerCase()
      : null;
  if (completion && VALID_COMPLETION_STATUSES.has(completion)) {
    attrs.push({ dimension: 'completion_status', value: completion });
  }

  const ownership =
    typeof search.ownership_type === 'string' ? search.ownership_type.trim().toLowerCase() : null;
  if (ownership && VALID_OWNERSHIP_TYPES.has(ownership)) {
    attrs.push({ dimension: 'ownership_type', value: ownership });
  }

  if (Number(search.maids_room) === 1) {
    attrs.push({ dimension: 'maids_room', value: 'true' });
  }

  const parkingBucket = bucketParkingValue(search.min_parking_spaces);
  if (parkingBucket) {
    attrs.push({ dimension: 'parking', value: parkingBucket });
  }

  const viewIds = parseJsonSafe(search.view_ids_json);
  if (Array.isArray(viewIds) && viewOptionSlugById) {
    const seenViews = new Set();
    for (const rawId of viewIds) {
      const slug = viewOptionSlugById.get(Number(rawId));
      if (!slug || seenViews.has(slug)) continue;
      seenViews.add(slug);
      attrs.push({ dimension: 'scenic_view', value: slug });
    }
  }

  const extraFilters = parseJsonSafe(search.extra_filters_json);
  if (extraFilters && Array.isArray(extraFilters.features)) {
    const seenFeatures = new Set();
    for (const rawFeat of extraFilters.features) {
      if (typeof rawFeat !== 'string') continue;
      const key = rawFeat.trim().toLowerCase().slice(0, 150);
      if (!key || seenFeatures.has(key)) continue;
      seenFeatures.add(key);
      attrs.push({ dimension: 'feature', value: key });
    }
  }

  return attrs;
}

/**
 * Extract numeric observations (budget separated by currency, BUA, Plot Area) from a search.
 */
function extractSearchNumericObservations(search) {
  const obs = [];
  if (!search) return obs;

  const rawCurrency =
    typeof search.currency_code === 'string' ? search.currency_code.trim().toUpperCase() : null;
  const effectiveCurrency = rawCurrency || (normalizeEmirateSlug(search.emirate) ? 'AED' : null);

  const minPrice = normalizePositiveNumber(search.min_price);
  const maxPrice = normalizePositiveNumber(search.max_price);
  if ((minPrice !== null || maxPrice !== null) && (effectiveCurrency === 'AED' || effectiveCurrency === 'INR')) {
    const low = minPrice !== null ? minPrice : maxPrice;
    const high = maxPrice !== null ? maxPrice : minPrice;
    const dim = effectiveCurrency === 'AED' ? 'budget_aed' : 'budget_inr';
    obs.push({
      dimension: dim,
      low: Math.min(low, high),
      high: Math.max(low, high),
      unit: effectiveCurrency,
      currency_code: effectiveCurrency,
      isExplicitRange: minPrice !== null && maxPrice !== null && maxPrice >= minPrice,
    });
  }

  const minBua = normalizePositiveNumber(search.min_bua_sqft);
  const maxBua = normalizePositiveNumber(search.max_bua_sqft);
  if (minBua !== null || maxBua !== null) {
    const low = minBua !== null ? minBua : maxBua;
    const high = maxBua !== null ? maxBua : minBua;
    obs.push({
      dimension: 'bua_sqft',
      low: Math.min(low, high),
      high: Math.max(low, high),
      unit: 'sqft',
      currency_code: null,
      isExplicitRange: minBua !== null && maxBua !== null && maxBua >= minBua,
    });
  }

  const minPlot = normalizePositiveNumber(search.min_plot_area_sqft);
  const maxPlot = normalizePositiveNumber(search.max_plot_area_sqft);
  if (minPlot !== null || maxPlot !== null) {
    const low = minPlot !== null ? minPlot : maxPlot;
    const high = maxPlot !== null ? maxPlot : minPlot;
    obs.push({
      dimension: 'plot_area_sqft',
      low: Math.min(low, high),
      high: Math.max(low, high),
      unit: 'sqft',
      currency_code: null,
      isExplicitRange: minPlot !== null && maxPlot !== null && maxPlot >= minPlot,
    });
  }

  return obs;
}

/**
 * Pure deterministic aggregation engine.
 * Given pre-loaded activity records and property metadata, returns the complete
 * inferred interest rows without touching the database.
 */
function computeInferredInterestsFromActivities({
  views = [],
  favorites = [],
  inquiries = [],
  searches = [],
  propertiesById = new Map(),
  viewOptionSlugById = new Map(),
  now = new Date(),
  halfLifeDays = BEHAVIOUR_ANALYSIS_CONFIG.DEFAULT_HALF_LIFE_DAYS,
  activityClearedAt = null,
}) {
  const {
    SIGNAL_WEIGHTS,
    MAX_VIEW_EVENTS_PER_PROPERTY,
    MIN_DECAYED_WEIGHT_THRESHOLD,
    NUMERIC_RANGE_MIN_INDEPENDENT_SIGNALS,
    MULTI_VALUE_DIMENSIONS,
  } = BEHAVIOUR_ANALYSIS_CONFIG;

  const refNow = now instanceof Date ? now : new Date(now);
  const cutoffDate = formatDateOrNull(activityClearedAt);
  const cutoffMs = cutoffDate ? cutoffDate.getTime() : null;
  const isAfterCutoff = (rawTs) => {
    if (cutoffMs === null) return true;
    const d = formatDateOrNull(rawTs);
    return d !== null && d.getTime() > cutoffMs;
  };
  const signals = [];
  let latestActivityAt = null;

  const trackLatest = (ts) => {
    const d = formatDateOrNull(ts);
    if (d && (!latestActivityAt || d.getTime() > latestActivityAt.getTime())) {
      latestActivityAt = d;
    }
    return d;
  };

  // 1. Inquiries — deduplicate by property_id (keep latest)
  const latestInquiryByProp = new Map();
  for (const inq of inquiries) {
    if (!isAfterCutoff(inq.created_at)) continue;
    const propId = Number(inq.property_id);
    if (!Number.isInteger(propId) || !propertiesById.has(propId)) continue;
    const ts = formatDateOrNull(inq.created_at) || refNow;
    const prev = latestInquiryByProp.get(propId);
    if (!prev || ts.getTime() > prev.ts.getTime()) {
      latestInquiryByProp.set(propId, { propId, ts });
    }
  }
  for (const { propId, ts } of latestInquiryByProp.values()) {
    trackLatest(ts);
    const prop = propertiesById.get(propId);
    signals.push({
      source: 'inquiry',
      entityKey: `inquiry:${propId}`,
      baseWeight: SIGNAL_WEIGHTS.inquiry,
      observedAt: ts,
      categorical: extractPropertyCategoricalAttributes(prop),
      numeric: extractPropertyNumericObservations(prop),
    });
  }

  // 2. Favorites — deduplicate by property_id (keep latest)
  const latestFavoriteByProp = new Map();
  for (const fav of favorites) {
    if (!isAfterCutoff(fav.created_at)) continue;
    const propId = Number(fav.property_id);
    if (!Number.isInteger(propId) || !propertiesById.has(propId)) continue;
    const ts = formatDateOrNull(fav.created_at) || refNow;
    const prev = latestFavoriteByProp.get(propId);
    if (!prev || ts.getTime() > prev.ts.getTime()) {
      latestFavoriteByProp.set(propId, { propId, ts });
    }
  }
  for (const { propId, ts } of latestFavoriteByProp.values()) {
    trackLatest(ts);
    const prop = propertiesById.get(propId);
    signals.push({
      source: 'favorite',
      entityKey: `favorite:${propId}`,
      baseWeight: SIGNAL_WEIGHTS.favorite,
      observedAt: ts,
      categorical: extractPropertyCategoricalAttributes(prop),
      numeric: extractPropertyNumericObservations(prop),
    });
  }

  // 3. Property Views (page views) — cap per property at MAX_VIEW_EVENTS_PER_PROPERTY
  //    All views of the same property share ONE entityKey `view:<property_id>` so
  //    repeated views strengthen weight up to the cap without inflating independence.
  const viewsByProp = new Map();
  for (const v of views) {
    if (!isAfterCutoff(v.viewed_at)) continue;
    const propId = Number(v.property_id);
    if (!Number.isInteger(propId) || !propertiesById.has(propId)) continue;
    const ts = formatDateOrNull(v.viewed_at) || refNow;
    trackLatest(ts);
    if (!viewsByProp.has(propId)) viewsByProp.set(propId, []);
    viewsByProp.get(propId).push({ propId, ts });
  }
  for (const [propId, propViews] of viewsByProp.entries()) {
    // Keep the most recent MAX_VIEW_EVENTS_PER_PROPERTY events
    propViews.sort((a, b) => b.ts.getTime() - a.ts.getTime());
    const capped = propViews.slice(0, MAX_VIEW_EVENTS_PER_PROPERTY).reverse();
    const prop = propertiesById.get(propId);
    const catAttrs = extractPropertyCategoricalAttributes(prop);
    const numObs = extractPropertyNumericObservations(prop);

    capped.forEach((entry, idx) => {
      const baseWeight = idx === 0 ? SIGNAL_WEIGHTS.single_view : SIGNAL_WEIGHTS.repeated_view;
      signals.push({
        source: 'view',
        entityKey: `view:${propId}`,
        baseWeight,
        observedAt: entry.ts,
        categorical: catAttrs,
        numeric: numObs,
      });
    });
  }

  // 4. Submitted search/filter activities
  for (const search of searches) {
    if (!isAfterCutoff(search.created_at)) continue;
    const ts = formatDateOrNull(search.created_at) || refNow;
    trackLatest(ts);
    const categorical = extractSearchCategoricalAttributes(search, viewOptionSlugById);
    const numeric = extractSearchNumericObservations(search);
    if (categorical.length === 0 && numeric.length === 0) continue;

    signals.push({
      source: 'search',
      entityKey: `search:${search.id}`,
      baseWeight: SIGNAL_WEIGHTS.search,
      observedAt: ts,
      categorical,
      numeric,
    });
  }

  // Aggregate categorical dimensions and numeric range dimensions
  // categoricalBuckets: dimension -> Map<bucketKey, accumulator>
  const categoricalBuckets = new Map();
  const dimensionTotalWeight = new Map(); // sum of decayed weights across all values in dimension
  const dimensionSignalWeight = new Map(); // sum of decayed weights of signals that contain >=1 entry for dimension
  const numericBuckets = new Map(); // dimension -> array of weighted observations

  for (const sig of signals) {
    const ageDays = computeAgeDays(sig.observedAt, refNow);
    const decayFactor = Math.pow(2, -ageDays / halfLifeDays);
    const effectiveWeight = computeDecayedWeight(sig.baseWeight, ageDays, halfLifeDays);
    if (effectiveWeight < MIN_DECAYED_WEIGHT_THRESHOLD) continue;

    const dimsSeenInSignal = new Set();

    for (const attr of sig.categorical) {
      const { dimension, value } = attr;
      const bucketKey = (attr.bucketKey || value).toLowerCase();

      if (!categoricalBuckets.has(dimension)) {
        categoricalBuckets.set(dimension, new Map());
      }
      const dimMap = categoricalBuckets.get(dimension);
      if (!dimMap.has(bucketKey)) {
        dimMap.set(bucketKey, {
          dimension,
          value,
          score: 0,
          weightDecaySum: 0,
          positiveSignalCount: 0,
          entityKeys: new Set(),
          sources: new Set(),
          lastObservedAt: null,
        });
      }

      const acc = dimMap.get(bucketKey);
      acc.score += effectiveWeight;
      acc.weightDecaySum += effectiveWeight * decayFactor;
      acc.positiveSignalCount += 1;
      acc.entityKeys.add(sig.entityKey);
      acc.sources.add(sig.source);
      if (!acc.lastObservedAt || sig.observedAt.getTime() > acc.lastObservedAt.getTime()) {
        acc.lastObservedAt = sig.observedAt;
      }

      dimensionTotalWeight.set(dimension, (dimensionTotalWeight.get(dimension) || 0) + effectiveWeight);
      dimsSeenInSignal.add(dimension);
    }

    for (const dim of dimsSeenInSignal) {
      dimensionSignalWeight.set(dim, (dimensionSignalWeight.get(dim) || 0) + effectiveWeight);
    }

    for (const obs of sig.numeric) {
      if (!numericBuckets.has(obs.dimension)) {
        numericBuckets.set(obs.dimension, []);
      }
      numericBuckets.get(obs.dimension).push({
        ...obs,
        weight: effectiveWeight,
        decayFactor,
        entityKey: sig.entityKey,
        source: sig.source,
        observedAt: sig.observedAt,
      });
    }
  }

  const results = [];

  // Finalize categorical dimensions
  for (const [dimension, dimMap] of categoricalBuckets.entries()) {
    const entries = Array.from(dimMap.values()).filter((e) => e.score >= MIN_DECAYED_WEIGHT_THRESHOLD);
    if (entries.length === 0) continue;

    const maxScore = Math.max(...entries.map((e) => e.score));
    const totalWeightForConsistency = MULTI_VALUE_DIMENSIONS.has(dimension)
      ? dimensionSignalWeight.get(dimension) || maxScore
      : dimensionTotalWeight.get(dimension) || maxScore;

    for (const e of entries) {
      const recencyFactor = e.score > 0 ? clamp(e.weightDecaySum / e.score, 0, 1) : 0;
      const consistencyRatio =
        totalWeightForConsistency > 0 ? clamp(e.score / totalWeightForConsistency, 0, 1) : 0;
      const normalizedScore = maxScore > 0 ? round2((e.score / maxScore) * 100) : 0;
      const confidenceScore = computeConfidenceScore({
        effectiveWeight: e.score,
        independentEntities: e.entityKeys.size,
        distinctSources: e.sources.size,
        consistencyRatio,
        recencyFactor,
      });

      results.push({
        dimension,
        interest_value: String(e.value).slice(0, 150),
        interest_score: round4(e.score),
        normalized_score: normalizedScore,
        confidence_score: confidenceScore,
        positive_signal_count: e.positiveSignalCount,
        distinct_source_count: e.sources.size,
        metadata_json: null,
        last_observed_at: e.lastObservedAt,
      });
    }
  }

  // Finalize numeric range dimensions (budget_aed, budget_inr, bua_sqft, plot_area_sqft)
  for (const [dimension, observations] of numericBuckets.entries()) {
    if (observations.length === 0) continue;

    const entityKeys = new Set();
    const sources = new Set();
    let totalWeight = 0;
    let weightDecaySum = 0;
    let weightedMidSum = 0;
    let hasExplicitRange = false;
    let lastObservedAt = null;
    let unit = null;
    let currencyCode = null;

    for (const obs of observations) {
      entityKeys.add(obs.entityKey);
      sources.add(obs.source);
      totalWeight += obs.weight;
      weightDecaySum += obs.weight * obs.decayFactor;
      const mid = (obs.low + obs.high) / 2;
      weightedMidSum += obs.weight * mid;
      if (obs.isExplicitRange && obs.high > obs.low) {
        hasExplicitRange = true;
      }
      if (!lastObservedAt || obs.observedAt.getTime() > lastObservedAt.getTime()) {
        lastObservedAt = obs.observedAt;
      }
      unit = obs.unit;
      currencyCode = obs.currency_code;
    }

    if (totalWeight < MIN_DECAYED_WEIGHT_THRESHOLD) continue;
    // Require sufficient evidence before inferring a numeric range
    if (entityKeys.size < NUMERIC_RANGE_MIN_INDEPENDENT_SIGNALS && !hasExplicitRange) {
      continue;
    }

    const weightedCenter = weightedMidSum / totalWeight;
    const minObserved = Math.min(...observations.map((o) => o.low));
    const maxObserved = Math.max(...observations.map((o) => o.high));

    let rangeMin = minObserved;
    let rangeMax = maxObserved;
    if (rangeMin === rangeMax) {
      rangeMin = Math.max(0, Math.round(weightedCenter * 0.9));
      rangeMax = Math.round(weightedCenter * 1.1);
    } else {
      rangeMin = Math.round(rangeMin);
      rangeMax = Math.round(rangeMax);
    }

    // Weighted variance / coefficient of variation for consistency
    let varianceSum = 0;
    for (const obs of observations) {
      const mid = (obs.low + obs.high) / 2;
      const diff = mid - weightedCenter;
      varianceSum += obs.weight * diff * diff;
    }
    const stdDev = Math.sqrt(varianceSum / totalWeight);
    const cv = weightedCenter > 0 ? stdDev / weightedCenter : 0;
    const consistencyRatio = clamp(1 - cv, 0.2, 1);
    const recencyFactor = clamp(weightDecaySum / totalWeight, 0, 1);

    const confidenceScore = computeConfidenceScore({
      effectiveWeight: totalWeight,
      independentEntities: entityKeys.size,
      distinctSources: sources.size,
      consistencyRatio,
      recencyFactor,
    });

    results.push({
      dimension,
      interest_value: `${rangeMin}-${rangeMax}`.slice(0, 150),
      interest_score: round4(totalWeight),
      normalized_score: 100,
      confidence_score: confidenceScore,
      positive_signal_count: observations.length,
      distinct_source_count: sources.size,
      metadata_json: {
        range_type: 'numeric_range',
        min: rangeMin,
        max: rangeMax,
        weighted_center: Math.round(weightedCenter),
        unit,
        currency_code: currencyCode,
        sample_count: observations.length,
        independent_signals: entityKeys.size,
      },
      last_observed_at: lastObservedAt,
    });
  }

  // Deterministic ordering
  results.sort((a, b) => {
    if (a.dimension !== b.dimension) return a.dimension.localeCompare(b.dimension);
    if (b.interest_score !== a.interest_score) return b.interest_score - a.interest_score;
    return a.interest_value.localeCompare(b.interest_value);
  });

  return {
    interests: results,
    activitySignalCount: signals.length,
    latestActivityAt,
  };
}

function formatInterestRow(row) {
  return {
    dimension: row.dimension,
    value: row.interest_value,
    interest_score: Number(row.interest_score),
    normalized_score: Number(row.normalized_score),
    confidence_score: Number(row.confidence_score),
    positive_signal_count: Number(row.positive_signal_count),
    distinct_source_count: Number(row.distinct_source_count),
    metadata: parseJsonSafe(row.metadata_json),
    last_observed_at: row.last_observed_at || null,
    calculated_at: row.calculated_at || null,
  };
}

function groupInterestsByDimension(formattedInterests) {
  const grouped = {};
  for (const item of formattedInterests) {
    if (!grouped[item.dimension]) {
      grouped[item.dimension] = [];
    }
    grouped[item.dimension].push(item);
  }
  return grouped;
}

/**
 * Concurrency-safe, transactional, idempotent recalculation for one user.
 * Uses a per-user MySQL advisory lock (always released in `finally` before
 * returning the connection to the pool).
 */
async function recalculateUserInterests(
  userId,
  { halfLifeDays = BEHAVIOUR_ANALYSIS_CONFIG.DEFAULT_HALF_LIFE_DAYS, now = new Date() } = {}
) {
  const uid = Number(userId);
  if (!Number.isInteger(uid) || uid <= 0) {
    throw new Error('Valid userId is required');
  }
  const hl = Number(halfLifeDays);
  if (!Number.isFinite(hl) || hl <= 0) {
    throw new Error('halfLifeDays must be a positive finite number');
  }

  const refNow = now instanceof Date ? now : new Date(now);
  const lockName = `estatehub_uii_recalc_${uid}`;
  const lockTimeout = BEHAVIOUR_ANALYSIS_CONFIG.LOCK_TIMEOUT_SECONDS;

  const connection = await pool.getConnection();
  let lockAcquired = false;
  let inTransaction = false;

  try {
    const [[lockRow]] = await connection.query('SELECT GET_LOCK(?, ?) AS acquired', [
      lockName,
      lockTimeout,
    ]);
    lockAcquired = Number(lockRow?.acquired) === 1;
    if (!lockAcquired) {
      const err = new Error('Interest profile recalculation already in progress for this user');
      err.code = 'LOCK_TIMEOUT';
      err.statusCode = 409;
      throw err;
    }

    await connection.beginTransaction();
    inTransaction = true;

    // 0. Load activity_cleared_at privacy cutoff (Phase 8 semantics):
    //    Historical favorites/inquiries are preserved as business records, so Phase 4
    //    must ignore all recommendation signals created on or before activity_cleared_at.
    const [settingsRows] = await connection.query(
      `SELECT activity_cleared_at
       FROM user_recommendation_settings
       WHERE user_id = ?
       LIMIT 1`,
      [uid]
    );
    const activityClearedAt = formatDateOrNull(settingsRows[0]?.activity_cleared_at);

    // 1. Load user's activity records (read-only), strictly enforcing activity_cleared_at in SQL
    //    (comparing TIMESTAMP columns directly inside MySQL avoids any Node/MySQL timezone skew).
    let views;
    let favorites;
    let inquiries;
    let searches;
    if (activityClearedAt) {
      [views] = await connection.query(
        `SELECT pv.id, pv.property_id, pv.viewed_at
         FROM property_views pv
         INNER JOIN user_recommendation_settings urs ON urs.user_id = pv.user_id
         WHERE pv.user_id = ? AND pv.viewed_at > urs.activity_cleared_at
         ORDER BY pv.viewed_at ASC`,
        [uid]
      );
      [favorites] = await connection.query(
        `SELECT f.id, f.property_id, f.created_at
         FROM favorites f
         INNER JOIN user_recommendation_settings urs ON urs.user_id = f.user_id
         WHERE f.user_id = ? AND f.created_at > urs.activity_cleared_at
         ORDER BY f.created_at ASC`,
        [uid]
      );
      [inquiries] = await connection.query(
        `SELECT i.id, i.property_id, i.created_at
         FROM inquiries i
         INNER JOIN user_recommendation_settings urs ON urs.user_id = i.user_id
         WHERE i.user_id = ? AND i.created_at > urs.activity_cleared_at
         ORDER BY i.created_at ASC`,
        [uid]
      );
      [searches] = await connection.query(
        `SELECT usa.*, pt.name AS property_type_name
         FROM user_search_activities usa
         INNER JOIN user_recommendation_settings urs ON urs.user_id = usa.user_id
         LEFT JOIN property_types pt ON pt.id = usa.property_type_id
         WHERE usa.user_id = ? AND usa.created_at > urs.activity_cleared_at
         ORDER BY usa.created_at ASC`,
        [uid]
      );
    } else {
      [views] = await connection.query(
        'SELECT id, property_id, viewed_at FROM property_views WHERE user_id = ? ORDER BY viewed_at ASC',
        [uid]
      );
      [favorites] = await connection.query(
        'SELECT id, property_id, created_at FROM favorites WHERE user_id = ? ORDER BY created_at ASC',
        [uid]
      );
      [inquiries] = await connection.query(
        'SELECT id, property_id, created_at FROM inquiries WHERE user_id = ? ORDER BY created_at ASC',
        [uid]
      );
      [searches] = await connection.query(
        `SELECT usa.*, pt.name AS property_type_name
         FROM user_search_activities usa
         LEFT JOIN property_types pt ON pt.id = usa.property_type_id
         WHERE usa.user_id = ?
         ORDER BY usa.created_at ASC`,
        [uid]
      );
    }

    // 2. Load scenic view options lookup (active + inactive slugs so historical searches resolve)
    const [viewOptions] = await connection.query('SELECT id, slug FROM property_view_options');
    const viewOptionSlugById = new Map();
    for (const vo of viewOptions) {
      viewOptionSlugById.set(Number(vo.id), String(vo.slug).trim().toLowerCase());
    }

    // 3. Batch-load referenced properties, features, and scenic view mappings
    const propIdSet = new Set();
    for (const v of views) propIdSet.add(Number(v.property_id));
    for (const f of favorites) propIdSet.add(Number(f.property_id));
    for (const i of inquiries) propIdSet.add(Number(i.property_id));
    const propIds = Array.from(propIdSet).filter((id) => Number.isInteger(id) && id > 0);

    const propertiesById = new Map();
    if (propIds.length > 0) {
      const [props] = await connection.query(
        `SELECT p.id, p.emirate, p.community, p.property_type_id,
                pt.name AS property_type_name, pt.category AS property_category,
                p.commercial_subtype, p.listing_type, p.rental_period,
                p.currency_code, p.price, p.is_studio, p.bedrooms,
                p.built_up_area_sqft, p.plot_area_sqft,
                p.furnishing_status, p.completion_status, p.ownership_type,
                p.maids_room, p.parking_spaces
         FROM properties p
         LEFT JOIN property_types pt ON pt.id = p.property_type_id
         WHERE p.id IN (?)`,
        [propIds]
      );
      for (const p of props) {
        propertiesById.set(Number(p.id), { ...p, features: [], scenic_views: [] });
      }

      const [features] = await connection.query(
        `SELECT property_id, feature_name, feature_value
         FROM property_features
         WHERE property_id IN (?)`,
        [propIds]
      );
      for (const f of features) {
        const target = propertiesById.get(Number(f.property_id));
        if (target) target.features.push(f);
      }

      const [viewMappings] = await connection.query(
        `SELECT pvm.property_id, pvo.slug
         FROM property_view_mappings pvm
         JOIN property_view_options pvo ON pvo.id = pvm.view_option_id
         WHERE pvm.property_id IN (?)`,
        [propIds]
      );
      for (const vm of viewMappings) {
        const target = propertiesById.get(Number(vm.property_id));
        if (target && vm.slug) target.scenic_views.push(vm.slug);
      }
    }

    // 4. Compute inferred interests deterministically
    const { interests, activitySignalCount, latestActivityAt } =
      computeInferredInterestsFromActivities({
        views,
        favorites,
        inquiries,
        searches,
        propertiesById,
        viewOptionSlugById,
        now: refNow,
        halfLifeDays: hl,
        activityClearedAt,
      });

    // 5. Replace only this user's rows in `user_inferred_interests`
    await connection.query('DELETE FROM user_inferred_interests WHERE user_id = ?', [uid]);

    if (interests.length > 0) {
      const values = interests.map((item) => [
        uid,
        item.dimension,
        item.interest_value,
        item.interest_score,
        item.normalized_score,
        item.confidence_score,
        item.positive_signal_count,
        item.distinct_source_count,
        item.metadata_json ? JSON.stringify(item.metadata_json) : null,
        item.last_observed_at || null,
        refNow,
      ]);

      await connection.query(
        `INSERT INTO user_inferred_interests (
          user_id,
          dimension,
          interest_value,
          interest_score,
          normalized_score,
          confidence_score,
          positive_signal_count,
          distinct_source_count,
          metadata_json,
          last_observed_at,
          calculated_at
        ) VALUES ?`,
        [values]
      );
    }

    // 6. Update profile state (never retain a pre-cutoff last_activity_at when no post-cutoff signals exist)
    const lastActivityUpdateExpr =
      activityClearedAt && !latestActivityAt
        ? 'NULL'
        : 'COALESCE(VALUES(last_activity_at), last_activity_at)';
    await connection.query(
      `INSERT INTO user_interest_profiles (
         user_id, is_stale, last_activity_at, last_calculated_at, activity_signal_count, decay_half_life_days
       ) VALUES (?, 0, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         is_stale = 0,
         last_activity_at = ${lastActivityUpdateExpr},
         last_calculated_at = VALUES(last_calculated_at),
         activity_signal_count = VALUES(activity_signal_count),
         decay_half_life_days = VALUES(decay_half_life_days)`,
      [uid, latestActivityAt, refNow, activitySignalCount, hl]
    );

    await connection.commit();
    inTransaction = false;

    invalidateUserRecommendationCache(uid);

    const formatted = interests.map((item) =>
      formatInterestRow({
        ...item,
        calculated_at: refNow,
      })
    );

    return {
      profile: {
        user_id: uid,
        is_stale: false,
        needs_decay_refresh: false,
        last_activity_at: latestActivityAt,
        last_calculated_at: refNow,
        activity_signal_count: activitySignalCount,
        decay_half_life_days: hl,
        total_interests: formatted.length,
      },
      interests: formatted,
      grouped: groupInterestsByDimension(formatted),
    };
  } catch (err) {
    if (inTransaction) {
      try {
        await connection.rollback();
      } catch (rbErr) {
        console.warn('[behaviourAnalysis] Rollback error:', rbErr.message);
      }
    }
    throw err;
  } finally {
    if (lockAcquired) {
      try {
        await connection.query('SELECT RELEASE_LOCK(?)', [lockName]);
      } catch (unlockErr) {
        console.warn('[behaviourAnalysis] RELEASE_LOCK error:', unlockErr.message);
      }
    }
    connection.release();
  }
}

/**
 * Retrieve the authenticated user's inferred interests without recalculating
 * on every read (unless `autoRecalculateIfStale: true` is explicitly passed).
 */
async function getUserInferredInterests(
  userId,
  { autoRecalculateIfStale = false, now = new Date() } = {}
) {
  const uid = Number(userId);
  if (!Number.isInteger(uid) || uid <= 0) {
    throw new Error('Valid userId is required');
  }

  const refNow = now instanceof Date ? now : new Date(now);
  const [profileRows] = await pool.query(
    `SELECT user_id, is_stale, last_activity_at, last_calculated_at, activity_signal_count, decay_half_life_days
     FROM user_interest_profiles
     WHERE user_id = ?`,
    [uid]
  );

  const profileRow = profileRows[0] || null;
  const isStale = profileRow ? Number(profileRow.is_stale) === 1 : true;
  const lastCalculatedAt = profileRow?.last_calculated_at
    ? new Date(profileRow.last_calculated_at)
    : null;
  const hoursSinceCalc = lastCalculatedAt
    ? (refNow.getTime() - lastCalculatedAt.getTime()) / (1000 * 60 * 60)
    : Infinity;
  const needsDecayRefresh =
    profileRow !== null &&
    (lastCalculatedAt === null || hoursSinceCalc >= BEHAVIOUR_ANALYSIS_CONFIG.PERIODIC_REFRESH_HOURS);

  if (autoRecalculateIfStale && (isStale || needsDecayRefresh)) {
    return recalculateUserInterests(uid, { now: refNow });
  }

  const [interestRows] = await pool.query(
    `SELECT dimension, interest_value, interest_score, normalized_score, confidence_score,
            positive_signal_count, distinct_source_count, metadata_json, last_observed_at, calculated_at
     FROM user_inferred_interests
     WHERE user_id = ?
     ORDER BY dimension ASC, interest_score DESC, interest_value ASC`,
    [uid]
  );

  const formatted = interestRows.map(formatInterestRow);

  return {
    profile: {
      user_id: uid,
      is_stale: isStale,
      needs_decay_refresh: needsDecayRefresh,
      last_activity_at: profileRow?.last_activity_at || null,
      last_calculated_at: profileRow?.last_calculated_at || null,
      activity_signal_count: profileRow ? Number(profileRow.activity_signal_count) : 0,
      decay_half_life_days: profileRow
        ? Number(profileRow.decay_half_life_days)
        : BEHAVIOUR_ANALYSIS_CONFIG.DEFAULT_HALF_LIFE_DAYS,
      total_interests: formatted.length,
    },
    interests: formatted,
    grouped: groupInterestsByDimension(formatted),
  };
}

/**
 * Lightweight batch refresh helper for stale profiles or periodic decay refresh.
 * Processes eligible users in bounded batches (yielding to the event loop between
 * batches) and isolates individual user failures so one error never aborts the run.
 */
async function refreshStaleUserProfiles({
  limit,
  batchSize = BEHAVIOUR_ANALYSIS_CONFIG.SCHEDULER_BATCH_SIZE,
  maxProfiles = BEHAVIOUR_ANALYSIS_CONFIG.SCHEDULER_MAX_PROFILES_PER_RUN,
  now = new Date(),
  recalculateFn = recalculateUserInterests,
} = {}) {
  const effectiveMax = limit !== undefined ? limit : maxProfiles;
  const safeMax = Math.max(1, Math.min(1000, Math.floor(Number(effectiveMax) || 200)));
  const safeBatchSize = Math.max(1, Math.min(safeMax, Math.floor(Number(batchSize) || 25)));
  const refNow = now instanceof Date ? now : new Date(now);
  const refreshHours = BEHAVIOUR_ANALYSIS_CONFIG.PERIODIC_REFRESH_HOURS;

  const results = [];
  const attemptedUserIds = new Set();

  while (results.length < safeMax) {
    const remaining = safeMax - results.length;
    const fetchLimit = Math.min(safeBatchSize, remaining);

    let rows;
    if (attemptedUserIds.size > 0) {
      const attemptedArr = Array.from(attemptedUserIds);
      [rows] = await pool.query(
        `SELECT user_id
         FROM user_interest_profiles
         WHERE (
           is_stale = 1
           OR last_calculated_at IS NULL
           OR last_calculated_at < DATE_SUB(?, INTERVAL ? HOUR)
         )
           AND user_id NOT IN (?)
         ORDER BY last_calculated_at IS NULL DESC, last_calculated_at ASC
         LIMIT ?`,
        [refNow, refreshHours, attemptedArr, fetchLimit]
      );
    } else {
      [rows] = await pool.query(
        `SELECT user_id
         FROM user_interest_profiles
         WHERE is_stale = 1
            OR last_calculated_at IS NULL
            OR last_calculated_at < DATE_SUB(?, INTERVAL ? HOUR)
         ORDER BY last_calculated_at IS NULL DESC, last_calculated_at ASC
         LIMIT ?`,
        [refNow, refreshHours, fetchLimit]
      );
    }

    if (!rows || rows.length === 0) break;

    for (const row of rows) {
      attemptedUserIds.add(row.user_id);
      try {
        const updated = await recalculateFn(row.user_id, { now: refNow });
        results.push({
          user_id: row.user_id,
          success: true,
          total_interests: updated?.profile?.total_interests ?? 0,
        });
      } catch (err) {
        console.error(
          `[behaviourAnalysis] Periodic refresh failed for user ${row.user_id}:`,
          err.message
        );
        results.push({
          user_id: row.user_id,
          success: false,
          error: err.message,
        });
      }
    }

    if (rows.length < fetchLimit) break;

    // Yield to the event loop between batches so API traffic is never starved
    await new Promise((resolve) => setImmediate(resolve));
  }

  return results;
}

module.exports = {
  markUserInterestProfileStale,
  computeInferredInterestsFromActivities,
  recalculateUserInterests,
  getUserInferredInterests,
  refreshStaleUserProfiles,
};
