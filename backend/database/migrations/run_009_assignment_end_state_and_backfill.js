/**
 * Idempotent runner for Migration 009:
 *   1. Tightens `chk_paa_end_state` so `status = 'ended'` requires `ended_at IS NOT NULL`.
 *   2. Adds `UNIQUE KEY uq_paa_source_request (source_property_request_id)` and drops the
 *      redundant non-unique `idx_paa_source_request`.
 *   3. Runs a verified, repeatable historical backfill of `property_requests` (`status = 'approved'`)
 *      into `property_agent_assignments` with `assignment_origin = 'agent_submission_approved'`.
 *
 * Exports `backfillApprovedPropertyRequests` for automated verification tests.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });
const pool = require('../../src/config/db');

async function ensureEndedAtCheckConstraint(connection) {
  const [chkRows] = await connection.query(
    `SELECT tc.CONSTRAINT_NAME, cc.CHECK_CLAUSE
     FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS tc
     JOIN INFORMATION_SCHEMA.CHECK_CONSTRAINTS cc
       ON cc.CONSTRAINT_SCHEMA = tc.CONSTRAINT_SCHEMA
      AND cc.CONSTRAINT_NAME = tc.CONSTRAINT_NAME
     WHERE tc.TABLE_SCHEMA = DATABASE()
       AND tc.TABLE_NAME = 'property_agent_assignments'
       AND tc.CONSTRAINT_TYPE = 'CHECK'
       AND tc.CONSTRAINT_NAME = 'chk_paa_end_state'`
  );

  const existingClause = chkRows[0]?.CHECK_CLAUSE || '';
  const normalizedClause = existingClause.toLowerCase().replace(/\\'/g, "'").replace(/\s+/g, ' ');
  const alreadyStrict =
    normalizedClause.includes("'ended'") &&
    normalizedClause.includes('ended_at') &&
    normalizedClause.includes('is not null');

  if (alreadyStrict) {
    console.log('[SKIP CONSTRAINT] chk_paa_end_state already enforces ended_at IS NOT NULL');
    return { updated: false };
  }

  const [normRes] = await connection.query(
    `UPDATE \`property_agent_assignments\`
     SET \`ended_at\` = COALESCE(\`updated_at\`, \`assigned_at\`, CURRENT_TIMESTAMP)
     WHERE \`status\` = 'ended' AND \`ended_at\` IS NULL`
  );
  if (normRes.affectedRows > 0) {
    console.log(`[NORMALIZED] Backfilled ended_at on ${normRes.affectedRows} existing ended row(s)`);
  }

  if (chkRows.length > 0) {
    await connection.query(
      'ALTER TABLE `property_agent_assignments` DROP CHECK `chk_paa_end_state`'
    );
  }
  await connection.query(
    `ALTER TABLE \`property_agent_assignments\`
     ADD CONSTRAINT \`chk_paa_end_state\` CHECK (
       (\`status\` = 'active' AND \`ended_at\` IS NULL)
       OR (\`status\` = 'ended' AND \`ended_at\` IS NOT NULL)
     )`
  );
  console.log('[UPDATED CONSTRAINT] property_agent_assignments.chk_paa_end_state -> ended requires ended_at IS NOT NULL');
  return { updated: true };
}

async function ensureUniqueSourceRequestIndex(connection) {
  const [uqRows] = await connection.query(
    `SELECT INDEX_NAME
     FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'property_agent_assignments'
       AND INDEX_NAME = 'uq_paa_source_request'
       AND NON_UNIQUE = 0`
  );

  if (uqRows.length > 0) {
    console.log('[SKIP INDEX] uq_paa_source_request already exists');
  } else {
    await connection.query(
      'ALTER TABLE `property_agent_assignments` ADD UNIQUE INDEX `uq_paa_source_request` (`source_property_request_id`)'
    );
    console.log('[ADDED INDEX] property_agent_assignments.uq_paa_source_request');
  }

  // Drop redundant non-unique index ONLY after uq_paa_source_request exists
  const [oldIdxRows] = await connection.query(
    `SELECT INDEX_NAME
     FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'property_agent_assignments'
       AND INDEX_NAME = 'idx_paa_source_request'`
  );
  if (oldIdxRows.length > 0) {
    await connection.query(
      'ALTER TABLE `property_agent_assignments` DROP INDEX `idx_paa_source_request`'
    );
    console.log('[DROPPED INDEX] property_agent_assignments.idx_paa_source_request (replaced by uq_paa_source_request)');
  }
}

/**
 * Verifies and idempotently backfills approved agent-submitted `property_requests`
 * into `property_agent_assignments`.
 * Never creates deal records and never alters `properties.status`.
 */
async function backfillApprovedPropertyRequests(connection, { requestIds = null } = {}) {
  const hasFilter = Array.isArray(requestIds) && requestIds.length > 0;
  const params = [];
  let whereExtra = '';
  if (hasFilter) {
    whereExtra = ' AND pr.id IN (?)';
    params.push(requestIds);
  }

  const [rows] = await connection.query(
    `SELECT
       pr.id AS request_id,
       pr.property_id,
       pr.agent_id,
       pr.builder_id,
       pr.status AS request_status,
       pr.responded_at,
       pr.created_at,
       p.id AS prop_exists_id,
       p.uploaded_by AS prop_uploaded_by,
       p.status AS prop_status,
       ua.id AS agent_exists_id,
       ua.role AS agent_role,
       ub.id AS builder_exists_id,
       ub.role AS builder_role,
       ba.status AS builder_agent_status,
       paa_req.id AS existing_by_request_id,
       paa_act.id AS existing_active_id,
       paa_act.agent_id AS existing_active_agent_id,
       paa_act.source_property_request_id AS existing_active_request_id
     FROM \`property_requests\` pr
     LEFT JOIN \`properties\` p ON p.id = pr.property_id
     LEFT JOIN \`users\` ua ON ua.id = pr.agent_id
     LEFT JOIN \`users\` ub ON ub.id = pr.builder_id
     LEFT JOIN \`builder_agents\` ba ON ba.builder_id = pr.builder_id AND ba.agent_id = pr.agent_id
     LEFT JOIN \`property_agent_assignments\` paa_req ON paa_req.source_property_request_id = pr.id
     LEFT JOIN \`property_agent_assignments\` paa_act ON paa_act.property_id = pr.property_id AND paa_act.status = 'active'
     WHERE pr.status = 'approved'${whereExtra}
     ORDER BY pr.id ASC`,
    params
  );

  let eligible = 0;
  let inserted = 0;
  let skipped = 0;
  const insertedIds = [];
  const skippedIds = [];
  const excluded = [];

  for (const r of rows) {
    const reqId = Number(r.request_id);

    // Idempotent skip if already linked by source_property_request_id
    if (r.existing_by_request_id) {
      skipped += 1;
      skippedIds.push(reqId);
      continue;
    }

    const exclude = (reason) => {
      excluded.push({
        requestId: reqId,
        propertyId: r.property_id ?? null,
        agentId: r.agent_id ?? null,
        builderId: r.builder_id ?? null,
        reason,
      });
    };

    if (!r.property_id || !r.agent_id || !r.builder_id) {
      exclude('missing_required_ids');
      continue;
    }
    if (!r.prop_exists_id) {
      exclude('property_not_found');
      continue;
    }
    if (!r.agent_exists_id || r.agent_role !== 'agent') {
      exclude('invalid_agent');
      continue;
    }
    if (!r.builder_exists_id || r.builder_role !== 'builder') {
      exclude('invalid_builder');
      continue;
    }
    if (Number(r.agent_id) === Number(r.builder_id)) {
      exclude('same_agent_and_builder');
      continue;
    }
    if (Number(r.prop_uploaded_by) !== Number(r.builder_id)) {
      exclude('property_owner_mismatch');
      continue;
    }
    if (r.existing_active_id) {
      exclude('active_assignment_conflict');
      continue;
    }

    eligible += 1;
    const assignedAt = r.responded_at || r.created_at || new Date();

    const [ins] = await connection.query(
      `INSERT IGNORE INTO \`property_agent_assignments\`
       (\`property_id\`, \`agent_id\`, \`builder_id\`, \`assignment_origin\`, \`source_property_request_id\`, \`status\`, \`assigned_at\`, \`assigned_by\`)
       VALUES (?, ?, ?, 'agent_submission_approved', ?, 'active', ?, ?)`,
      [r.property_id, r.agent_id, r.builder_id, reqId, assignedAt, r.builder_id]
    );

    if (ins.affectedRows > 0) {
      inserted += 1;
      insertedIds.push(reqId);
    } else {
      skipped += 1;
      skippedIds.push(reqId);
    }
  }

  return {
    totalApprovedScanned: rows.length,
    eligible,
    inserted,
    skipped,
    excludedCount: excluded.length,
    excluded,
    insertedIds,
    skippedIds,
  };
}

async function runMigration() {
  const connection = await pool.getConnection();
  try {
    const [[meta]] = await connection.query(
      'SELECT DATABASE() AS db_name, VERSION() AS mysql_version'
    );
    console.log(`[PRE-FLIGHT] Database: ${meta.db_name} | MySQL: ${meta.mysql_version}`);

    await ensureEndedAtCheckConstraint(connection);
    await ensureUniqueSourceRequestIndex(connection);

    const summary = await backfillApprovedPropertyRequests(connection);
    console.log('\n[BACKFILL SUMMARY]');
    console.log(`  Approved requests scanned: ${summary.totalApprovedScanned}`);
    console.log(`  Eligible:                  ${summary.eligible}`);
    console.log(`  Inserted:                  ${summary.inserted}`);
    console.log(`  Skipped (already present): ${summary.skipped}`);
    console.log(`  Excluded (ambiguous):      ${summary.excludedCount}`);
    if (summary.excluded.length > 0) {
      console.log('  Excluded details:');
      for (const ex of summary.excluded) {
        console.log(`    - pr#${ex.requestId} (prop#${ex.propertyId}, agent#${ex.agentId}, builder#${ex.builderId}): ${ex.reason}`);
      }
    }

    const [[paaTotal]] = await connection.query(
      'SELECT COUNT(*) AS total FROM `property_agent_assignments`'
    );
    const [[dealTotal]] = await connection.query(
      'SELECT COUNT(*) AS total FROM `property_deals`'
    );
    console.log(`\n[VERIFIED] property_agent_assignments=${paaTotal.total}, property_deals=${dealTotal.total}`);
    console.log('[DONE] Migration 009 completed successfully.');
  } finally {
    connection.release();
    await pool.end();
  }
}

if (require.main === module) {
  runMigration().catch((err) => {
    console.error('[ERROR] Migration 009 failed:', err);
    process.exit(1);
  });
}

module.exports = {
  ensureEndedAtCheckConstraint,
  ensureUniqueSourceRequestIndex,
  backfillApprovedPropertyRequests,
};
