/**
 * Periodic Interest Profile Refresh Scheduler (Phase 4 completion).
 *
 * Lightweight, dependency-free background scheduler using Node.js timers
 * (`setTimeout` + `setInterval` with `.unref()`) so it never blocks server
 * startup, normal API traffic, or clean process shutdown.
 *
 * Execution & Concurrency Behaviour:
 *   - Uses `BEHAVIOUR_ANALYSIS_CONFIG.PERIODIC_REFRESH_HOURS` (24h) via
 *     `refreshStaleUserProfiles()` to refresh profiles that are marked stale
 *     (`is_stale = 1`), never calculated (`last_calculated_at IS NULL`), or
 *     older than 24 hours (decay refresh even with no new user activity).
 *   - In-process guard (`isRunning`) prevents overlapping ticks within the
 *     same Node.js instance.
 *   - Non-blocking MySQL advisory lock (`GET_LOCK(SCHEDULER_LOCK_NAME, 0)`)
 *     prevents duplicate batch runs across multiple backend instances sharing
 *     the same MySQL database (always released in `finally` before returning
 *     the pooled connection).
 *   - Per-user advisory locking and transactional writes inside
 *     `recalculateUserInterests()` remain fully intact.
 */

const pool = require('../config/db');
const { BEHAVIOUR_ANALYSIS_CONFIG } = require('../utils/behaviourAnalysisConfig');
const { refreshStaleUserProfiles } = require('../services/behaviourAnalysisService');

function parsePositiveIntEnv(raw, fallback) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
}

function createInterestRefreshScheduler({
  intervalMs = parsePositiveIntEnv(
    process.env.INTEREST_REFRESH_INTERVAL_MS,
    BEHAVIOUR_ANALYSIS_CONFIG.SCHEDULER_INTERVAL_MS
  ),
  initialDelayMs = parsePositiveIntEnv(
    process.env.INTEREST_REFRESH_INITIAL_DELAY_MS,
    BEHAVIOUR_ANALYSIS_CONFIG.SCHEDULER_INITIAL_DELAY_MS
  ),
  batchSize = parsePositiveIntEnv(
    process.env.INTEREST_REFRESH_BATCH_SIZE,
    BEHAVIOUR_ANALYSIS_CONFIG.SCHEDULER_BATCH_SIZE
  ),
  maxProfiles = parsePositiveIntEnv(
    process.env.INTEREST_REFRESH_MAX_PER_RUN,
    BEHAVIOUR_ANALYSIS_CONFIG.SCHEDULER_MAX_PROFILES_PER_RUN
  ),
  lockName = BEHAVIOUR_ANALYSIS_CONFIG.SCHEDULER_LOCK_NAME,
  refreshFn = refreshStaleUserProfiles,
  logger = console,
} = {}) {
  let isRunning = false;
  let started = false;
  let initialTimer = null;
  let intervalTimer = null;
  let runCount = 0;

  async function runOnce({ now = new Date(), trigger = 'scheduled' } = {}) {
    if (isRunning) {
      logger.log(
        `[interestRefreshScheduler] Skipping overlapping ${trigger} run — previous refresh still in progress.`
      );
      return {
        skipped: true,
        reason: 'already_running_in_process',
        processed: 0,
        succeeded: 0,
        failed: 0,
        results: [],
      };
    }

    isRunning = true;
    const startedAt = Date.now();
    let connection = null;
    let lockAcquired = false;

    try {
      connection = await pool.getConnection();
      const [[lockRow]] = await connection.query('SELECT GET_LOCK(?, 0) AS acquired', [lockName]);
      lockAcquired = Number(lockRow?.acquired) === 1;

      if (!lockAcquired) {
        logger.log(
          `[interestRefreshScheduler] Skipping ${trigger} run — another instance holds lock "${lockName}".`
        );
        return {
          skipped: true,
          reason: 'locked_by_another_instance',
          processed: 0,
          succeeded: 0,
          failed: 0,
          results: [],
        };
      }

      runCount += 1;
      logger.log(
        `[interestRefreshScheduler] Starting ${trigger} refresh #${runCount} ` +
          `(refreshWindow=${BEHAVIOUR_ANALYSIS_CONFIG.PERIODIC_REFRESH_HOURS}h, batchSize=${batchSize}, maxProfiles=${maxProfiles})`
      );

      const results = await refreshFn({
        batchSize,
        maxProfiles,
        now,
      });

      const succeeded = results.filter((r) => r.success).length;
      const failed = results.length - succeeded;
      const durationMs = Date.now() - startedAt;

      logger.log(
        `[interestRefreshScheduler] Completed ${trigger} refresh #${runCount} in ${durationMs}ms — ` +
          `processed=${results.length}, succeeded=${succeeded}, failed=${failed}`
      );

      return {
        skipped: false,
        processed: results.length,
        succeeded,
        failed,
        durationMs,
        results,
      };
    } catch (err) {
      const durationMs = Date.now() - startedAt;
      logger.error(
        `[interestRefreshScheduler] ${trigger} refresh failed after ${durationMs}ms:`,
        err.message
      );
      return {
        skipped: false,
        error: err.message,
        processed: 0,
        succeeded: 0,
        failed: 0,
        durationMs,
        results: [],
      };
    } finally {
      if (connection) {
        if (lockAcquired) {
          try {
            await connection.query('SELECT RELEASE_LOCK(?)', [lockName]);
          } catch (unlockErr) {
            logger.warn(
              `[interestRefreshScheduler] Failed to release lock "${lockName}":`,
              unlockErr.message
            );
          }
        }
        connection.release();
      }
      isRunning = false;
    }
  }

  function start() {
    if (started) return;
    if (String(process.env.INTEREST_REFRESH_ENABLED || 'true').toLowerCase() === 'false') {
      logger.log('[interestRefreshScheduler] Disabled via INTEREST_REFRESH_ENABLED=false.');
      return;
    }

    started = true;
    logger.log(
      `[interestRefreshScheduler] Scheduled periodic interest refresh ` +
        `(initialDelayMs=${initialDelayMs}, intervalMs=${intervalMs}, refreshHours=${BEHAVIOUR_ANALYSIS_CONFIG.PERIODIC_REFRESH_HOURS}, batchSize=${batchSize}, maxProfiles=${maxProfiles})`
    );

    initialTimer = setTimeout(() => {
      initialTimer = null;
      runOnce({ trigger: 'startup_deferred' }).catch((err) => {
        logger.error('[interestRefreshScheduler] Unhandled startup_deferred error:', err.message);
      });

      if (!started) return;
      intervalTimer = setInterval(() => {
        runOnce({ trigger: 'periodic' }).catch((err) => {
          logger.error('[interestRefreshScheduler] Unhandled periodic error:', err.message);
        });
      }, intervalMs);

      if (typeof intervalTimer.unref === 'function') {
        intervalTimer.unref();
      }
    }, initialDelayMs);

    if (typeof initialTimer.unref === 'function') {
      initialTimer.unref();
    }
  }

  function stop() {
    started = false;
    if (initialTimer) {
      clearTimeout(initialTimer);
      initialTimer = null;
    }
    if (intervalTimer) {
      clearInterval(intervalTimer);
      intervalTimer = null;
    }
    logger.log('[interestRefreshScheduler] Stopped.');
  }

  function getStatus() {
    return {
      started,
      isRunning,
      runCount,
      intervalMs,
      initialDelayMs,
      batchSize,
      maxProfiles,
      periodicRefreshHours: BEHAVIOUR_ANALYSIS_CONFIG.PERIODIC_REFRESH_HOURS,
      lockName,
    };
  }

  return {
    start,
    stop,
    runOnce,
    getStatus,
  };
}

const defaultInterestRefreshScheduler = createInterestRefreshScheduler();

module.exports = {
  createInterestRefreshScheduler,
  defaultInterestRefreshScheduler,
};
