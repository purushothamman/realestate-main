/**
 * Phase 8 — Bounded In-Process Recommendation Cache with Stampede Protection.
 *
 * No Redis or external dependency required for single-instance deployment.
 * Key format:
 *   u:<userId>|c:<currencyCode|auto>|l:<limit>|o:<offset>|ex:<sortedExcludeIds>|uv:<userVersion>|v:<inventoryVersion>
 *
 * Invalidation Strategy:
 *   - User-specific: O(k) removal via `userKeys` index on preference, feedback,
 *     privacy, inferred-interest recalc/reset, activity-clear, favorite, and inquiry changes.
 *   - Inventory-wide: O(1) `inventoryVersion` bump on recommendation-relevant
 *     property or similarity updates.
 *   - Failed/rejected computations are NEVER cached.
 *   - Concurrent identical misses coalesce via `inFlight` promise map.
 *   - Multi-instance note: in a multi-replica deployment, replace backing Map
 *     with shared Redis while keeping the same key & invalidation interface.
 */

const DEFAULT_TTL_MS = 120 * 1000; // 2 minutes
const DEFAULT_MAX_ENTRIES = 500;

const cacheStore = new Map(); // key -> { value, expiresAt, userId }
const userKeys = new Map(); // userId -> Set<key>
const userVersions = new Map(); // userId -> monotonic invalidation counter
const inFlight = new Map(); // key -> Promise<value>
let inventoryVersion = 1;

function getUserVersion(userId) {
  return userVersions.get(Number(userId)) || 0;
}

function parseTtlMs(raw) {
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : DEFAULT_TTL_MS;
}

function buildCacheKey({ userId, currencyCode = null, limit = 10, offset = 0, excludeIds = [] }) {
  const curr = currencyCode ? String(currencyCode).trim().toUpperCase() : 'auto';
  const sortedExclude = Array.from(
    new Set(
      (excludeIds || [])
        .map((id) => Number(id))
        .filter((id) => Number.isInteger(id) && id > 0)
    )
  )
    .sort((a, b) => a - b)
    .join(',');

  return `u:${Number(userId)}|c:${curr}|l:${Number(limit)}|o:${Number(offset)}|ex:${sortedExclude}|uv:${getUserVersion(userId)}|v:${inventoryVersion}`;
}

function removeKey(key) {
  const entry = cacheStore.get(key);
  if (!entry) return;
  cacheStore.delete(key);
  const set = userKeys.get(entry.userId);
  if (set) {
    set.delete(key);
    if (set.size === 0) userKeys.delete(entry.userId);
  }
}

function evictIfNeeded() {
  if (cacheStore.size < DEFAULT_MAX_ENTRIES) return;
  const now = Date.now();
  // Drop expired entries first
  for (const [k, v] of cacheStore.entries()) {
    if (v.expiresAt <= now) removeKey(k);
  }
  // If still full, evict oldest inserted entry (Map preserves insertion order)
  while (cacheStore.size >= DEFAULT_MAX_ENTRIES) {
    const oldestKey = cacheStore.keys().next().value;
    if (!oldestKey) break;
    removeKey(oldestKey);
  }
}

function setEntry(key, userId, value, ttlMs) {
  if (!value || value.success !== true) return;
  if (cacheStore.has(key)) removeKey(key);
  evictIfNeeded();
  const uid = Number(userId);
  cacheStore.set(key, {
    value,
    expiresAt: Date.now() + parseTtlMs(ttlMs),
    userId: uid,
  });
  if (!userKeys.has(uid)) userKeys.set(uid, new Set());
  userKeys.get(uid).add(key);
}

/**
 * Retrieve cached recommendation payload or compute it once (with stampede protection).
 * Returns `{ payload, cacheHit }`.
 */
async function getOrComputeRecommendationCache({
  userId,
  currencyCode = null,
  limit = 10,
  offset = 0,
  excludeIds = [],
  bypassCache = false,
  ttlMs = DEFAULT_TTL_MS,
  computeFn,
}) {
  const uid = Number(userId);
  const key = buildCacheKey({ userId: uid, currencyCode, limit, offset, excludeIds });
  const now = Date.now();

  if (!bypassCache) {
    const existing = cacheStore.get(key);
    if (existing) {
      if (existing.expiresAt > now) {
        return { payload: existing.value, cacheHit: true, key };
      }
      removeKey(key);
    }

    if (inFlight.has(key)) {
      const coalesced = await inFlight.get(key);
      return { payload: coalesced, cacheHit: true, key };
    }
  }

  const versionAtStart = inventoryVersion;
  const userVersionAtStart = getUserVersion(uid);
  const promise = Promise.resolve().then(() => computeFn());
  inFlight.set(key, promise);

  try {
    const value = await promise;
    // Do not cache failed payloads or results invalidated mid-flight (inventory or user)
    if (
      value &&
      value.success === true &&
      versionAtStart === inventoryVersion &&
      userVersionAtStart === getUserVersion(uid)
    ) {
      setEntry(key, uid, value, ttlMs);
    }
    return { payload: value, cacheHit: false, key };
  } finally {
    if (inFlight.get(key) === promise) {
      inFlight.delete(key);
    }
  }
}

/**
 * O(k) targeted invalidation for one user without affecting other users.
 */
function invalidateUserRecommendationCache(userId) {
  const uid = Number(userId);
  if (!Number.isInteger(uid) || uid <= 0) return 0;
  // Unconditionally bump user version so any in-flight computation for this user
  // will neither pollute the cache nor coalesce subsequent post-invalidation requests.
  userVersions.set(uid, getUserVersion(uid) + 1);
  const keys = userKeys.get(uid);
  if (!keys || keys.size === 0) return 0;
  let removed = 0;
  for (const k of Array.from(keys)) {
    cacheStore.delete(k);
    removed += 1;
  }
  userKeys.delete(uid);
  return removed;
}

/**
 * O(1) inventory invalidation when properties or similarities change.
 */
function invalidateInventoryRecommendationCache() {
  inventoryVersion += 1;
  return inventoryVersion;
}

function clearRecommendationCache() {
  cacheStore.clear();
  userKeys.clear();
  userVersions.clear();
  inventoryVersion += 1;
}

function getRecommendationCacheStats() {
  return {
    entries: cacheStore.size,
    users: userKeys.size,
    inFlight: inFlight.size,
    inventoryVersion,
    ttlMs: DEFAULT_TTL_MS,
    maxEntries: DEFAULT_MAX_ENTRIES,
  };
}

module.exports = {
  DEFAULT_TTL_MS,
  DEFAULT_MAX_ENTRIES,
  buildCacheKey,
  getOrComputeRecommendationCache,
  invalidateUserRecommendationCache,
  invalidateInventoryRecommendationCache,
  clearRecommendationCache,
  getRecommendationCacheStats,
};
