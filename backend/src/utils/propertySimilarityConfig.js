/**
 * Central configuration and pure deterministic pairwise scorer for Phase 5:
 * Property Similarity Calculation (hybrid precomputation).
 *
 * All attribute weights, tolerances, coverage damping parameters, and
 * refresh-triggering fields live here so tuning does not require editing
 * service or controller logic.
 */

const { EMIRATE_ALIAS_MAP, VALID_EMIRATES } = require('./uaePropertyUtils');

const VALID_EMIRATE_SET = new Set(VALID_EMIRATES);
const FALSY_FEATURE_VALUES = new Set(['false', '0', 'no', 'n', 'off', 'disabled', 'none', 'null', '']);

const PROPERTY_SIMILARITY_CONFIG = {
  ALGORITHM_VERSION: 'v1',
  TOP_K_SIMILAR: 20,
  BACKFILL_BATCH_SIZE: 25,
  // Number of affected peers refreshed inline before queuing remaining peers for batched continuation
  MAX_INLINE_AFFECTED_PEERS: 50,
  PEER_CONTINUATION_BATCH_SIZE: 25,
  LOCK_TIMEOUT_SECONDS: 5,
  BACKFILL_LOCK_NAME: 'estatehub_ps_backfill',
  PRICE_MAX_REL_DIFF: 0.65,
  AREA_MAX_REL_DIFF: 0.65,
  // Penalty multiplier applied when two UAE properties are in different emirates
  // so cross-emirate listings cannot outrank realistic same-emirate matches
  CROSS_EMIRATE_PENALTY_FACTOR: 0.65,
  // Coverage damping prevents sparse records with only 1–2 matching attributes
  // from artificially scoring 100/100 against richly populated properties.
  COVERAGE_BASE: 0.4,
  COVERAGE_SLOPE: 0.6,
  // Per-property-type attribute weights (comparable & applicable subsets are normalized)
  TYPE_WEIGHTS: {
    apartment: {
      location: 24,
      price: 20,
      bedrooms: 16,
      bua_sqft: 12,
      furnishing: 6,
      completion_status: 5,
      ownership_type: 3,
      rental_period: 4,
      bathrooms: 3,
      parking: 2,
      amenities: 5,
      scenic_views: 4,
      type_specs: 3,
    },
    villa: {
      location: 22,
      price: 20,
      bedrooms: 15,
      bua_sqft: 11,
      plot_area_sqft: 10,
      furnishing: 5,
      completion_status: 5,
      ownership_type: 4,
      rental_period: 4,
      bathrooms: 3,
      parking: 2,
      amenities: 5,
      scenic_views: 3,
      type_specs: 4,
    },
    plot: {
      location: 28,
      price: 26,
      plot_area_sqft: 26,
      ownership_type: 6,
      completion_status: 3,
      rental_period: 4,
      amenities: 5,
      scenic_views: 2,
      type_specs: 4,
    },
    commercial: {
      location: 24,
      price: 22,
      bua_sqft: 18,
      furnishing: 8,
      completion_status: 5,
      ownership_type: 5,
      rental_period: 5,
      bathrooms: 4,
      parking: 5,
      amenities: 6,
      scenic_views: 2,
      type_specs: 4,
    },
  },
  DEFAULT_WEIGHTS: {
    location: 24,
    price: 22,
    bedrooms: 12,
    bua_sqft: 14,
    plot_area_sqft: 8,
    furnishing: 5,
    completion_status: 5,
    ownership_type: 4,
    rental_period: 4,
    bathrooms: 3,
    parking: 3,
    amenities: 5,
    scenic_views: 3,
    type_specs: 3,
  },
  // Changes to any of these columns trigger a similarity refresh after commit
  RELEVANT_UPDATE_FIELDS: new Set([
    'price',
    'listing_type',
    'rental_period',
    'property_type_id',
    'commercial_subtype',
    'currency_code',
    'emirate',
    'community',
    'city',
    'is_studio',
    'bedrooms',
    'bathrooms',
    'balconies',
    'built_up_area_sqft',
    'plot_area_sqft',
    'furnishing_status',
    'completion_status',
    'ownership_type',
    'maids_room',
    'parking_spaces',
    'floor_number',
    'total_floors',
    'year_built',
    'facing',
    'status',
  ]),
};

function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function round4(value) {
  return Math.round((Number(value) + Number.EPSILON) * 10000) / 10000;
}

function normStr(val) {
  if (val === null || val === undefined) return null;
  const s = String(val).trim().toLowerCase();
  return s.length > 0 ? s : null;
}

function normPositiveNumber(val) {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) && num > 0 ? num : null;
}

function normNonNegativeInt(val) {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) && num >= 0 ? Math.floor(num) : null;
}

function normEmirate(val) {
  const s = normStr(val);
  if (!s) return null;
  if (VALID_EMIRATE_SET.has(s)) return s;
  return EMIRATE_ALIAS_MAP[s] || null;
}

function isFeatureEnabled(value) {
  if (value === null || value === undefined) return false;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  return !FALSY_FEATURE_VALUES.has(String(value).trim().toLowerCase());
}

function getEnabledFeatureSet(prop) {
  const set = new Set();
  if (!Array.isArray(prop?.features)) return set;
  for (const f of prop.features) {
    if (!f) continue;
    const rawName = f.feature_name ?? f.name;
    const rawVal = f.feature_value ?? f.value;
    if (!rawName || !isFeatureEnabled(rawVal)) continue;
    const key = normStr(rawName);
    if (key) set.add(key);
  }
  return set;
}

function getFeatureValueMap(prop) {
  const map = new Map();
  if (!Array.isArray(prop?.features)) return map;
  for (const f of prop.features) {
    if (!f) continue;
    const key = normStr(f.feature_name ?? f.name);
    const val = normStr(f.feature_value ?? f.value);
    if (key && val !== null) map.set(key, val);
  }
  return map;
}

function getScenicViewSet(prop) {
  const set = new Set();
  if (!Array.isArray(prop?.scenic_views)) return set;
  for (const raw of prop.scenic_views) {
    const slug = normStr(typeof raw === 'object' && raw !== null ? raw.slug : raw);
    if (slug) set.add(slug);
  }
  return set;
}

function relativeDiffSimilarity(a, b, maxRelDiff) {
  const na = normPositiveNumber(a);
  const nb = normPositiveNumber(b);
  if (na === null || nb === null) return null;
  const maxVal = Math.max(na, nb);
  if (maxVal <= 0) return null;
  const relDiff = Math.abs(na - nb) / maxVal;
  return clamp(1 - relDiff / maxRelDiff, 0, 1);
}

function jaccardSimilarity(setA, setB) {
  if (setA.size === 0 && setB.size === 0) return null;
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union > 0 ? intersection / union : null;
}

function getCanonicalType(prop) {
  const name = normStr(prop?.property_type_name);
  if (name === 'apartment' || name === 'villa' || name === 'plot' || name === 'commercial') {
    return name;
  }
  const cat = normStr(prop?.property_category);
  if (cat === 'land') return 'plot';
  if (cat === 'commercial') return 'commercial';
  return name || 'default';
}

function compareLocation(a, b) {
  const emA = normEmirate(a.emirate);
  const emB = normEmirate(b.emirate);
  if (emA && emB) {
    if (emA !== emB) return 0.0;
    const comA = normStr(a.community);
    const comB = normStr(b.community);
    if (comA && comB) {
      return comA === comB ? 1.0 : 0.55;
    }
    return 0.65;
  }
  // Legacy INR fallback: compare cities only when neither record has a UAE emirate
  if (!emA && !emB) {
    const cityA = normStr(a.city);
    const cityB = normStr(b.city);
    if (cityA && cityB) {
      return cityA === cityB ? 0.85 : 0.15;
    }
  }
  return null;
}

function compareBedrooms(a, b) {
  const aStudio = Number(a.is_studio) === 1;
  const bStudio = Number(b.is_studio) === 1;
  const aBr = aStudio ? 0 : normPositiveNumber(a.bedrooms);
  const bBr = bStudio ? 0 : normPositiveNumber(b.bedrooms);

  const aKnown = aStudio || aBr !== null;
  const bKnown = bStudio || bBr !== null;
  if (!aKnown || !bKnown) return null;

  if (aStudio && bStudio) return 1.0;
  if ((aStudio && bBr === 1) || (bStudio && aBr === 1)) return 0.35;
  if (aStudio || bStudio) return 0.0;

  const diff = Math.abs(Math.floor(aBr) - Math.floor(bBr));
  if (diff === 0) return 1.0;
  if (diff === 1) return 0.5;
  if (diff === 2) return 0.15;
  return 0.0;
}

function compareFurnishing(a, b) {
  const fa = normStr(a.furnishing_status);
  const fb = normStr(b.furnishing_status);
  if (!fa || !fb) return null;
  if (fa === fb) return 1.0;

  const pair = [fa, fb].sort().join('|');
  const adjacent = new Set([
    'furnished|semi_furnished',
    'semi_furnished|unfurnished',
    'bare_shell|warm_shell',
    'unfurnished|warm_shell',
  ]);
  return adjacent.has(pair) ? 0.5 : 0.0;
}

function compareDiscreteExact(aVal, bVal, mismatchScore = 0.2) {
  const a = normStr(aVal);
  const b = normStr(bVal);
  if (!a || !b) return null;
  return a === b ? 1.0 : mismatchScore;
}

function compareBathrooms(a, b) {
  const ba = normPositiveNumber(a.bathrooms);
  const bb = normPositiveNumber(b.bathrooms);
  if (ba === null || bb === null) return null;
  const diff = Math.abs(Math.floor(ba) - Math.floor(bb));
  if (diff === 0) return 1.0;
  if (diff === 1) return 0.5;
  if (diff === 2) return 0.15;
  return 0.0;
}

function compareParking(a, b) {
  const pa = normNonNegativeInt(a.parking_spaces);
  const pb = normNonNegativeInt(b.parking_spaces);
  if (pa === null || pb === null) return null;
  const diff = Math.abs(pa - pb);
  if (diff === 0) return 1.0;
  if (diff === 1) return 0.6;
  return 0.2;
}

function floorBand(floorNum) {
  if (floorNum === null) return null;
  if (floorNum <= 0) return 0; // ground
  if (floorNum <= 5) return 1; // low
  if (floorNum <= 15) return 2; // mid
  return 3; // high
}

function compareFloorBand(a, b) {
  const fa = normNonNegativeInt(a.floor_number);
  const fb = normNonNegativeInt(b.floor_number);
  if (fa === null || fb === null) return null;
  const diff = Math.abs(floorBand(fa) - floorBand(fb));
  if (diff === 0) return 1.0;
  if (diff === 1) return 0.5;
  return 0.1;
}

function compareYearBuilt(a, b) {
  const ya = normPositiveNumber(a.year_built);
  const yb = normPositiveNumber(b.year_built);
  if (ya === null || yb === null) return null;
  const diff = Math.abs(Math.floor(ya) - Math.floor(yb));
  if (diff <= 5) return 1.0;
  if (diff <= 10) return 0.6;
  if (diff <= 20) return 0.3;
  return 0.0;
}

function compareBool(aVal, bVal) {
  if (aVal === null || aVal === undefined || bVal === null || bVal === undefined) return null;
  return Number(aVal) === Number(bVal) ? 1.0 : 0.2;
}

function compareSmallCount(aVal, bVal) {
  const na = normNonNegativeInt(aVal);
  const nb = normNonNegativeInt(bVal);
  if (na === null || nb === null) return null;
  const diff = Math.abs(na - nb);
  if (diff === 0) return 1.0;
  if (diff === 1) return 0.5;
  return 0.1;
}

function compareTypeSpecs(a, b, canonicalType) {
  const subScores = [];
  const pushIfComparable = (val) => {
    if (val !== null) subScores.push(val);
  };

  if (canonicalType === 'apartment') {
    pushIfComparable(compareBool(a.maids_room, b.maids_room));
    pushIfComparable(compareSmallCount(a.balconies, b.balconies));
    pushIfComparable(compareFloorBand(a, b));
  } else if (canonicalType === 'villa') {
    pushIfComparable(compareBool(a.maids_room, b.maids_room));
    pushIfComparable(compareSmallCount(a.balconies, b.balconies));
    pushIfComparable(compareSmallCount(a.total_floors, b.total_floors));
  } else if (canonicalType === 'plot') {
    pushIfComparable(compareDiscreteExact(a.facing, b.facing, 0.2));
    const faMap = getFeatureValueMap(a);
    const fbMap = getFeatureValueMap(b);
    pushIfComparable(compareDiscreteExact(faMap.get('zoning_type'), fbMap.get('zoning_type'), 0.1));
    pushIfComparable(
      relativeDiffSimilarity(faMap.get('road_width'), fbMap.get('road_width'), 0.65)
    );
  } else if (canonicalType === 'commercial') {
    pushIfComparable(compareFloorBand(a, b));
    pushIfComparable(compareYearBuilt(a, b));
  }

  if (subScores.length === 0) return null;
  return subScores.reduce((sum, v) => sum + v, 0) / subScores.length;
}

/**
 * Pure deterministic rule-based similarity score (0–100) between two properties.
 * Returns `{ eligible: false, reason, score: 0, details: null }` when hard
 * eligibility rules fail.
 */
function computePairSimilarity(source, candidate) {
  if (!source || !candidate) {
    return { eligible: false, reason: 'missing_property', score: 0, details: null };
  }
  if (Number(source.id) === Number(candidate.id)) {
    return { eligible: false, reason: 'self_property', score: 0, details: null };
  }
  if (normStr(source.status) !== 'active' || normStr(candidate.status) !== 'active') {
    return { eligible: false, reason: 'inactive_property', score: 0, details: null };
  }
  if (Number(source.property_type_id) !== Number(candidate.property_type_id)) {
    return { eligible: false, reason: 'different_property_type', score: 0, details: null };
  }

  const listingA = normStr(source.listing_type);
  const listingB = normStr(candidate.listing_type);
  if (!listingA || !listingB || listingA !== listingB) {
    return { eligible: false, reason: 'different_listing_type', score: 0, details: null };
  }

  const currA = normStr(source.currency_code);
  const currB = normStr(candidate.currency_code);
  if (!currA || !currB || currA !== currB) {
    return { eligible: false, reason: 'currency_mismatch', score: 0, details: null };
  }

  const canonicalType = getCanonicalType(source);
  if (canonicalType === 'commercial') {
    const subA = normStr(source.commercial_subtype);
    const subB = normStr(candidate.commercial_subtype);
    if (!subA || !subB || subA !== subB) {
      return { eligible: false, reason: 'different_commercial_subtype', score: 0, details: null };
    }
  }

  const weights =
    PROPERTY_SIMILARITY_CONFIG.TYPE_WEIGHTS[canonicalType] ||
    PROPERTY_SIMILARITY_CONFIG.DEFAULT_WEIGHTS;

  const isRent = listingA === 'rent';
  const rentPeriodA = normStr(source.rental_period);
  const rentPeriodB = normStr(candidate.rental_period);
  const rentPeriodsConflict = isRent && rentPeriodA && rentPeriodB && rentPeriodA !== rentPeriodB;

  const componentEvaluators = {
    location: () => compareLocation(source, candidate),
    price: () =>
      rentPeriodsConflict
        ? null
        : relativeDiffSimilarity(
            source.price,
            candidate.price,
            PROPERTY_SIMILARITY_CONFIG.PRICE_MAX_REL_DIFF
          ),
    bedrooms: () => compareBedrooms(source, candidate),
    // Strictly compare BUA vs BUA (never legacy area_sqft, never plot_area_sqft)
    bua_sqft: () =>
      relativeDiffSimilarity(
        source.built_up_area_sqft,
        candidate.built_up_area_sqft,
        PROPERTY_SIMILARITY_CONFIG.AREA_MAX_REL_DIFF
      ),
    // Strictly compare Plot Area vs Plot Area
    plot_area_sqft: () =>
      relativeDiffSimilarity(
        source.plot_area_sqft,
        candidate.plot_area_sqft,
        PROPERTY_SIMILARITY_CONFIG.AREA_MAX_REL_DIFF
      ),
    furnishing: () => compareFurnishing(source, candidate),
    completion_status: () =>
      compareDiscreteExact(source.completion_status, candidate.completion_status, 0.2),
    ownership_type: () =>
      compareDiscreteExact(source.ownership_type, candidate.ownership_type, 0.2),
    rental_period: () => compareDiscreteExact(rentPeriodA, rentPeriodB, 0.0),
    bathrooms: () => compareBathrooms(source, candidate),
    parking: () => compareParking(source, candidate),
    amenities: () => {
      const hasRowsA = Array.isArray(source.features) && source.features.length > 0;
      const hasRowsB = Array.isArray(candidate.features) && candidate.features.length > 0;
      if (!hasRowsA || !hasRowsB) return null;
      const setA = getEnabledFeatureSet(source);
      const setB = getEnabledFeatureSet(candidate);
      if (setA.size === 0 && setB.size === 0) return null;
      if (setA.size === 0 || setB.size === 0) return 0;
      return jaccardSimilarity(setA, setB);
    },
    scenic_views: () => {
      const hasRowsA = Array.isArray(source.scenic_views) && source.scenic_views.length > 0;
      const hasRowsB = Array.isArray(candidate.scenic_views) && candidate.scenic_views.length > 0;
      if (!hasRowsA || !hasRowsB) return null;
      return jaccardSimilarity(getScenicViewSet(source), getScenicViewSet(candidate));
    },
    type_specs: () => compareTypeSpecs(source, candidate, canonicalType),
  };

  let applicableWeight = 0;
  let comparableWeight = 0;
  let weightedSum = 0;
  const matchedComponents = {};
  const skippedComponents = [];

  for (const [component, weight] of Object.entries(weights)) {
    if (!weight || weight <= 0) continue;
    // Skip non-applicable listing-specific dimensions
    if (component === 'ownership_type' && isRent) continue;
    if (component === 'rental_period' && !isRent) continue;

    applicableWeight += weight;
    const evaluator = componentEvaluators[component];
    const sim = evaluator ? evaluator() : null;

    if (sim === null || !Number.isFinite(sim)) {
      skippedComponents.push(component);
      continue;
    }

    comparableWeight += weight;
    weightedSum += weight * sim;
    matchedComponents[component] = round4(sim);
  }

  if (comparableWeight <= 0 || applicableWeight <= 0) {
    return {
      eligible: true,
      score: 0,
      details: {
        property_type: canonicalType,
        currency_code: currA.toUpperCase(),
        raw_normalized_score: 0,
        coverage_ratio: 0,
        coverage_factor: PROPERTY_SIMILARITY_CONFIG.COVERAGE_BASE,
        comparable_weight: 0,
        applicable_weight: applicableWeight,
        matched_components: {},
        skipped_components: skippedComponents,
      },
    };
  }

  const rawNormalized = (weightedSum / comparableWeight) * 100;
  const coverageRatio = clamp(comparableWeight / applicableWeight, 0, 1);
  const coverageFactor =
    PROPERTY_SIMILARITY_CONFIG.COVERAGE_BASE +
    PROPERTY_SIMILARITY_CONFIG.COVERAGE_SLOPE * coverageRatio;

  const emA = normEmirate(source.emirate);
  const emB = normEmirate(candidate.emirate);
  const isCrossEmirate = Boolean(emA && emB && emA !== emB);
  const crossEmirateFactor = isCrossEmirate
    ? PROPERTY_SIMILARITY_CONFIG.CROSS_EMIRATE_PENALTY_FACTOR
    : 1.0;

  const finalScore = round2(clamp(rawNormalized * coverageFactor * crossEmirateFactor, 0, 100));

  return {
    eligible: true,
    score: finalScore,
    details: {
      property_type: canonicalType,
      currency_code: currA.toUpperCase(),
      raw_normalized_score: round2(rawNormalized),
      coverage_ratio: round4(coverageRatio),
      coverage_factor: round4(coverageFactor),
      cross_emirate_penalty_applied: isCrossEmirate,
      cross_emirate_factor: crossEmirateFactor,
      comparable_weight: comparableWeight,
      applicable_weight: applicableWeight,
      matched_components: matchedComponents,
      skipped_components: skippedComponents,
    },
  };
}

module.exports = {
  PROPERTY_SIMILARITY_CONFIG,
  computePairSimilarity,
  getCanonicalType,
};
