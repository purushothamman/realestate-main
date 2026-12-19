/**
 * Phase 7 — Frontend helpers for paginating and deduplicating the
 * "Recommended for You" feed from GET /api/recommendations.
 */

export const RECOMMENDATIONS_PAGE_SIZE = 10;

export function extractRecommendationIds(items = []) {
  const seen = new Set();
  const ids = [];
  for (const item of items || []) {
    const raw = item?.id ?? item?.property_id;
    const num = Number(raw);
    if (Number.isInteger(num) && num > 0 && !seen.has(num)) {
      seen.add(num);
      ids.push(num);
    }
  }
  return ids;
}

export function buildRecommendationsQuery({
  limit = RECOMMENDATIONS_PAGE_SIZE,
  offset = 0,
  excludeIds = [],
  refresh = false,
} = {}) {
  const safeLimit = Math.max(1, Math.min(20, Math.floor(Number(limit) || RECOMMENDATIONS_PAGE_SIZE)));
  const safeOffset = Math.max(0, Math.floor(Number(offset) || 0));

  const params = [`limit=${encodeURIComponent(safeLimit)}`, `offset=${encodeURIComponent(safeOffset)}`];

  const validExclude = Array.from(
    new Set(
      (excludeIds || [])
        .map((id) => Number(id))
        .filter((id) => Number.isInteger(id) && id > 0)
    )
  );
  if (validExclude.length > 0) {
    params.push(`exclude_ids=${encodeURIComponent(validExclude.join(','))}`);
  }

  if (refresh) {
    params.push('refresh=true');
  }

  return params.join('&');
}

export function mapFeedbackListToMap(feedbackItems = []) {
  const map = {};
  for (const item of Array.isArray(feedbackItems) ? feedbackItems : []) {
    const pid = Number(item?.property_id);
    const type = String(item?.feedback_type || '').trim().toLowerCase();
    if (Number.isInteger(pid) && pid > 0 && (type === 'not_interested' || type === 'more_like_this')) {
      map[String(pid)] = type;
    }
  }
  return map;
}

export function mergeRecommendationPages(existingItems = [], incomingItems = [], { reset = false } = {}) {
  const base = reset ? [] : Array.isArray(existingItems) ? existingItems : [];
  const seen = new Set(base.map((item) => String(item?.id ?? item?.property_id ?? '')));
  const merged = [...base];

  for (const item of Array.isArray(incomingItems) ? incomingItems : []) {
    const key = String(item?.id ?? item?.property_id ?? '');
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
  }

  return merged;
}
