/**
 * Central configuration for Phase 6 — Hybrid Recommendation Engine.
 *
 * Weights are initial configurable values (not permanent constants).
 * Hard Must-have constraints are NEVER overridden by these weights.
 */

const RECOMMENDATION_ENGINE_CONFIG = {
  // Primary 4-component hybrid balance (renormalized across available components)
  COMPONENT_WEIGHTS: {
    explicit_preferred: 40,
    inferred_interests: 30,
    property_similarity: 25,
    general_discovery: 5,
  },

  // Sub-weights within Explicit Preferred Preferences (Must-haves are NOT scored here)
  EXPLICIT_PREFERRED_WEIGHTS: {
    location: 24,
    property_type: 18,
    listing_type: 12,
    budget: 18,
    bedrooms: 14,
    bathrooms: 5,
    area: 10,
    furnishing: 6,
    maids_room: 4,
    parking: 4,
    completion_status: 6,
    ownership_type: 4,
    features: 8,
    scenic_views: 7,
  },

  // Sub-weights within Inferred Behavioural Interests (reuses Phase 4 normalized + confidence)
  INFERRED_DIMENSION_WEIGHTS: {
    emirate: 16,
    community: 18,
    property_type: 14,
    commercial_subtype: 10,
    listing_type: 10,
    rental_period: 6,
    bedrooms: 12,
    budget_aed: 16,
    budget_inr: 16,
    bua_sqft: 10,
    plot_area_sqft: 10,
    furnishing: 6,
    completion_status: 6,
    ownership_type: 4,
    maids_room: 4,
    parking: 4,
    feature: 8,
    scenic_view: 7,
  },

  // Property similarity anchor parameters (reuses Phase 5 precomputed edges & Phase 4 weights)
  SIMILARITY_CONFIG: {
    MAX_ANCHOR_PROPERTIES: 30,
    TOP_ANCHOR_LINKS_PER_CANDIDATE: 3,
    ACTIVITY_LOOKBACK_DAYS: 90,
  },

  // Diversity & temporary exposure rules
  EXPOSURE_AND_DIVERSITY: {
    RECENT_VIEW_WINDOW_HOURS: 72,
    RECENT_VIEW_MULTIPLIER: 0.84,
    INQUIRED_WINDOW_DAYS: 14,
    INQUIRED_MULTIPLIER: 0.68,
    RECENT_EXPOSURE_MULTIPLIER: 0.78,
    SAME_BUILDING_PENALTY_STEP: 0.85,
    SAME_BUILDING_HARD_SOFT_CAP: 2,
    SAME_BUILDING_OVER_CAP_MULTIPLIER: 0.55,
    SAME_COMMUNITY_SOFT_THRESHOLD: 2,
    SAME_COMMUNITY_PENALTY_STEP: 0.94,
  },

  // Smooth tolerance outside Preferred budget/area ranges
  BUDGET_OUTSIDE_TOLERANCE: 0.4,
  AREA_OUTSIDE_TOLERANCE: 0.4,

  // Pagination & currency defaults
  DEFAULT_LIMIT: 20,
  MAX_LIMIT: 100,
  DEFAULT_CURRENCY_SCOPE: 'AED',

  // Phase 8 — Recommendation feedback suppression, decay & anchor weights
  FEEDBACK_CONFIG: {
    NOT_INTERESTED_SUPPRESSION_DAYS: 30,
    NOT_INTERESTED_SIMILAR_HALF_LIFE_DAYS: 21,
    NOT_INTERESTED_SIMILAR_MAX_PENALTY: 0.3,
    MORE_LIKE_THIS_TTL_DAYS: 45,
    MORE_LIKE_THIS_ANCHOR_WEIGHT: 8,
  },
};

module.exports = {
  RECOMMENDATION_ENGINE_CONFIG,
};
