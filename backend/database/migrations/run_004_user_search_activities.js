/**
 * Idempotent runner for Migration 004: User Search & Filter Activity Tracking (Phase 3)
 * Creates `user_search_activities` table with appropriate FKs and indexes.
 * Non-destructive: leaves all existing tables, properties, and user preferences untouched.
 */
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });
const pool = require('../../src/config/db');

const TARGET_TABLE = 'user_search_activities';

async function runMigration() {
  const connection = await pool.getConnection();
  try {
    const [[meta]] = await connection.query(
      'SELECT DATABASE() AS db_name, VERSION() AS mysql_version'
    );
    console.log(`[PRE-FLIGHT] Database: ${meta.db_name} | MySQL: ${meta.mysql_version}`);

    const [existing] = await connection.query(
      `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
      [TARGET_TABLE]
    );
    const alreadyExists = existing.length > 0;

    const sqlPath = path.join(__dirname, '004_user_search_activities.sql');
    const rawSql = fs.readFileSync(sqlPath, 'utf8');
    const statements = rawSql
      .split(';')
      .map((s) =>
        s
          .split('\n')
          .filter((line) => !line.trim().startsWith('--'))
          .join('\n')
          .trim()
      )
      .filter((s) => s.length > 0 && !/^USE\s+/i.test(s));

    for (const stmt of statements) {
      await connection.query(stmt);
    }

    if (alreadyExists) {
      console.log(`[SKIP TABLE] ${TARGET_TABLE} already exists`);
    } else {
      console.log(`[CREATED TABLE] ${TARGET_TABLE}`);
    }

    const [fkRows] = await connection.query(
      `SELECT CONSTRAINT_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME
       FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = ?
         AND REFERENCED_TABLE_NAME IS NOT NULL
       ORDER BY CONSTRAINT_NAME`,
      [TARGET_TABLE]
    );

    const [idxRows] = await connection.query(
      `SELECT INDEX_NAME, NON_UNIQUE, GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS COLS
       FROM INFORMATION_SCHEMA.STATISTICS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?
       GROUP BY INDEX_NAME, NON_UNIQUE
       ORDER BY INDEX_NAME`,
      [TARGET_TABLE]
    );

    console.log(`[VERIFIED] Foreign keys (${fkRows.length}):`);
    for (const fk of fkRows) {
      console.log(`  - ${fk.CONSTRAINT_NAME}: ${fk.COLUMN_NAME} -> ${fk.REFERENCED_TABLE_NAME}(${fk.REFERENCED_COLUMN_NAME})`);
    }
    console.log(`[VERIFIED] Indexes (${idxRows.length}):`);
    for (const idx of idxRows) {
      console.log(`  - ${idx.INDEX_NAME} (${idx.COLS})`);
    }
    console.log('[DONE] Migration 004 completed successfully.');
  } finally {
    connection.release();
    await pool.end();
  }
}

runMigration().catch((err) => {
  console.error('[ERROR] Migration 004 failed:', err);
  process.exit(1);
});
