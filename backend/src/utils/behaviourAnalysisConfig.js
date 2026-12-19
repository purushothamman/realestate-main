/**
 * Central configuration and pure mathematical helpers for Phase 4
 * Behaviour Analysis & Inferred Interests.
 *
 * Weights, half-life, caps, and refresh intervals are kept here so future
 * tuning does not require hunting through service or controller code.
 */

const BEHAVIOUR_ANALYSIS_CONFIG = {
  SIGNAL_WEIGHTS: {
    inquiry: 10,
    favorite: 7,
    search: 4,
    repeated_view: 2,
    single_view: 1,
  },
  // Half-life for exponential time decay (days)
  DEFAULT_HALF_LIFE_DAYS: 30,
  // Cap counted view events per property so one property cannot dominate scores
  // 1st counted view => single_view (1), 2nd..3rd => repeated_view (2), max raw total = 5
  MAX_VIEW_EVENTS_PER_PROPERTY: 3,
  // Periodic refresh window for stale-free profiles to refresh exponential time decay
  PERIODIC_REFRESH_HOURS: 24,
  // Scheduler execution defaults (non-blocking periodic batch refresh)
  SCHEDULER_INTERVAL_MS: 60 * 60 * 1000, // check every 1 hour for stale / >=24h profiles
  SCHEDULER_INITIAL_DELAY_MS: 30 * 1000, // defer first run 30s after startup
  SCHEDULER_BATCH_SIZE: 25,
  SCHEDULER_MAX_PROFILES_PER_RUN: 200,
  SCHEDULER_LOCK_NAME: 'estatehub_uii_periodic_refresh',
  // Ignore negligible decayed interest entries below this score
  MIN_DECAYED_WEIGHT_THRESHOLD: 0.05,
  // Minimum independent signals required to emit a numeric range from point observations
  NUMERIC_RANGE_MIN_INDEPENDENT_SIGNALS: 2,
  // MySQL advisory lock timeout (seconds) for per-user recalculation serialization
  LOCK_TIMEOUT_SECONDS: 5,
  // Multi-value dimensions where multiple values legitimately co-exist on one property/search
  MULTI_VALUE_DIMENSIONS: new Set(['feature', 'scenic_view']),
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

/**
 * Compute non-negative elapsed age in days between observedAt and now.
 * Future timestamps (clock skew) are clamped to 0.
 */
function computeAgeDays(observedAt, now = new Date()) {
  const obsMs = observedAt instanceof Date ? observedAt.getTime() : new Date(observedAt).getTime();
  const nowMs = now instanceof Date ? now.getTime() : new Date(now).getTime();
  if (!Number.isFinite(obsMs) || !Number.isFinite(nowMs)) return 0;
  const diffDays = (nowMs - obsMs) / (1000 * 60 * 60 * 24);
  return diffDays > 0 ? diffDays : 0;
}

/**
 * Exponential time decay:
 *   effective_weight = base_weight * 2^(-age_days / half_life_days)
 */
function computeDecayedWeight(
  baseWeight,
  ageDays,
  halfLifeDays = BEHAVIOUR_ANALYSIS_CONFIG.DEFAULT_HALF_LIFE_DAYS
) {
  const bw = Number(baseWeight);
  const hl = Number(halfLifeDays);
  if (!Number.isFinite(bw) || bw <= 0) return 0;
  if (!Number.isFinite(hl) || hl <= 0) {
    throw new Error('halfLifeDays must be a positive finite number');
  }
  const safeAge = Math.max(0, Number(ageDays) || 0);
  return bw * Math.pow(2, -safeAge / hl);
}

/**
 * Deterministic 0–100 confidence score combining:
 *   - signal strength (decayed effective weight)
 *   - independent entity count (deduplicated per property/search)
 *   - source diversity (view, search, favorite, inquiry)
 *   - recency (weighted average decay factor)
 *   - consistency across competing values in the same dimension
 */
function computeConfidenceScore({
  effectiveWeight,
  independentEntities,
  distinctSources,
  consistencyRatio,
  recencyFactor,
}) {
  const w = Math.max(0, Number(effectiveWeight) || 0);
  const ind = Math.max(0, Number(independentEntities) || 0);
  const src = Math.max(0, Number(distinctSources) || 0);
  const cons = clamp(Number(consistencyRatio) || 0, 0, 1);
  const rec = clamp(Number(recencyFactor) || 0, 0, 1);

  if (w <= 0 || ind <= 0) return 0;

  const strength = 45 * (1 - Math.exp(-w / 14));
  const independence = 30 * (1 - Math.exp(-ind / 3.5));
  const diversity = 15 * Math.min(1, Math.max(0, src - 1) / 2);
  const recency = 10 * rec * (1 - Math.exp(-w / 6));
  const consistencyMultiplier = 0.45 + 0.55 * cons;

  return round2(clamp((strength + independence + diversity + recency) * consistencyMultiplier, 0, 100));
}

module.exports = {
  BEHAVIOUR_ANALYSIS_CONFIG,
  clamp,
  round2,
  round4,
  computeAgeDays,
  computeDecayedWeight,
  computeConfidenceScore,
};
