/**
 * Phase 6 — Diversity, Exposure Reduction & Evidence-Based Explanation Utilities.
 *
 * - Recently viewed / inquired / shown properties are temporarily damped
 *   (NEVER permanently excluded).
 * - Greedy diversity ranking discourages excessive clustering from the same
 *   building or community while preserving strong relevance ordering.
 * - Explanations cite ONLY actual winning scoring evidence and never expose
 *   raw sensitive activity details (exact counts, timestamps, search text).
 */

const { round2, round4 } = require('./behaviourAnalysisConfig');
const { RECOMMENDATION_ENGINE_CONFIG } = require('./recommendationEngineConfig');
const { normStr } = require('./recommendationEligibility');

function applyExposureAdjustments(
  scoredCandidates,
  {
    recentlyViewedIds = new Set(),
    recentlyInquiredIds = new Set(),
    recentlyShownIds = new Set(),
    feedbackPenaltiesByCandidate = new Map(),
  } = {}
) {
  const cfg = RECOMMENDATION_ENGINE_CONFIG.EXPOSURE_AND_DIVERSITY;

  return scoredCandidates.map((item) => {
    const pid = Number(item.property_id);
    let multiplier = 1.0;
    const flags = [];

    if (recentlyInquiredIds && recentlyInquiredIds.has(pid)) {
      multiplier *= cfg.INQUIRED_MULTIPLIER;
      flags.push('recently_inquired');
    } else if (recentlyViewedIds && recentlyViewedIds.has(pid)) {
      multiplier *= cfg.RECENT_VIEW_MULTIPLIER;
      flags.push('recently_viewed');
    }

    if (recentlyShownIds && recentlyShownIds.has(pid)) {
      multiplier *= cfg.RECENT_EXPOSURE_MULTIPLIER;
      flags.push('recently_shown');
    }

    const fbPenalty = feedbackPenaltiesByCandidate ? feedbackPenaltiesByCandidate.get(pid) : null;
    if (fbPenalty && Number.isFinite(fbPenalty) && fbPenalty < 1.0) {
      multiplier *= Math.max(
        1 - RECOMMENDATION_ENGINE_CONFIG.FEEDBACK_CONFIG.NOT_INTERESTED_SIMILAR_MAX_PENALTY,
        fbPenalty
      );
      flags.push('similar_to_not_interested');
    }

    return {
      ...item,
      base_score: item.overall_score,
      overall_score: round2(item.overall_score * multiplier),
      exposure_adjustments: {
        multiplier: round4(multiplier),
        flags,
      },
    };
  });
}

function getBuildingBucketKey(property) {
  const building = normStr(property?.building_name);
  if (!building) return null;
  const emirate = normStr(property?.emirate) || '';
  const community = normStr(property?.community) || '';
  return `${emirate}|${community}|${building}`;
}

function getCommunityBucketKey(property) {
  const community = normStr(property?.community);
  if (!community) return null;
  const emirate = normStr(property?.emirate) || '';
  return `${emirate}|${community}`;
}

/**
 * Deterministic greedy diversity selection with progressive building and
 * community soft damping. Never drops eligible candidates.
 */
function rankWithDiversity(adjustedCandidates, { limit = 20, offset = 0 } = {}) {
  const cfg = RECOMMENDATION_ENGINE_CONFIG.EXPOSURE_AND_DIVERSITY;
  const safeOffset = Math.max(0, Math.floor(Number(offset) || 0));
  const safeLimit = Math.max(
    1,
    Math.min(RECOMMENDATION_ENGINE_CONFIG.MAX_LIMIT, Math.floor(Number(limit) || 20))
  );
  const targetCount = Math.min(adjustedCandidates.length, safeOffset + safeLimit);

  const remaining = [...adjustedCandidates];
  const selected = [];
  const buildingCounts = new Map();
  const communityCounts = new Map();

  while (selected.length < targetCount && remaining.length > 0) {
    let bestIdx = 0;
    let bestEffScore = -1;
    let bestBaseScore = -1;
    let bestPropId = Infinity;
    let bestDivPenalty = 1.0;

    for (let i = 0; i < remaining.length; i++) {
      const cand = remaining[i];
      const bKey = getBuildingBucketKey(cand.property);
      const cKey = getCommunityBucketKey(cand.property);

      let divMultiplier = 1.0;
      if (bKey) {
        const bCount = buildingCounts.get(bKey) || 0;
        if (bCount >= cfg.SAME_BUILDING_HARD_SOFT_CAP) {
          divMultiplier *= cfg.SAME_BUILDING_OVER_CAP_MULTIPLIER;
        } else if (bCount > 0) {
          divMultiplier *= Math.pow(cfg.SAME_BUILDING_PENALTY_STEP, bCount);
        }
      }
      if (cKey) {
        const cCount = communityCounts.get(cKey) || 0;
        if (cCount >= cfg.SAME_COMMUNITY_SOFT_THRESHOLD) {
          divMultiplier *= Math.pow(
            cfg.SAME_COMMUNITY_PENALTY_STEP,
            cCount - cfg.SAME_COMMUNITY_SOFT_THRESHOLD + 1
          );
        }
      }

      const effScore = cand.overall_score * divMultiplier;
      const pid = Number(cand.property_id);

      const isBetter =
        effScore > bestEffScore + 1e-9 ||
        (Math.abs(effScore - bestEffScore) <= 1e-9 &&
          (cand.base_score > bestBaseScore + 1e-9 ||
            (Math.abs(cand.base_score - bestBaseScore) <= 1e-9 && pid < bestPropId)));

      if (isBetter) {
        bestIdx = i;
        bestEffScore = effScore;
        bestBaseScore = cand.base_score;
        bestPropId = pid;
        bestDivPenalty = divMultiplier;
      }
    }

    const [picked] = remaining.splice(bestIdx, 1);
    const bKey = getBuildingBucketKey(picked.property);
    const cKey = getCommunityBucketKey(picked.property);
    if (bKey) buildingCounts.set(bKey, (buildingCounts.get(bKey) || 0) + 1);
    if (cKey) communityCounts.set(cKey, (communityCounts.get(cKey) || 0) + 1);

    selected.push({
      ...picked,
      overall_score: round2(bestEffScore),
      diversity_multiplier: round4(bestDivPenalty),
    });
  }

  return selected.slice(safeOffset, safeOffset + safeLimit);
}

const EXPLICIT_SIGNAL_MESSAGES = {
  location: 'Matches your preferred location',
  budget: 'Within your preferred budget',
  property_type: 'Matches your preferred property type',
  bedrooms: 'Matches your preferred bedroom configuration',
  listing_type: 'Matches your preferred listing type',
  area: 'Matches your preferred area size',
  furnishing: 'Matches your preferred furnishing',
  completion_status: 'Matches your preferred completion status',
  ownership_type: 'Matches your preferred ownership type',
  features: 'Includes your preferred amenities',
  scenic_views: 'Features your preferred view',
  bathrooms: 'Matches your preferred bathroom count',
  maids_room: "Matches your maid's room preference",
  parking: 'Matches your preferred parking spaces',
};

const INFERRED_SIGNAL_MESSAGES = {
  community: 'Based on your recent activity in this community',
  emirate: 'Based on your recent searches and views',
  budget_aed: 'Matches your typical AED budget range',
  budget_inr: 'Matches your typical budget range',
  property_type: 'Matches the property types you explore',
  commercial_subtype: 'Matches the commercial spaces you explore',
  bedrooms: 'Matches the bedroom layouts you view most',
  bua_sqft: 'Matches the property sizes you typically view',
  plot_area_sqft: 'Matches the plot sizes you typically view',
  listing_type: 'Based on your recent searches',
  rental_period: 'Matches your preferred rental schedule',
  furnishing: 'Matches the furnishing style you prefer',
  completion_status: 'Matches the project stage you explore',
  ownership_type: 'Matches the ownership type you explore',
  feature: 'Includes amenities you frequently view',
  scenic_view: 'Features views you frequently explore',
};

/**
 * Generate ONE concise, evidence-based explanation strictly from the highest
 * contributing scoring component and actual matched signal.
 */
function generateRecommendationExplanation(candidate, { hasSearchActivity = false } = {}) {
  const { contributions = {}, score_breakdown = {} } = candidate;

  const rankedComponents = [
    { key: 'explicit_preferred', value: Number(contributions.explicit_preferred) || 0 },
    { key: 'property_similarity', value: Number(contributions.property_similarity) || 0 },
    { key: 'inferred_interests', value: Number(contributions.inferred_interests) || 0 },
    { key: 'general_discovery', value: Number(contributions.general_discovery) || 0 },
  ].sort((a, b) => b.value - a.value);

  const winner = rankedComponents[0]?.key || 'general_discovery';

  if (winner === 'explicit_preferred') {
    const topSig = score_breakdown.explicit_preferred?.top_signal;
    const text = EXPLICIT_SIGNAL_MESSAGES[topSig] || 'Matches your saved preferences';
    return { explanation: text, explanation_source: 'explicit_preferred' };
  }

  if (winner === 'property_similarity') {
    const anchorSrc = score_breakdown.property_similarity?.best_anchor_source;
    if (anchorSrc === 'favorite') {
      return {
        explanation: 'Similar to properties you favourited',
        explanation_source: 'property_similarity',
      };
    }
    if (anchorSrc === 'feedback_more_like_this') {
      return {
        explanation: 'Similar to listings you asked to see more of',
        explanation_source: 'property_similarity',
      };
    }
    if (anchorSrc === 'inquiry') {
      return {
        explanation: 'Similar to properties you inquired about',
        explanation_source: 'property_similarity',
      };
    }
    return {
      explanation: 'Similar to properties you recently viewed',
      explanation_source: 'property_similarity',
    };
  }

  if (winner === 'inferred_interests') {
    const topSig = score_breakdown.inferred_interests?.top_signal;
    if (hasSearchActivity && (topSig === 'emirate' || topSig === 'community' || topSig === 'listing_type')) {
      return {
        explanation: 'Based on your recent searches',
        explanation_source: 'inferred_interests',
      };
    }
    const text = INFERRED_SIGNAL_MESSAGES[topSig] || 'Matches your recent browsing activity';
    return { explanation: text, explanation_source: 'inferred_interests' };
  }

  return {
    explanation: 'Popular listing available now',
    explanation_source: 'general_discovery',
  };
}

module.exports = {
  applyExposureAdjustments,
  rankWithDiversity,
  generateRecommendationExplanation,
};
