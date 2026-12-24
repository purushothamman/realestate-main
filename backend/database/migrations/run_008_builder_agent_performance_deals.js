/**
 * Idempotent runner for Migration 008: Builder Agent Performance & Deal Tracking (Phase 2).
 *
 * Applies safely to MySQL 8.0+ without modifying existing row values or fabricating deals:
 *   1. Extends `builder_agents` with lifecycle columns (`status`, `removed_at`, `removed_by`,
 *      `reactivated_at`, `updated_at`), indexes, and `fk_ba_removed_by`.
 *   2. Extends `property_agent_assignments` with assignment origin & history columns,
 *      replaces `UNIQUE KEY uq_property (property_id)` with active-only uniqueness via
 *      virtual generated column `active_property_id` (`uq_paa_active_property`), and adds
 *      indexes, foreign keys, and `chk_paa_end_state`.
 *   3. Creates `property_deals` for explicit deal attribution and multi-transaction history.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });
const pool = require('../../src/config/db');

const BUILDER_AGENTS_COLUMNS = [
  {
    name: 'status',
    ddl: "ADD COLUMN `status` ENUM('active','former') NOT NULL DEFAULT 'active' AFTER `agent_id`",
  },
  {
    name: 'removed_at',
    ddl: 'ADD COLUMN `removed_at` TIMESTAMP NULL DEFAULT NULL AFTER `hired_at`',
  },
  {
    name: 'removed_by',
    ddl: 'ADD COLUMN `removed_by` INT NULL DEFAULT NULL AFTER `removed_at`',
  },
  {
    name: 'reactivated_at',
    ddl: 'ADD COLUMN `reactivated_at` TIMESTAMP NULL DEFAULT NULL AFTER `removed_by`',
  },
  {
    name: 'updated_at',
    ddl: 'ADD COLUMN `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER `reactivated_at`',
  },
];

const BUILDER_AGENTS_INDEXES = [
  {
    name: 'idx_ba_builder_status',
    ddl: 'ADD INDEX `idx_ba_builder_status` (`builder_id`, `status`, `hired_at`)',
  },
  {
    name: 'idx_ba_agent_status',
    ddl: 'ADD INDEX `idx_ba_agent_status` (`agent_id`, `status`)',
  },
  {
    name: 'idx_ba_removed_by',
    ddl: 'ADD INDEX `idx_ba_removed_by` (`removed_by`)',
  },
];

const BUILDER_AGENTS_CONSTRAINTS = [
  {
    name: 'fk_ba_removed_by',
    ddl: 'ADD CONSTRAINT `fk_ba_removed_by` FOREIGN KEY (`removed_by`) REFERENCES `users` (`id`) ON DELETE SET NULL',
  },
];

const PAA_COLUMNS = [
  {
    name: 'assignment_origin',
    ddl: "ADD COLUMN `assignment_origin` ENUM('builder_assigned','agent_submission_approved') NOT NULL DEFAULT 'builder_assigned' AFTER `builder_id`",
  },
  {
    name: 'source_property_request_id',
    ddl: 'ADD COLUMN `source_property_request_id` INT NULL DEFAULT NULL AFTER `assignment_origin`',
  },
  {
    name: 'status',
    ddl: "ADD COLUMN `status` ENUM('active','ended') NOT NULL DEFAULT 'active' AFTER `source_property_request_id`",
  },
  {
    name: 'end_reason',
    ddl: "ADD COLUMN `end_reason` ENUM('unassigned','reassigned','agent_removed','property_closed','other') NULL DEFAULT NULL AFTER `status`",
  },
  {
    name: 'assigned_by',
    ddl: 'ADD COLUMN `assigned_by` INT NULL DEFAULT NULL AFTER `assigned_at`',
  },
  {
    name: 'ended_at',
    ddl: 'ADD COLUMN `ended_at` TIMESTAMP NULL DEFAULT NULL AFTER `assigned_by`',
  },
  {
    name: 'ended_by',
    ddl: 'ADD COLUMN `ended_by` INT NULL DEFAULT NULL AFTER `ended_at`',
  },
  {
    name: 'updated_at',
    ddl: 'ADD COLUMN `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER `ended_by`',
  },
  {
    name: 'active_property_id',
    ddl: "ADD COLUMN `active_property_id` INT GENERATED ALWAYS AS (IF(`status` = 'active', `property_id`, NULL)) VIRTUAL AFTER `updated_at`",
  },
];

const PAA_INDEXES = [
  {
    name: 'idx_paa_property_status',
    ddl: 'ADD INDEX `idx_paa_property_status` (`property_id`, `status`, `assigned_at`)',
  },
  {
    name: 'idx_paa_builder_agent_status',
    ddl: 'ADD INDEX `idx_paa_builder_agent_status` (`builder_id`, `agent_id`, `status`, `assigned_at`)',
  },
  {
    name: 'idx_paa_agent_status',
    ddl: 'ADD INDEX `idx_paa_agent_status` (`agent_id`, `status`)',
  },
  {
    name: 'idx_paa_source_request',
    ddl: 'ADD INDEX `idx_paa_source_request` (`source_property_request_id`)',
  },
  {
    name: 'idx_paa_assigned_by',
    ddl: 'ADD INDEX `idx_paa_assigned_by` (`assigned_by`)',
  },
  {
    name: 'idx_paa_ended_by',
    ddl: 'ADD INDEX `idx_paa_ended_by` (`ended_by`)',
  },
];

const PAA_CONSTRAINTS = [
  {
    name: 'fk_paa_source_request',
    ddl: 'ADD CONSTRAINT `fk_paa_source_request` FOREIGN KEY (`source_property_request_id`) REFERENCES `property_requests` (`id`) ON DELETE SET NULL',
  },
  {
    name: 'fk_paa_assigned_by',
    ddl: 'ADD CONSTRAINT `fk_paa_assigned_by` FOREIGN KEY (`assigned_by`) REFERENCES `users` (`id`) ON DELETE SET NULL',
  },
  {
    name: 'fk_paa_ended_by',
    ddl: 'ADD CONSTRAINT `fk_paa_ended_by` FOREIGN KEY (`ended_by`) REFERENCES `users` (`id`) ON DELETE SET NULL',
  },
  {
    name: 'chk_paa_end_state',
    ddl: "ADD CONSTRAINT `chk_paa_end_state` CHECK ((`status` = 'active' AND `ended_at` IS NULL) OR (`status` = 'ended'))",
  },
];

const CREATE_PROPERTY_DEALS_SQL = `
CREATE TABLE IF NOT EXISTS \`property_deals\` (
  \`id\` INT NOT NULL AUTO_INCREMENT,
  \`property_id\` INT NOT NULL,
  \`builder_id\` INT NOT NULL COMMENT 'users.id of the owning builder',
  \`attributed_to_role\` ENUM('builder','agent') NOT NULL COMMENT 'Explicit attribution; never inferred from properties.status',
  \`attributed_agent_id\` INT NULL DEFAULT NULL COMMENT 'users.id of credited agent; NULL when attributed_to_role = builder',
  \`assignment_id\` INT NULL DEFAULT NULL COMMENT 'Optional link to property_agent_assignments.id',
  \`inquiry_id\` INT NULL DEFAULT NULL COMMENT 'Optional link to inquiries.id when closed via inquiry chat',
  \`deal_type\` ENUM('sold','rented') NOT NULL,
  \`deal_status\` ENUM('closed','voided') NOT NULL DEFAULT 'closed',
  \`deal_price\` DECIMAL(14,2) NULL DEFAULT NULL,
  \`currency_code\` CHAR(3) NOT NULL DEFAULT 'AED',
  \`closed_by_user_id\` INT NULL DEFAULT NULL,
  \`closed_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  \`voided_at\` TIMESTAMP NULL DEFAULT NULL,
  \`voided_by_user_id\` INT NULL DEFAULT NULL,
  \`void_reason\` VARCHAR(255) NULL DEFAULT NULL,
  \`notes\` TEXT NULL,
  \`created_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  \`updated_at\` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`uq_pd_inquiry\` (\`inquiry_id\`),
  KEY \`idx_pd_builder_agent_status_type\` (\`builder_id\`, \`attributed_agent_id\`, \`deal_status\`, \`deal_type\`),
  KEY \`idx_pd_builder_role_status_closed\` (\`builder_id\`, \`attributed_to_role\`, \`deal_status\`, \`closed_at\`),
  KEY \`idx_pd_property_status_closed\` (\`property_id\`, \`deal_status\`, \`closed_at\`),
  KEY \`idx_pd_assignment\` (\`assignment_id\`),
  KEY \`idx_pd_closed_by\` (\`closed_by_user_id\`),
  KEY \`idx_pd_voided_by\` (\`voided_by_user_id\`),
  CONSTRAINT \`fk_pd_property\` FOREIGN KEY (\`property_id\`) REFERENCES \`properties\` (\`id\`) ON DELETE RESTRICT,
  CONSTRAINT \`fk_pd_builder\` FOREIGN KEY (\`builder_id\`) REFERENCES \`users\` (\`id\`) ON DELETE RESTRICT,
  CONSTRAINT \`fk_pd_attributed_agent\` FOREIGN KEY (\`attributed_agent_id\`) REFERENCES \`users\` (\`id\`) ON DELETE RESTRICT,
  CONSTRAINT \`fk_pd_assignment\` FOREIGN KEY (\`assignment_id\`) REFERENCES \`property_agent_assignments\` (\`id\`) ON DELETE SET NULL,
  CONSTRAINT \`fk_pd_inquiry\` FOREIGN KEY (\`inquiry_id\`) REFERENCES \`inquiries\` (\`id\`) ON DELETE SET NULL,
  CONSTRAINT \`fk_pd_closed_by\` FOREIGN KEY (\`closed_by_user_id\`) REFERENCES \`users\` (\`id\`) ON DELETE SET NULL,
  CONSTRAINT \`fk_pd_voided_by\` FOREIGN KEY (\`voided_by_user_id\`) REFERENCES \`users\` (\`id\`) ON DELETE SET NULL,
  CONSTRAINT \`chk_pd_attribution_consistency\` CHECK (
    (\`attributed_to_role\` = 'builder' AND \`attributed_agent_id\` IS NULL)
    OR (\`attributed_to_role\` = 'agent' AND \`attributed_agent_id\` IS NOT NULL)
  ),
  CONSTRAINT \`chk_pd_price_non_neg\` CHECK (\`deal_price\` IS NULL OR \`deal_price\` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`;

async function ensureColumn(connection, table, columnName, ddl) {
  const [rows] = await connection.query(
    `SELECT COLUMN_NAME
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [table, columnName]
  );
  if (rows.length === 0) {
    await connection.query(`ALTER TABLE \`${table}\` ${ddl}`);
    console.log(`[ADDED COLUMN] ${table}.${columnName}`);
  } else {
    console.log(`[SKIP COLUMN] ${table}.${columnName} already exists`);
  }
}

async function ensureIndex(connection, table, indexName, ddl) {
  const [rows] = await connection.query(
    `SELECT INDEX_NAME
     FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?`,
    [table, indexName]
  );
  if (rows.length === 0) {
    await connection.query(`ALTER TABLE \`${table}\` ${ddl}`);
    console.log(`[ADDED INDEX] ${table}.${indexName}`);
  } else {
    console.log(`[SKIP INDEX] ${table}.${indexName} already exists`);
  }
}

async function dropIndexIfExists(connection, table, indexName) {
  const [rows] = await connection.query(
    `SELECT INDEX_NAME
     FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?`,
    [table, indexName]
  );
  if (rows.length > 0) {
    await connection.query(`ALTER TABLE \`${table}\` DROP INDEX \`${indexName}\``);
    console.log(`[DROPPED INDEX] ${table}.${indexName}`);
  } else {
    console.log(`[SKIP DROP INDEX] ${table}.${indexName} does not exist`);
  }
}

async function ensureConstraint(connection, table, constraintName, ddl) {
  const [rows] = await connection.query(
    `SELECT CONSTRAINT_NAME
     FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND CONSTRAINT_NAME = ?`,
    [table, constraintName]
  );
  if (rows.length === 0) {
    await connection.query(`ALTER TABLE \`${table}\` ${ddl}`);
    console.log(`[ADDED CONSTRAINT] ${table}.${constraintName}`);
  } else {
    console.log(`[SKIP CONSTRAINT] ${table}.${constraintName} already exists`);
  }
}

async function printTableSummary(connection, tableName) {
  const [colRows] = await connection.query(
    `SELECT COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, EXTRA
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?
     ORDER BY ORDINAL_POSITION`,
    [tableName]
  );
  const [fkRows] = await connection.query(
    `SELECT kcu.CONSTRAINT_NAME, kcu.COLUMN_NAME, kcu.REFERENCED_TABLE_NAME, kcu.REFERENCED_COLUMN_NAME, rc.DELETE_RULE
     FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE kcu
     JOIN INFORMATION_SCHEMA.REFERENTIAL_CONSTRAINTS rc
       ON rc.CONSTRAINT_SCHEMA = kcu.TABLE_SCHEMA
      AND rc.TABLE_NAME = kcu.TABLE_NAME
      AND rc.CONSTRAINT_NAME = kcu.CONSTRAINT_NAME
     WHERE kcu.TABLE_SCHEMA = DATABASE()
       AND kcu.TABLE_NAME = ?
       AND kcu.REFERENCED_TABLE_NAME IS NOT NULL
     ORDER BY kcu.CONSTRAINT_NAME`,
    [tableName]
  );
  const [chkRows] = await connection.query(
    `SELECT tc.CONSTRAINT_NAME, cc.CHECK_CLAUSE
     FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS tc
     JOIN INFORMATION_SCHEMA.CHECK_CONSTRAINTS cc
       ON cc.CONSTRAINT_SCHEMA = tc.CONSTRAINT_SCHEMA
      AND cc.CONSTRAINT_NAME = tc.CONSTRAINT_NAME
     WHERE tc.TABLE_SCHEMA = DATABASE()
       AND tc.TABLE_NAME = ?
       AND tc.CONSTRAINT_TYPE = 'CHECK'
     ORDER BY tc.CONSTRAINT_NAME`,
    [tableName]
  );
  const [idxRows] = await connection.query(
    `SELECT INDEX_NAME, NON_UNIQUE, GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS COLS
     FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?
     GROUP BY INDEX_NAME, NON_UNIQUE
     ORDER BY INDEX_NAME`,
    [tableName]
  );

  console.log(`\n[VERIFIED] ${tableName}`);
  console.log(`  Columns (${colRows.length}): ${colRows.map((c) => c.COLUMN_NAME).join(', ')}`);
  console.log(`  Indexes (${idxRows.length}):`);
  for (const idx of idxRows) {
    console.log(`    - ${idx.INDEX_NAME} [${idx.NON_UNIQUE ? 'INDEX' : 'UNIQUE'}] (${idx.COLS})`);
  }
  console.log(`  Foreign Keys (${fkRows.length}):`);
  for (const fk of fkRows) {
    console.log(
      `    - ${fk.CONSTRAINT_NAME}: ${fk.COLUMN_NAME} -> ${fk.REFERENCED_TABLE_NAME}(${fk.REFERENCED_COLUMN_NAME}) ON DELETE ${fk.DELETE_RULE}`
    );
  }
  console.log(`  Check Constraints (${chkRows.length}):`);
  for (const chk of chkRows) {
    console.log(`    - ${chk.CONSTRAINT_NAME}: ${chk.CHECK_CLAUSE}`);
  }
}

async function runMigration() {
  const connection = await pool.getConnection();
  try {
    const [[meta]] = await connection.query(
      'SELECT DATABASE() AS db_name, VERSION() AS mysql_version'
    );
    console.log(`[PRE-FLIGHT] Database: ${meta.db_name} | MySQL: ${meta.mysql_version}`);

    // 1. Extend builder_agents
    for (const col of BUILDER_AGENTS_COLUMNS) {
      await ensureColumn(connection, 'builder_agents', col.name, col.ddl);
    }
    for (const idx of BUILDER_AGENTS_INDEXES) {
      await ensureIndex(connection, 'builder_agents', idx.name, idx.ddl);
    }
    for (const c of BUILDER_AGENTS_CONSTRAINTS) {
      await ensureConstraint(connection, 'builder_agents', c.name, c.ddl);
    }

    // 2. Extend property_agent_assignments
    for (const col of PAA_COLUMNS) {
      await ensureColumn(connection, 'property_agent_assignments', col.name, col.ddl);
    }
    // CRITICAL: Add supporting property_id index BEFORE dropping uq_property (fk_paa_property depends on it)
    for (const idx of PAA_INDEXES) {
      await ensureIndex(connection, 'property_agent_assignments', idx.name, idx.ddl);
    }
    await dropIndexIfExists(connection, 'property_agent_assignments', 'uq_property');
    await ensureIndex(
      connection,
      'property_agent_assignments',
      'uq_paa_active_property',
      'ADD UNIQUE INDEX `uq_paa_active_property` (`active_property_id`)'
    );
    for (const c of PAA_CONSTRAINTS) {
      await ensureConstraint(connection, 'property_agent_assignments', c.name, c.ddl);
    }

    // 3. Create property_deals
    const [existingDeals] = await connection.query(
      `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'property_deals'`
    );
    await connection.query(CREATE_PROPERTY_DEALS_SQL);
    if (existingDeals.length > 0) {
      console.log('[SKIP TABLE] property_deals already exists');
    } else {
      console.log('[CREATED TABLE] property_deals');
    }

    // 4. Print verified schema summaries
    for (const tableName of ['builder_agents', 'property_agent_assignments', 'property_deals']) {
      await printTableSummary(connection, tableName);
    }

    console.log('\n[DONE] Migration 008 completed successfully.');
  } finally {
    connection.release();
    await pool.end();
  }
}

runMigration().catch((err) => {
  console.error('[ERROR] Migration 008 failed:', err);
  process.exit(1);
});
