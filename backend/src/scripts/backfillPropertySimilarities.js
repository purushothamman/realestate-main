/**
 * CLI script for controlled, batched backfill of `property_similarities` (Phase 5).
 * Usage: node src/scripts/backfillPropertySimilarities.js
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const pool = require('../config/db');
const { backfillAllPropertySimilarities } = require('../services/propertySimilarityService');

async function run() {
  const startedAt = Date.now();
  console.log('[backfillPropertySimilarities] Starting batched similarity backfill...');
  const summary = await backfillAllPropertySimilarities();
  const durationMs = Date.now() - startedAt;

  console.log(`[backfillPropertySimilarities] Completed in ${durationMs}ms:`, summary);
  await pool.end();
  if (summary.failed > 0) {
    process.exit(1);
  }
}

run().catch(async (err) => {
  console.error('[backfillPropertySimilarities] Fatal error:', err);
  try {
    await pool.end();
  } catch {}
  process.exit(1);
});
