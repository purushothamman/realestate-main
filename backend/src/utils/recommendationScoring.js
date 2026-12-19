/**
 * Phase 6 — 4-Component Hybrid Recommendation Scorer.
 *
 * Components (normalized 0–100 each, renormalized across available components):
 *   A. Explicit Preferred Preferences (40% default) — Must-haves excluded from bonus scoring.
 *   B. Inferred Behavioural Interests (30% default) — reuses Phase 4 stored scores & confidence.
 *   C. Property Similarity (25% default)            — reuses Phase 5 precomputed similarity edges.
 *   D. General Discovery (5% default)               — baseline for cold-start & sparse profiles.
 */

const { clamp, round2, round4 } = require('./behaviourAnalysisConfig');
const { RECOMMENDATION_ENGINE_CONFIG } = require('./recommendationEngineConfig');
const {
  normStr,
  normEmirate,
  normPositiveNumber,
  normNonNegativeNumber,
  getCanonicalPropertyType,
  getEnabledFeatureSet,
  getScenicViewSlugSet,
  matchesLocationEntry,
  matchesPropertyTypeEntry,
  matchesBedroomEntry,
} = require('./recommendationEligibility');

function scoreRangeFit(value, minVal, maxVal, outsideTolerance) {
  const num = normPositiveNumber(value);
  if (num === null) return null;

  const hasMin = minVal !== null && minVal !== undefined && Number.isFinite(Number(minVal));
  const hasMax = maxVal !== null && maxVal !== undefined && Number.isFinite(Number(maxVal));
  if (!hasMin && !hasMax) return null;

  const min = hasMin ? Number(minVal) : 0;
  const max = hasMax ? Number(maxVal) : Infinity;

  if (num >= min && num <= max) return 1.0;

  if (num < min && min > 0) {
    const rel = (min - num) / min;
    return clamp(1 - rel / outsideTolerance, 0, 1);
  }
  if (num > max && Number.isFinite(max) && max > 0) {
    const rel = (num - max) / max;
    return clamp(1 - rel / outsideTolerance, 0, 1);
  }
  return 0;
}

/**
 * A. Explicit Preferred Preferences (ONLY `priority === 'preferred'` entries).
 * Must-haves are already enforced as hard constraints and NEVER receive bonus points here.
 */
function scoreExplicitPreferred(property, preferences) {
  if (!preferences) {
    return { available: false, score: 0, top_signal: null, matched_signals: [] };
  }

  const W = RECOMMENDATION_ENGINE_CONFIG.EXPLICIT_PREFERRED_WEIGHTS;
  const budgetTol = RECOMMENDATION_ENGINE_CONFIG.BUDGET_OUTSIDE_TOLERANCE;
  const areaTol = RECOMMENDATION_ENGINE_CONFIG.AREA_OUTSIDE_TOLERANCE;

  const canonicalType = getCanonicalPropertyType(property);
  const isPlot = canonicalType === 'plot';
  const isResidential = canonicalType === 'apartment' || canonicalType === 'villa';
  const propListing = normStr(property.listing_type);

  let totalWeight = 0;
  let weightedScore = 0;
  const matchedSignals = [];
  let bestSignal = null;

  const addDimension = (signalKey, weight, score) => {
    if (score === null || weight <= 0) return;
    totalWeight += weight;
    const contrib = weight * clamp(score, 0, 1);
    weightedScore += contrib;
    if (score > 0.25) {
      matchedSignals.push({ key: signalKey, score: round4(score), weight });
      if (!bestSignal || contrib > bestSignal.contribution) {
        bestSignal = { key: signalKey, score: round4(score), contribution: round4(contrib) };
      }
    }
  };

  // Preferred locations (OR semantics; exact community > emirate-wide)
  const prefLocations = (preferences.locations || []).filter((l) => l.priority === 'preferred');
  if (prefLocations.length > 0) {
    const exactCommunity = prefLocations.some(
      (l) => normStr(l.community) && matchesLocationEntry(property, l)
    );
    const sameEmirate = prefLocations.some((l) => {
      const pEm = normEmirate(property.emirate);
      const lEm = normEmirate(l.emirate);
      return Boolean(pEm && lEm && pEm === lEm);
    });
    const locScore = exactCommunity ? 1.0 : sameEmirate ? 0.65 : 0.0;
    addDimension('location', W.location, locScore);
  }

  // Preferred property types (OR semantics)
  const prefTypes = (preferences.propertyTypes || []).filter((pt) => pt.priority === 'preferred');
  if (prefTypes.length > 0) {
    const exactType = prefTypes.some((pt) => matchesPropertyTypeEntry(property, pt));
    addDimension('property_type', W.property_type, exactType ? 1.0 : 0.0);
  }

  // Preferred listing type (+ rental_period when rent)
  if (preferences.listing_type && preferences.listing_type_priority === 'preferred') {
    const reqListing = normStr(preferences.listing_type);
    if (propListing && propListing === reqListing) {
      if (reqListing === 'rent' && preferences.rental_period) {
        const matchPeriod =
          normStr(property.rental_period) === normStr(preferences.rental_period);
        addDimension('listing_type', W.listing_type, matchPeriod ? 1.0 : 0.55);
      } else {
        addDimension('listing_type', W.listing_type, 1.0);
      }
    } else if (propListing) {
      addDimension('listing_type', W.listing_type, 0.0);
    }
  }

  // Preferred budget
  const hasMinBudget =
    preferences.min_budget_aed !== null && preferences.min_budget_aed !== undefined;
  const hasMaxBudget =
    preferences.max_budget_aed !== null && preferences.max_budget_aed !== undefined;
  if (preferences.budget_priority === 'preferred' && (hasMinBudget || hasMaxBudget)) {
    const bScore = scoreRangeFit(
      property.price,
      preferences.min_budget_aed,
      preferences.max_budget_aed,
      budgetTol
    );
    if (bScore !== null) addDimension('budget', W.budget, bScore);
  }

  // Preferred bedrooms / Studio (OR semantics; residential only)
  const prefBedrooms = (preferences.bedrooms || []).filter((b) => b.priority === 'preferred');
  if (prefBedrooms.length > 0 && isResidential) {
    const exactBr = prefBedrooms.some((b) => matchesBedroomEntry(property, b));
    if (exactBr) {
      addDimension('bedrooms', W.bedrooms, 1.0);
    } else if (Number(property.is_studio) === 1 || normPositiveNumber(property.bedrooms) !== null) {
      const propBr = Number(property.is_studio) === 1 ? 0 : Math.floor(Number(property.bedrooms));
      const minDiff = Math.min(
        ...prefBedrooms.map((b) => {
          const reqBr = Number(b.is_studio) === 1 ? 0 : Math.floor(Number(b.bedrooms));
          return Math.abs(propBr - reqBr);
        })
      );
      addDimension('bedrooms', W.bedrooms, minDiff === 1 ? 0.45 : 0.0);
    }
  }

  // Preferred minimum bathrooms (non-plot)
  if (
    !isPlot &&
    preferences.bathrooms_priority === 'preferred' &&
    preferences.min_bathrooms !== null &&
    preferences.min_bathrooms !== undefined
  ) {
    const bath = normNonNegativeNumber(property.bathrooms);
    if (bath !== null) {
      const req = Number(preferences.min_bathrooms);
      addDimension('bathrooms', W.bathrooms, bath >= req ? 1.0 : Math.max(0, 1 - (req - bath) * 0.45));
    }
  }

  // Preferred Area (BUA strictly for non-Plot; Plot Area strictly for Plot/Villa)
  if (preferences.area_priority === 'preferred') {
    const areaScores = [];
    const hasPrefBua =
      (preferences.min_bua_sqft !== null && preferences.min_bua_sqft !== undefined) ||
      (preferences.max_bua_sqft !== null && preferences.max_bua_sqft !== undefined);
    if (!isPlot && hasPrefBua) {
      const s = scoreRangeFit(
        property.built_up_area_sqft,
        preferences.min_bua_sqft,
        preferences.max_bua_sqft,
        areaTol
      );
      if (s !== null) areaScores.push(s);
    }

    const hasPrefPlot =
      (preferences.min_plot_area_sqft !== null && preferences.min_plot_area_sqft !== undefined) ||
      (preferences.max_plot_area_sqft !== null && preferences.max_plot_area_sqft !== undefined);
    if ((isPlot || canonicalType === 'villa') && hasPrefPlot) {
      const s = scoreRangeFit(
        property.plot_area_sqft,
        preferences.min_plot_area_sqft,
        preferences.max_plot_area_sqft,
        areaTol
      );
      if (s !== null) areaScores.push(s);
    }

    if (areaScores.length > 0) {
      addDimension('area', W.area, areaScores.reduce((a, b) => a + b, 0) / areaScores.length);
    }
  }

  // Preferred furnishing (non-plot)
  if (!isPlot && preferences.furnishing_priority === 'preferred' && preferences.furnishing_status) {
    const pFurn = normStr(property.furnishing_status);
    if (pFurn) {
      addDimension(
        'furnishing',
        W.furnishing,
        pFurn === normStr(preferences.furnishing_status) ? 1.0 : 0.0
      );
    }
  }

  // Preferred maid's room (residential)
  if (
    isResidential &&
    preferences.maids_room_priority === 'preferred' &&
    preferences.maids_room !== null &&
    preferences.maids_room !== undefined
  ) {
    if (property.maids_room !== null && property.maids_room !== undefined) {
      addDimension(
        'maids_room',
        W.maids_room,
        Number(property.maids_room) === Number(preferences.maids_room) ? 1.0 : 0.0
      );
    }
  }

  // Preferred parking (non-plot)
  if (
    !isPlot &&
    preferences.parking_priority === 'preferred' &&
    preferences.min_parking_spaces !== null &&
    preferences.min_parking_spaces !== undefined
  ) {
    const park = normNonNegativeNumber(property.parking_spaces);
    if (park !== null) {
      addDimension(
        'parking',
        W.parking,
        park >= Number(preferences.min_parking_spaces) ? 1.0 : 0.3
      );
    }
  }

  // Preferred completion status
  if (preferences.completion_priority === 'preferred' && preferences.completion_status) {
    const pComp = normStr(property.completion_status);
    if (pComp) {
      addDimension(
        'completion_status',
        W.completion_status,
        pComp === normStr(preferences.completion_status) ? 1.0 : 0.0
      );
    }
  }

  // Preferred ownership type (sale only)
  if (
    propListing === 'sale' &&
    preferences.ownership_priority === 'preferred' &&
    preferences.ownership_type
  ) {
    const pOwn = normStr(property.ownership_type);
    if (pOwn) {
      addDimension(
        'ownership_type',
        W.ownership_type,
        pOwn === normStr(preferences.ownership_type) ? 1.0 : 0.0
      );
    }
  }

  // Preferred features (fraction of requested features enabled)
  const prefFeatures = (preferences.features || []).filter((f) => f.priority === 'preferred');
  if (prefFeatures.length > 0 && Array.isArray(property.features) && property.features.length > 0) {
    const enabled = getEnabledFeatureSet(property);
    let hits = 0;
    for (const pf of prefFeatures) {
      if (enabled.has(normStr(pf.feature_name))) hits += 1;
    }
    addDimension('features', W.features, hits / prefFeatures.length);
  }

  // Preferred scenic views (OR semantics — any match gives 1.0)
  const prefViews = (preferences.views || []).filter((v) => v.priority === 'preferred');
  if (prefViews.length > 0 && Array.isArray(property.scenic_views) && property.scenic_views.length > 0) {
    const slugs = getScenicViewSlugSet(property);
    const anyHit = prefViews.some((pv) => slugs.has(normStr(pv.slug)));
    addDimension('scenic_views', W.scenic_views, anyHit ? 1.0 : 0.0);
  }

  if (totalWeight <= 0) {
    return { available: false, score: 0, top_signal: null, matched_signals: [] };
  }

  return {
    available: true,
    score: round2(clamp((weightedScore / totalWeight) * 100, 0, 100)),
    top_signal: bestSignal?.key || null,
    matched_signals: matchedSignals,
  };
}

function getPropertyNumericForInferredDim(property, dimension) {
  if (dimension === 'budget_aed') {
    return normStr(property.currency_code) === 'aed' ? normPositiveNumber(property.price) : null;
  }
  if (dimension === 'budget_inr') {
    return normStr(property.currency_code) === 'inr' ? normPositiveNumber(property.price) : null;
  }
  if (dimension === 'bua_sqft') {
    return getCanonicalPropertyType(property) === 'plot'
      ? null
      : normPositiveNumber(property.built_up_area_sqft);
  }
  if (dimension === 'plot_area_sqft') {
    return normPositiveNumber(property.plot_area_sqft);
  }
  return null;
}

function getPropertyCategoricalValuesForInferredDim(property, dimension) {
  switch (dimension) {
    case 'emirate': {
      const v = normEmirate(property.emirate);
      return v ? [v] : [];
    }
    case 'community': {
      const v = normStr(property.community);
      return v ? [v] : [];
    }
    case 'property_type': {
      const v = normStr(property.property_type_name);
      return v ? [v] : [];
    }
    case 'commercial_subtype': {
      const v = normStr(property.commercial_subtype);
      return v ? [v] : [];
    }
    case 'listing_type': {
      const v = normStr(property.listing_type);
      return v ? [v] : [];
    }
    case 'rental_period': {
      if (normStr(property.listing_type) !== 'rent') return [];
      const v = normStr(property.rental_period);
      return v ? [v] : [];
    }
    case 'bedrooms': {
      const t = getCanonicalPropertyType(property);
      if (t === 'plot' || t === 'commercial') return [];
      if (Number(property.is_studio) === 1) return ['studio'];
      const br = normPositiveNumber(property.bedrooms);
      return br !== null ? [String(Math.floor(br))] : [];
    }
    case 'furnishing': {
      const v = normStr(property.furnishing_status);
      return v ? [v] : [];
    }
    case 'completion_status': {
      const v = normStr(property.completion_status);
      return v ? [v] : [];
    }
    case 'ownership_type': {
      const v = normStr(property.ownership_type);
      return v ? [v] : [];
    }
    case 'maids_room': {
      return Number(property.maids_room) === 1 ? ['true'] : [];
    }
    case 'parking': {
      const p = normPositiveNumber(property.parking_spaces);
      if (p === null) return [];
      const iv = Math.floor(p);
      return [iv >= 4 ? '4+' : String(iv)];
    }
    case 'feature':
      return Array.from(getEnabledFeatureSet(property));
    case 'scenic_view':
      return Array.from(getScenicViewSlugSet(property));
    default:
      return [];
  }
}

/**
 * Group stored Phase 4 inferred interests by dimension, filtering out the
 * incompatible currency budget dimension strictly.
 */
function buildInferredDimensionIndex(inferredInterests, targetCurrency) {
  const index = new Map();
  const skipBudgetDim =
    String(targetCurrency).toUpperCase() === 'INR' ? 'budget_aed' : 'budget_inr';

  for (const row of inferredInterests || []) {
    if (!row || !row.dimension || row.dimension === skipBudgetDim) continue;
    const dim = String(row.dimension);
    if (!index.has(dim)) index.set(dim, []);
    index.get(dim).push(row);
  }
  return index;
}

/**
 * B. Inferred Behavioural Interests (reuses stored Phase 4 normalized & confidence scores).
 */
function scoreInferredInterests(property, inferredIndex) {
  if (!inferredIndex || inferredIndex.size === 0) {
    return { available: false, score: 0, top_signal: null, matched_signals: [], avg_confidence: 0 };
  }

  const W = RECOMMENDATION_ENGINE_CONFIG.INFERRED_DIMENSION_WEIGHTS;
  const tol = RECOMMENDATION_ENGINE_CONFIG.BUDGET_OUTSIDE_TOLERANCE;

  let weightedDenom = 0;
  let weightedNum = 0;
  let confSum = 0;
  let confWeightSum = 0;
  const matchedSignals = [];
  let bestSignal = null;

  for (const [dimension, items] of inferredIndex.entries()) {
    const dimWeight = W[dimension] || 0;
    if (dimWeight <= 0 || !Array.isArray(items) || items.length === 0) continue;

    const maxDimConfidence = Math.max(...items.map((i) => clamp(Number(i.confidence_score) || 0, 0, 100)));
    // Weak inferred signals cannot dominate strong signals
    const confFactor = clamp(maxDimConfidence / 100, 0.15, 1.0);
    const effectiveDimWeight = dimWeight * confFactor;

    let matchScore = null;
    if (
      dimension === 'budget_aed' ||
      dimension === 'budget_inr' ||
      dimension === 'bua_sqft' ||
      dimension === 'plot_area_sqft'
    ) {
      const propNum = getPropertyNumericForInferredDim(property, dimension);
      if (propNum !== null) {
        const rangeRow = items[0];
        const meta = rangeRow.metadata || {};
        matchScore = scoreRangeFit(propNum, meta.min, meta.max, tol);
      }
    } else {
      const propVals = getPropertyCategoricalValuesForInferredDim(property, dimension);
      if (propVals.length > 0) {
        const propValSet = new Set(propVals);
        let bestRowStrength = 0;
        for (const item of items) {
          const val = normStr(item.value ?? item.interest_value);
          if (val && propValSet.has(val)) {
            const normStrength = clamp((Number(item.normalized_score) || 0) / 100, 0, 1);
            const itemConf = clamp((Number(item.confidence_score) || 0) / 100, 0.15, 1);
            bestRowStrength = Math.max(bestRowStrength, normStrength * (0.4 + 0.6 * itemConf));
          }
        }
        matchScore = bestRowStrength;
      }
    }

    if (matchScore === null) continue;

    weightedDenom += effectiveDimWeight;
    const contrib = effectiveDimWeight * clamp(matchScore, 0, 1);
    weightedNum += contrib;
    confSum += maxDimConfidence * dimWeight;
    confWeightSum += dimWeight;

    if (matchScore > 0.2) {
      matchedSignals.push({
        key: dimension,
        score: round4(matchScore),
        confidence: round2(maxDimConfidence),
      });
      if (!bestSignal || contrib > bestSignal.contribution) {
        bestSignal = { key: dimension, score: round4(matchScore), contribution: round4(contrib) };
      }
    }
  }

  if (weightedDenom <= 0) {
    return { available: false, score: 0, top_signal: null, matched_signals: [], avg_confidence: 0 };
  }

  const avgConfidence = confWeightSum > 0 ? confSum / confWeightSum : 0;
  // Confidence maturity damping: weak single-view profiles score modestly (~35–50% ceiling)
  const maturityFactor = 0.35 + 0.65 * clamp(avgConfidence / 100, 0, 1);
  const finalScore = round2(clamp((weightedNum / weightedDenom) * 100 * maturityFactor, 0, 100));

  return {
    available: true,
    score: finalScore,
    top_signal: bestSignal?.key || null,
    matched_signals: matchedSignals,
    avg_confidence: round2(avgConfidence),
  };
}

/**
 * C. Property Similarity (reuses Phase 5 precomputed similarity edges & Phase 4 anchor weights).
 */
function scorePropertySimilarity(property, similarityLinksByCandidate) {
  const propId = Number(property.id);
  const links = similarityLinksByCandidate ? similarityLinksByCandidate.get(propId) : null;
  if (!Array.isArray(links) || links.length === 0) {
    return {
      available: false,
      score: 0,
      best_anchor_source: null,
      matched_anchors: [],
    };
  }

  const topN = RECOMMENDATION_ENGINE_CONFIG.SIMILARITY_CONFIG.TOP_ANCHOR_LINKS_PER_CANDIDATE;
  const rankedLinks = [...links]
    .sort((a, b) => b.anchorWeight * b.similarityScore - a.anchorWeight * a.similarityScore)
    .slice(0, topN);

  let weightSum = 0;
  let weightedSimSum = 0;
  for (const link of rankedLinks) {
    const w = Math.max(0.1, Number(link.anchorWeight) || 0);
    weightSum += w;
    weightedSimSum += w * clamp(Number(link.similarityScore) || 0, 0, 100);
  }

  const rawAvgSim = weightSum > 0 ? weightedSimSum / weightSum : 0;
  // Stronger interactions (inquiry=10, favorite=7) reach full strength; a lone view (1) is damped
  const strengthFactor = Math.min(1.0, 0.5 + 0.5 * Math.min(1.0, weightSum / 7));
  const finalScore = round2(clamp(rawAvgSim * strengthFactor, 0, 100));

  return {
    available: true,
    score: finalScore,
    best_anchor_source: rankedLinks[0]?.anchorSource || null,
    matched_anchors: rankedLinks.map((l) => ({
      anchor_property_id: l.anchorPropertyId,
      source: l.anchorSource,
      similarity_score: round2(l.similarityScore),
      anchor_weight: round2(l.anchorWeight),
    })),
  };
}

/**
 * D. General Discovery baseline score (always available; cold-start friendly).
 */
function scoreGeneralDiscovery(property, { now = new Date(), maxPopularity = 0 } = {}) {
  const refNow = now instanceof Date ? now : new Date(now);
  const canonicalType = getCanonicalPropertyType(property);
  const isPlot = canonicalType === 'plot';

  // 1. Listing completeness (0–45)
  const checks = [
    Boolean(normStr(property.emirate)),
    Boolean(normStr(property.community)),
    normPositiveNumber(property.price) !== null,
    isPlot
      ? normPositiveNumber(property.plot_area_sqft) !== null
      : normPositiveNumber(property.built_up_area_sqft) !== null,
    Number(property.image_count || 0) > 0,
    Boolean(normStr(property.completion_status)),
    Array.isArray(property.features) && property.features.length > 0,
    Array.isArray(property.scenic_views) && property.scenic_views.length > 0,
  ];
  const completenessScore = (checks.filter(Boolean).length / checks.length) * 45;

  // 2. Verification bonus (0–15)
  const verifiedScore = Number(property.is_verified) === 1 ? 15 : 0;

  // 3. Listing recency over 90 days (0–25)
  let recencyScore = 10;
  if (property.created_at) {
    const ageDays = Math.max(0, (refNow.getTime() - new Date(property.created_at).getTime()) / 86400000);
    recencyScore = 25 * clamp(1 - ageDays / 90, 0, 1);
  }

  // 4. Bounded log-normalized popularity (0–15)
  const pop = Math.max(0, Number(property.popularity_score) || 0);
  const maxPop = Math.max(1, Number(maxPopularity) || 1);
  const popularityScore = pop > 0 ? (Math.log1p(pop) / Math.log1p(maxPop)) * 15 : 0;

  return {
    available: true,
    score: round2(clamp(completenessScore + verifiedScore + recencyScore + popularityScore, 0, 100)),
  };
}

/**
 * Combine available components by renormalizing configured base weights to sum to 1.0.
 */
function combineHybridScores({ explicit, inferred, similarity, discovery }) {
  const base = RECOMMENDATION_ENGINE_CONFIG.COMPONENT_WEIGHTS;
  const parts = [
    { key: 'explicit_preferred', weight: base.explicit_preferred, data: explicit },
    { key: 'inferred_interests', weight: base.inferred_interests, data: inferred },
    { key: 'property_similarity', weight: base.property_similarity, data: similarity },
    { key: 'general_discovery', weight: base.general_discovery, data: discovery },
  ];

  const activeWeightSum = parts
    .filter((p) => p.data && p.data.available)
    .reduce((sum, p) => sum + p.weight, 0);

  const effectiveWeights = {};
  const contributions = {};
  let overall = 0;

  for (const p of parts) {
    if (!p.data || !p.data.available || activeWeightSum <= 0) {
      effectiveWeights[p.key] = 0;
      contributions[p.key] = 0;
      continue;
    }
    const effW = p.weight / activeWeightSum;
    effectiveWeights[p.key] = round4(effW);
    const contrib = effW * clamp(Number(p.data.score) || 0, 0, 100);
    contributions[p.key] = round2(contrib);
    overall += contrib;
  }

  return {
    overall_score: round2(clamp(overall, 0, 100)),
    effective_weights: effectiveWeights,
    contributions,
  };
}

module.exports = {
  scoreExplicitPreferred,
  buildInferredDimensionIndex,
  scoreInferredInterests,
  scorePropertySimilarity,
  scoreGeneralDiscovery,
  combineHybridScores,
};
