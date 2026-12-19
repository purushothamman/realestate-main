/**
 * Phase 5 — Reusable Property Similarity Service (hybrid precomputation).
 *
 * Precomputes and maintains directed top-K (top 20) eligible similar properties
 * in `property_similarities` using centralized per-type weights and coverage-
 * damped rule-based scoring (`propertySimilarityConfig.js`).
 *
 * Concurrency & Reliability:
 *   - Per-property MySQL advisory lock (`estatehub_ps_recalc_<id>`) serializes
 *     recalculations for the same source property.
 *   - Delete + insert executes atomically inside a transaction so errors never
 *     leave partially updated similarity lists.
 *   - Backfill uses a non-blocking global advisory lock and keyset pagination
 *     with `setImmediate` yields between batches.
 *   - `triggerSimilarityRefreshAfterWrite()` is non-fatal so primary property,
 *     approval, and deal-close APIs never fail if similarity refresh errors.
 */

const pool = require('../config/db');
const {
  PROPERTY_SIMILARITY_CONFIG,
  computePairSimilarity,
  getCanonicalType,
} = require('../utils/propertySimilarityConfig');
const { invalidateInventoryRecommendationCache } = require('../utils/recommendationCache');

/**
 * Batch-load properties with property type, features, and scenic view mappings.
 */
async function loadPropertiesWithRelations(connection, propertyIds) {
  const uniqueIds = Array.from(
    new Set((propertyIds || []).map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))
  );
  const map = new Map();
  if (uniqueIds.length === 0) return map;

  const [props] = await connection.query(
    `SELECT p.id, p.status, p.property_type_id,
            pt.name AS property_type_name, pt.category AS property_category,
            p.commercial_subtype, p.listing_type, p.rental_period,
            p.currency_code, p.price,
            p.emirate, p.community, p.city,
            p.is_studio, p.bedrooms, p.bathrooms, p.balconies,
            p.built_up_area_sqft, p.plot_area_sqft,
            p.furnishing_status, p.completion_status, p.ownership_type,
            p.maids_room, p.parking_spaces,
            p.floor_number, p.total_floors, p.year_built, p.facing
     FROM properties p
     LEFT JOIN property_types pt ON pt.id = p.property_type_id
     WHERE p.id IN (?)`,
    [uniqueIds]
  );

  for (const p of props) {
    map.set(Number(p.id), { ...p, features: [], scenic_views: [] });
  }

  const [features] = await connection.query(
    `SELECT property_id, feature_name, feature_value
     FROM property_features
     WHERE property_id IN (?)`,
    [uniqueIds]
  );
  for (const f of features) {
    const target = map.get(Number(f.property_id));
    if (target) target.features.push(f);
  }

  const [views] = await connection.query(
    `SELECT pvm.property_id, pvo.slug
     FROM property_view_mappings pvm
     JOIN property_view_options pvo ON pvo.id = pvm.view_option_id
     WHERE pvm.property_id IN (?)`,
    [uniqueIds]
  );
  for (const v of views) {
    const target = map.get(Number(v.property_id));
    if (target && v.slug) target.scenic_views.push(v.slug);
  }

  return map;
}

/**
 * Transactional, concurrency-safe, idempotent recalculation of top-K similar
 * properties for a single source property.
 */
async function recalculateSimilaritiesForProperty(
  propertyId,
  { now = new Date(), persistFn = null } = {}
) {
  const sourceId = Number(propertyId);
  if (!Number.isInteger(sourceId) || sourceId <= 0) {
    throw new Error('Valid propertyId is required');
  }

  const refNow = now instanceof Date ? now : new Date(now);
  const lockName = `estatehub_ps_recalc_${sourceId}`;
  const lockTimeout = PROPERTY_SIMILARITY_CONFIG.LOCK_TIMEOUT_SECONDS;
  const topK = PROPERTY_SIMILARITY_CONFIG.TOP_K_SIMILAR;
  const algorithmVersion = PROPERTY_SIMILARITY_CONFIG.ALGORITHM_VERSION;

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
      const err = new Error(`Similarity recalculation already in progress for property ${sourceId}`);
      err.code = 'LOCK_TIMEOUT';
      throw err;
    }

    await connection.beginTransaction();
    inTransaction = true;

    const sourceMap = await loadPropertiesWithRelations(connection, [sourceId]);
    const source = sourceMap.get(sourceId);

    // If source is missing or no longer active, clear its outbound similarity rows
    if (!source || String(source.status || '').toLowerCase() !== 'active') {
      await connection.query('DELETE FROM property_similarities WHERE source_property_id = ?', [
        sourceId,
      ]);
      await connection.commit();
      inTransaction = false;
      return {
        property_id: sourceId,
        eligible: false,
        stored: 0,
        similar_ids: [],
      };
    }

    const canonicalType = getCanonicalType(source);
    const params = [
      sourceId,
      source.property_type_id,
      String(source.listing_type || '').toLowerCase(),
      String(source.currency_code || '').toUpperCase(),
    ];

    let commercialClause = '';
    if (canonicalType === 'commercial') {
      const subtype = source.commercial_subtype
        ? String(source.commercial_subtype).trim().toLowerCase()
        : null;
      if (!subtype) {
        await connection.query('DELETE FROM property_similarities WHERE source_property_id = ?', [
          sourceId,
        ]);
        await connection.commit();
        inTransaction = false;
        return {
          property_id: sourceId,
          eligible: false,
          stored: 0,
          similar_ids: [],
        };
      }
      commercialClause = ' AND LOWER(commercial_subtype) = ?';
      params.push(subtype);
    }

    // Fetch only hard-eligible active peer IDs (never self, same type, listing, currency, subtype)
    const [candidateIdRows] = await connection.query(
      `SELECT id
       FROM properties
       WHERE status = 'active'
         AND id <> ?
         AND property_type_id = ?
         AND listing_type = ?
         AND currency_code = ?${commercialClause}`,
      params
    );

    const candidateIds = candidateIdRows.map((r) => Number(r.id));
    const scored = [];

    if (candidateIds.length > 0) {
      const candidateMap = await loadPropertiesWithRelations(connection, candidateIds);
      for (const cid of candidateIds) {
        const cand = candidateMap.get(cid);
        if (!cand) continue;
        const result = computePairSimilarity(source, cand);
        if (!result.eligible) continue;
        scored.push({
          similar_property_id: cid,
          similarity_score: result.score,
          similarity_details_json: result.details,
        });
      }
    }

    // Deterministic descending ranking with ID tie-breaker
    scored.sort((a, b) => {
      if (b.similarity_score !== a.similarity_score) {
        return b.similarity_score - a.similarity_score;
      }
      return a.similar_property_id - b.similar_property_id;
    });

    const topRows = scored.slice(0, topK);

    // Atomic replacement of outbound rows for source_property_id
    await connection.query('DELETE FROM property_similarities WHERE source_property_id = ?', [
      sourceId,
    ]);

    if (typeof persistFn === 'function') {
      await persistFn(connection, sourceId, topRows);
    } else if (topRows.length > 0) {
      const values = topRows.map((row) => [
        sourceId,
        row.similar_property_id,
        row.similarity_score,
        row.similarity_details_json ? JSON.stringify(row.similarity_details_json) : null,
        algorithmVersion,
        refNow,
      ]);

      await connection.query(
        `INSERT INTO property_similarities (
           source_property_id,
           similar_property_id,
           similarity_score,
           similarity_details_json,
           algorithm_version,
           calculated_at
         ) VALUES ?`,
        [values]
      );
    }

    await connection.commit();
    inTransaction = false;

    return {
      property_id: sourceId,
      eligible: true,
      stored: topRows.length,
      similar_ids: topRows.map((r) => r.similar_property_id),
    };
  } catch (err) {
    if (inTransaction) {
      try {
        await connection.rollback();
      } catch (rbErr) {
        console.warn(`[propertySimilarity] Rollback failed for property ${sourceId}:`, rbErr.message);
      }
    }
    throw err;
  } finally {
    if (lockAcquired) {
      try {
        await connection.query('SELECT RELEASE_LOCK(?)', [lockName]);
      } catch (unlockErr) {
        console.warn(`[propertySimilarity] RELEASE_LOCK failed for property ${sourceId}:`, unlockErr.message);
      }
    }
    connection.release();
  }
}

// Deduplicated in-process continuation queue for overflow affected peers (> MAX_INLINE_AFFECTED_PEERS)
const pendingPeerRefreshQueue = new Set();
let isDrainingPeerQueue = false;
let activeDrainPromise = null;

/**
 * Drain all queued overflow peers in controlled batches, yielding between
 * batches so API traffic is never blocked and no affected peer is silently dropped.
 */
function drainPendingPeerRefreshQueue({
  batchSize = PROPERTY_SIMILARITY_CONFIG.PEER_CONTINUATION_BATCH_SIZE,
  now = new Date(),
} = {}) {
  if (isDrainingPeerQueue && activeDrainPromise) {
    return activeDrainPromise;
  }

  isDrainingPeerQueue = true;
  const safeBatchSize = Math.max(1, Math.min(100, Math.floor(Number(batchSize) || 25)));

  activeDrainPromise = (async () => {
    let refreshed = 0;
    let errors = 0;

    try {
      while (pendingPeerRefreshQueue.size > 0) {
        const batch = [];
        for (const pid of pendingPeerRefreshQueue) {
          batch.push(pid);
          pendingPeerRefreshQueue.delete(pid);
          if (batch.length >= safeBatchSize) break;
        }

        for (const peerId of batch) {
          try {
            await recalculateSimilaritiesForProperty(peerId, { now });
            refreshed += 1;
          } catch (err) {
            errors += 1;
            console.error(
              `[propertySimilarity] Queued peer refresh failed for property ${peerId}:`,
              err.message
            );
          }
        }

        if (pendingPeerRefreshQueue.size > 0) {
          await new Promise((resolve) => setImmediate(resolve));
        }
      }
    } finally {
      isDrainingPeerQueue = false;
      activeDrainPromise = null;
    }

    return { refreshed, errors };
  })();

  return activeDrainPromise;
}

/**
 * Enqueue overflow peer IDs for safe, non-blocking batched continuation.
 */
function enqueuePeerSimilarityRefresh(peerIds, options = {}) {
  let enqueued = 0;
  for (const rawId of peerIds || []) {
    const pid = Number(rawId);
    if (Number.isInteger(pid) && pid > 0) {
      if (!pendingPeerRefreshQueue.has(pid)) enqueued += 1;
      pendingPeerRefreshQueue.add(pid);
    }
  }
  if (pendingPeerRefreshQueue.size > 0 && !isDrainingPeerQueue) {
    const timer = setTimeout(() => {
      drainPendingPeerRefreshQueue(options).catch((err) => {
        console.error('[propertySimilarity] Continuation queue error:', err.message);
      });
    }, 0);
    if (typeof timer.unref === 'function') timer.unref();
  }
  return enqueued;
}

/**
 * Await completion of any pending overflow peer refreshes (useful for tests & graceful shutdown).
 */
async function flushPendingPeerRefreshes(options = {}) {
  if (activeDrainPromise) {
    await activeDrainPromise;
  }
  if (pendingPeerRefreshQueue.size > 0) {
    return drainPendingPeerRefreshQueue(options);
  }
  return { refreshed: 0, errors: 0 };
}

/**
 * Capture all peer property IDs whose stored top-20 list currently includes `propertyId`.
 * Must be called BEFORE deleting a property so affected peers are known before FK CASCADE runs.
 */
async function captureAffectedPeersForDeletion(propertyId) {
  const targetId = Number(propertyId);
  if (!Number.isInteger(targetId) || targetId <= 0) return [];
  const [rows] = await pool.query(
    'SELECT DISTINCT source_property_id FROM property_similarities WHERE similar_property_id = ?',
    [targetId]
  );
  return rows
    .map((r) => Number(r.source_property_id))
    .filter((id) => Number.isInteger(id) && id > 0 && id !== targetId);
}

/**
 * Refresh all affected peers inline up to `maxInlinePeers` and queue any remaining
 * peers for safe batched continuation so zero affected peers are silently truncated.
 */
async function refreshAffectedPeerList(
  peerIds,
  {
    maxInlinePeers = PROPERTY_SIMILARITY_CONFIG.MAX_INLINE_AFFECTED_PEERS,
    now = new Date(),
    triggeredBy = null,
  } = {}
) {
  const uniquePeers = Array.from(
    new Set((peerIds || []).map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))
  );
  const safeInlineCap = Math.max(0, Math.floor(Number(maxInlinePeers) || 0));
  const inlinePeers = uniquePeers.slice(0, safeInlineCap);
  const overflowPeers = uniquePeers.slice(safeInlineCap);

  let peersRefreshed = 0;
  let peerErrors = 0;
  for (let i = 0; i < inlinePeers.length; i++) {
    const peerId = inlinePeers[i];
    try {
      await recalculateSimilaritiesForProperty(peerId, { now });
      peersRefreshed += 1;
    } catch (err) {
      peerErrors += 1;
      console.error(
        `[propertySimilarity] Peer refresh failed for property ${peerId} (triggered by ${triggeredBy}):`,
        err.message
      );
    }
    if ((i + 1) % 10 === 0) {
      await new Promise((resolve) => setImmediate(resolve));
    }
  }

  let peersQueued = 0;
  if (overflowPeers.length > 0) {
    peersQueued = enqueuePeerSimilarityRefresh(overflowPeers, { now });
  }

  return {
    total_affected_peers: uniquePeers.length,
    peers_refreshed: peersRefreshed,
    peers_queued: peersQueued,
    peer_errors: peerErrors,
  };
}

/**
 * Replenish affected peers' top-20 lists after a property has been deleted
 * (and FK ON DELETE CASCADE has removed rows referencing the deleted property).
 */
async function replenishPeersAfterPropertyDeletion(
  affectedPeerIds,
  {
    deletedPropertyId = null,
    maxInlinePeers = PROPERTY_SIMILARITY_CONFIG.MAX_INLINE_AFFECTED_PEERS,
    now = new Date(),
  } = {}
) {
  const filtered = (affectedPeerIds || []).filter(
    (id) => Number(id) !== Number(deletedPropertyId)
  );
  return refreshAffectedPeerList(filtered, {
    maxInlinePeers,
    now,
    triggeredBy: deletedPropertyId ? `delete:${deletedPropertyId}` : 'delete',
  });
}

/**
 * Safe helper for any property deletion workflow: captures affected peers BEFORE
 * deletion (before FK ON DELETE CASCADE removes reverse edges), executes `deleteFn`
 * (or default `DELETE FROM properties WHERE id = ?`), and replenishes all affected peers.
 */
async function deletePropertyWithSimilarityCleanup(
  propertyId,
  {
    deleteFn = null,
    maxInlinePeers = PROPERTY_SIMILARITY_CONFIG.MAX_INLINE_AFFECTED_PEERS,
    now = new Date(),
  } = {}
) {
  const targetId = Number(propertyId);
  if (!Number.isInteger(targetId) || targetId <= 0) {
    throw new Error('Valid propertyId is required');
  }

  const affectedPeerIds = await captureAffectedPeersForDeletion(targetId);

  if (typeof deleteFn === 'function') {
    await deleteFn(targetId);
  } else {
    await pool.query('DELETE FROM properties WHERE id = ?', [targetId]);
  }

  const replenishResult = await replenishPeersAfterPropertyDeletion(affectedPeerIds, {
    deletedPropertyId: targetId,
    maxInlinePeers,
    now,
  });

  invalidateInventoryRecommendationCache();

  return {
    property_id: targetId,
    deleted: true,
    ...replenishResult,
  };
}

/**
 * Refresh BOTH the changed property's own similarity list and the lists of
 * affected peer properties (never silently truncating peers beyond the inline batch).
 */
async function syncSimilaritiesOnPropertyChange(
  propertyId,
  {
    maxInlinePeers = PROPERTY_SIMILARITY_CONFIG.MAX_INLINE_AFFECTED_PEERS,
    maxAffectedPeers,
    now = new Date(),
  } = {}
) {
  const targetId = Number(propertyId);
  if (!Number.isInteger(targetId) || targetId <= 0) {
    return {
      property_id: propertyId,
      skipped: true,
      total_affected_peers: 0,
      peers_refreshed: 0,
      peers_queued: 0,
      peer_errors: 0,
    };
  }

  // Capture existing reverse edges before recalculation
  const previousPeerIds = await captureAffectedPeersForDeletion(targetId);

  const ownResult = await recalculateSimilaritiesForProperty(targetId, { now });

  // If property became inactive/deleted, immediately purge stale reverse references
  if (!ownResult.eligible) {
    await pool.query('DELETE FROM property_similarities WHERE similar_property_id = ?', [
      targetId,
    ]);
  }

  const peerIdSet = new Set(previousPeerIds);
  if (ownResult.eligible && Array.isArray(ownResult.similar_ids)) {
    for (const sid of ownResult.similar_ids) {
      if (sid !== targetId) peerIdSet.add(sid);
    }
  }

  const effectiveInlineCap =
    maxAffectedPeers !== undefined ? maxAffectedPeers : maxInlinePeers;

  const peerOutcome = await refreshAffectedPeerList(Array.from(peerIdSet), {
    maxInlinePeers: effectiveInlineCap,
    now,
    triggeredBy: targetId,
  });

  invalidateInventoryRecommendationCache();

  return {
    property_id: targetId,
    eligible: ownResult.eligible,
    stored: ownResult.stored,
    ...peerOutcome,
  };
}

/**
 * Non-fatal post-commit wrapper used by property lifecycle controllers.
 */
async function triggerSimilarityRefreshAfterWrite(propertyId, options = {}) {
  try {
    return await syncSimilaritiesOnPropertyChange(propertyId, options);
  } catch (err) {
    console.error(
      `[propertySimilarity] Non-fatal refresh error for property ${propertyId}:`,
      err.message
    );
    return { property_id: Number(propertyId), error: err.message };
  }
}

/**
 * Controlled, batched backfill across all active properties using keyset pagination.
 * Purges orphaned/inactive edges first and serializes concurrent backfill runs
 * via a non-blocking MySQL advisory lock.
 */
async function backfillAllPropertySimilarities({
  batchSize = PROPERTY_SIMILARITY_CONFIG.BACKFILL_BATCH_SIZE,
  now = new Date(),
  recalculateFn = recalculateSimilaritiesForProperty,
} = {}) {
  const safeBatchSize = Math.max(1, Math.min(200, Math.floor(Number(batchSize) || 25)));
  const lockName = PROPERTY_SIMILARITY_CONFIG.BACKFILL_LOCK_NAME;
  const refNow = now instanceof Date ? now : new Date(now);

  const connection = await pool.getConnection();
  let lockAcquired = false;

  try {
    const [[lockRow]] = await connection.query('SELECT GET_LOCK(?, 0) AS acquired', [lockName]);
    lockAcquired = Number(lockRow?.acquired) === 1;
    if (!lockAcquired) {
      return {
        skipped: true,
        reason: 'already_running',
        processed: 0,
        succeeded: 0,
        failed: 0,
        purged_stale: 0,
        errors: [],
      };
    }

    // Purge any stale edges referencing deleted or non-active properties
    const [purgeResult] = await connection.query(
      `DELETE ps
       FROM property_similarities ps
       LEFT JOIN properties s ON s.id = ps.source_property_id
       LEFT JOIN properties t ON t.id = ps.similar_property_id
       WHERE s.id IS NULL
          OR t.id IS NULL
          OR s.status <> 'active'
          OR t.status <> 'active'`
    );

    let lastId = 0;
    let processed = 0;
    let succeeded = 0;
    let failed = 0;
    const errors = [];

    while (true) {
      const [idRows] = await connection.query(
        `SELECT id
         FROM properties
         WHERE status = 'active' AND id > ?
         ORDER BY id ASC
         LIMIT ?`,
        [lastId, safeBatchSize]
      );
      if (!idRows || idRows.length === 0) break;

      for (const row of idRows) {
        const pid = Number(row.id);
        lastId = pid;
        processed += 1;
        try {
          await recalculateFn(pid, { now: refNow });
          succeeded += 1;
        } catch (err) {
          failed += 1;
          errors.push({ property_id: pid, error: err.message });
          console.error(`[propertySimilarity] Backfill failed for property ${pid}:`, err.message);
        }
      }

      if (idRows.length < safeBatchSize) break;
      await new Promise((resolve) => setImmediate(resolve));
    }

    return {
      skipped: false,
      processed,
      succeeded,
      failed,
      purged_stale: Number(purgeResult?.affectedRows || 0),
      errors,
    };
  } finally {
    if (lockAcquired) {
      try {
        await connection.query('SELECT RELEASE_LOCK(?)', [lockName]);
      } catch (unlockErr) {
        console.warn('[propertySimilarity] Backfill RELEASE_LOCK error:', unlockErr.message);
      }
    }
    connection.release();
  }
}

/**
 * Reusable read helper for future recommendation/detail workflows.
 * Strictly returns active similar properties ordered by score descending.
 */
async function getSimilarProperties(
  propertyId,
  { limit = PROPERTY_SIMILARITY_CONFIG.TOP_K_SIMILAR } = {}
) {
  const sourceId = Number(propertyId);
  if (!Number.isInteger(sourceId) || sourceId <= 0) return [];
  const safeLimit = Math.max(
    1,
    Math.min(PROPERTY_SIMILARITY_CONFIG.TOP_K_SIMILAR, Math.floor(Number(limit) || 20))
  );

  const [rows] = await pool.query(
    `SELECT ps.similar_property_id,
            ps.similarity_score,
            ps.similarity_details_json,
            ps.algorithm_version,
            ps.calculated_at,
            p.title,
            p.price,
            p.currency_code,
            p.listing_type,
            p.rental_period,
            p.property_type_id,
            pt.name AS property_type_name,
            p.commercial_subtype,
            p.emirate,
            p.community,
            p.city,
            p.bedrooms,
            p.is_studio,
            p.built_up_area_sqft,
            p.plot_area_sqft,
            p.status
     FROM property_similarities ps
     JOIN properties p ON p.id = ps.similar_property_id
     LEFT JOIN property_types pt ON pt.id = p.property_type_id
     WHERE ps.source_property_id = ?
       AND p.status = 'active'
     ORDER BY ps.similarity_score DESC, ps.similar_property_id ASC
     LIMIT ?`,
    [sourceId, safeLimit]
  );

  return rows.map((r) => ({
    ...r,
    similarity_score: Number(r.similarity_score),
    similarity_details:
      typeof r.similarity_details_json === 'string'
        ? JSON.parse(r.similarity_details_json)
        : r.similarity_details_json,
  }));
}

module.exports = {
  loadPropertiesWithRelations,
  recalculateSimilaritiesForProperty,
  syncSimilaritiesOnPropertyChange,
  triggerSimilarityRefreshAfterWrite,
  captureAffectedPeersForDeletion,
  replenishPeersAfterPropertyDeletion,
  deletePropertyWithSimilarityCleanup,
  enqueuePeerSimilarityRefresh,
  flushPendingPeerRefreshes,
  backfillAllPropertySimilarities,
  getSimilarProperties,
};
