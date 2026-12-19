/**
 * Idempotent runner for Migration 003: User Explicit Preferences (Phase 1)
 * Creates 6 normalized tables for explicit user preferences with Must-Have vs Preferred priorities:
 * - user_preferences
 * - user_preference_locations
 * - user_preference_property_types
 * - user_preference_bedrooms
 * - user_preference_features
 * - user_preference_views
 * Non-destructive: leaves all existing tables and legacy INR records untouched.
 */
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });
const pool = require('../../src/config/db');

const EXPECTED_TABLES = [
  'user_preferences',
  'user_preference_locations',
  'user_preference_property_types',
  'user_preference_bedrooms',
  'user_preference_features',
  'user_preference_views',
];

async function runMigration() {
  const connection = await pool.getConnection();
  try {
    const [[meta]] = await connection.query(
      'SELECT DATABASE() AS db_name, VERSION() AS mysql_version'
    );
    console.log(`[PRE-FLIGHT] Database: ${meta.db_name} | MySQL: ${meta.mysql_version}`);

    // Snapshot existing tables before DDL
    const [existingRows] = await connection.query(
      `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN (?)`,
      [EXPECTED_TABLES]
    );
    const existingSet = new Set(existingRows.map((r) => r.TABLE_NAME));

    const sqlPath = path.join(__dirname, '003_user_preferences.sql');
    const rawSql = fs.readFileSync(sqlPath, 'utf8');

    // Execute individual CREATE TABLE statements cleanly (skip USE / comments)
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
      const match = stmt.match(/CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+`?(\w+)`?/i);
      const tableName = match ? match[1] : 'unknown';
      await connection.query(stmt);
      if (existingSet.has(tableName)) {
        console.log(`[SKIP TABLE] ${tableName} already exists`);
      } else {
        console.log(`[CREATED TABLE] ${tableName}`);
      }
    }

    // Verify all tables, FKs, and indexes exist
    const [afterRows] = await connection.query(
      `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN (?) ORDER BY TABLE_NAME`,
      [EXPECTED_TABLES]
    );
    const found = afterRows.map((r) => r.TABLE_NAME);
    const missing = EXPECTED_TABLES.filter((t) => !found.includes(t));
    if (missing.length > 0) {
      throw new Error(`Migration incomplete, missing tables: ${missing.join(', ')}`);
    }

    const [fkRows] = await connection.query(
      `SELECT TABLE_NAME, CONSTRAINT_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME
       FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME IN (?)
         AND REFERENCED_TABLE_NAME IS NOT NULL
       ORDER BY TABLE_NAME, CONSTRAINT_NAME`,
      [EXPECTED_TABLES]
    );

    const [idxRows] = await connection.query(
      `SELECT TABLE_NAME, INDEX_NAME, NON_UNIQUE, GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS COLS
       FROM INFORMATION_SCHEMA.STATISTICS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN (?)
       GROUP BY TABLE_NAME, INDEX_NAME, NON_UNIQUE
       ORDER BY TABLE_NAME, INDEX_NAME`,
      [EXPECTED_TABLES]
    );

    console.log(`[VERIFIED] ${found.length}/6 tables present: ${found.join(', ')}`);
    console.log(`[VERIFIED] ${fkRows.length} foreign keys configured:`);
    for (const fk of fkRows) {
      console.log(`  - ${fk.TABLE_NAME}.${fk.CONSTRAINT_NAME} -> ${fk.REFERENCED_TABLE_NAME}(${fk.REFERENCED_COLUMN_NAME})`);
    }
    console.log(`[VERIFIED] ${idxRows.length} indexes configured.`);
    console.log('[DONE] Migration 003 completed successfully.');
  } finally {
    connection.release();
    await pool.end();
  }
}

runMigration().catch((err) => {
  console.error('[ERROR] Migration 003 failed:', err);
  process.exit(1);
});
