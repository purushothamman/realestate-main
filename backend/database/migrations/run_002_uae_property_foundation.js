/**
 * Idempotent runner for Migration 002: UAE Property Data Foundation
 * - Adds 18 UAE columns to `properties` (non-destructive, preserving all legacy columns).
 * - Extends `properties.status` enum to include 'rented'.
 * - Tags the 14 audited legacy Indian/test rows with `currency_code = 'INR'` without modifying prices or other fields.
 * - Creates and seeds `property_view_options` and `property_view_mappings` (leaving `property_views` untouched).
 * - Adds UAE search/filter indexes after checking `INFORMATION_SCHEMA.STATISTICS`.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });
const pool = require('../../src/config/db');

const LEGACY_INR_PROPERTY_IDS = [50, 51, 52, 53, 54, 55, 56, 57, 63, 64, 65, 66, 67, 72];

const COLUMNS_TO_ADD = [
  // Currency and rental
  {
    name: 'currency_code',
    ddl: "ADD COLUMN `currency_code` CHAR(3) NOT NULL DEFAULT 'AED' AFTER `price`",
  },
  {
    name: 'rental_period',
    ddl: "ADD COLUMN `rental_period` ENUM('monthly','yearly') DEFAULT NULL AFTER `listing_type`",
  },
  {
    name: 'security_deposit_aed',
    ddl: 'ADD COLUMN `security_deposit_aed` DECIMAL(12,2) DEFAULT NULL AFTER `rental_period`',
  },
  {
    name: 'number_of_cheques',
    ddl: 'ADD COLUMN `number_of_cheques` SMALLINT UNSIGNED DEFAULT NULL AFTER `security_deposit_aed`',
  },
  {
    name: 'agency_fee_aed',
    ddl: 'ADD COLUMN `agency_fee_aed` DECIMAL(12,2) DEFAULT NULL AFTER `number_of_cheques`',
  },
  // Residential
  {
    name: 'is_studio',
    ddl: 'ADD COLUMN `is_studio` TINYINT(1) DEFAULT NULL AFTER `bedrooms`',
  },
  {
    name: 'maids_room',
    ddl: 'ADD COLUMN `maids_room` TINYINT(1) DEFAULT NULL AFTER `is_studio`',
  },
  // UAE location
  {
    name: 'emirate',
    ddl: "ADD COLUMN `emirate` ENUM('abu_dhabi','dubai','sharjah','ajman','umm_al_quwain','ras_al_khaimah','fujairah') DEFAULT NULL AFTER `address`",
  },
  {
    name: 'community',
    ddl: 'ADD COLUMN `community` VARCHAR(150) DEFAULT NULL AFTER `emirate`',
  },
  {
    name: 'building_name',
    ddl: 'ADD COLUMN `building_name` VARCHAR(150) DEFAULT NULL AFTER `community`',
  },
  {
    name: 'makani_number',
    ddl: 'ADD COLUMN `makani_number` VARCHAR(20) DEFAULT NULL AFTER `building_name`',
  },
  // Completion and off-plan
  {
    name: 'completion_status',
    ddl: "ADD COLUMN `completion_status` ENUM('ready','off_plan') DEFAULT NULL AFTER `possession_status`",
  },
  {
    name: 'handover_date',
    ddl: 'ADD COLUMN `handover_date` VARCHAR(20) DEFAULT NULL AFTER `completion_status`',
  },
  {
    name: 'payment_plan',
    ddl: 'ADD COLUMN `payment_plan` VARCHAR(100) DEFAULT NULL AFTER `handover_date`',
  },
  // Ownership and compliance
  {
    name: 'ownership_type',
    ddl: "ADD COLUMN `ownership_type` ENUM('freehold','leasehold') DEFAULT NULL AFTER `payment_plan`",
  },
  {
    name: 'rera_permit_number',
    ddl: 'ADD COLUMN `rera_permit_number` VARCHAR(60) DEFAULT NULL AFTER `ownership_type`',
  },
  {
    name: 'trakheesi_qr_url',
    ddl: 'ADD COLUMN `trakheesi_qr_url` VARCHAR(500) DEFAULT NULL AFTER `rera_permit_number`',
  },
  // Service charge
  {
    name: 'service_charge_aed_per_sqft_year',
    ddl: 'ADD COLUMN `service_charge_aed_per_sqft_year` DECIMAL(12,2) DEFAULT NULL AFTER `trakheesi_qr_url`',
  },
];

const INDEXES_TO_ADD = [
  {
    table: 'properties',
    name: 'idx_prop_emirate_listing',
    ddl: 'ADD INDEX `idx_prop_emirate_listing` (`emirate`, `listing_type`, `status`)',
  },
  {
    table: 'properties',
    name: 'idx_prop_emirate_community_listing',
    ddl: 'ADD INDEX `idx_prop_emirate_community_listing` (`emirate`, `community`, `listing_type`)',
  },
  {
    table: 'properties',
    name: 'idx_prop_completion_ownership',
    ddl: 'ADD INDEX `idx_prop_completion_ownership` (`completion_status`, `ownership_type`)',
  },
  {
    table: 'properties',
    name: 'idx_prop_studio_bedrooms',
    ddl: 'ADD INDEX `idx_prop_studio_bedrooms` (`property_type_id`, `is_studio`, `bedrooms`)',
  },
];

const SEED_VIEW_OPTIONS = [
  ['sea_view', 'Sea View'],
  ['burj_khalifa_view', 'Burj Khalifa View'],
  ['marina_view', 'Marina View'],
  ['golf_course_view', 'Golf Course View'],
  ['community_view', 'Community View'],
  ['street_view', 'Street View'],
  ['city_skyline_view', 'City Skyline View'],
  ['pool_view', 'Pool View'],
  ['park_view', 'Park View'],
  ['canal_view', 'Canal View'],
];

async function runMigration() {
  const connection = await pool.getConnection();
  try {
    const [[meta]] = await connection.query(
      'SELECT DATABASE() AS db_name, VERSION() AS mysql_version'
    );
    console.log(`[PRE-FLIGHT] Database: ${meta.db_name} | MySQL: ${meta.mysql_version}`);

    // 1. Add missing columns to `properties`
    const [existingCols] = await connection.query(
      `SELECT COLUMN_NAME, COLUMN_TYPE
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'properties'`
    );
    const colMap = new Map(existingCols.map((r) => [r.COLUMN_NAME, r.COLUMN_TYPE]));

    for (const col of COLUMNS_TO_ADD) {
      if (!colMap.has(col.name)) {
        await connection.query(`ALTER TABLE \`properties\` ${col.ddl}`);
        console.log(`[ADDED COLUMN] properties.${col.name}`);
      } else {
        console.log(`[SKIP COLUMN] properties.${col.name} already exists`);
      }
    }

    // 2. Extend `properties.status` enum to include 'rented'
    const currentStatusType = colMap.get('status') || '';
    if (!currentStatusType.includes("'rented'")) {
      await connection.query(
        "ALTER TABLE `properties` MODIFY COLUMN `status` ENUM('active','blocked','sold','rented') DEFAULT 'active'"
      );
      console.log("[UPDATED ENUM] properties.status -> enum('active','blocked','sold','rented')");
    } else {
      console.log('[SKIP ENUM] properties.status already includes rented');
    }

    // 3. Tag the 14 audited legacy Indian/test listings with currency_code = 'INR'
    const [legacyUpd] = await connection.query(
      `UPDATE \`properties\`
       SET \`currency_code\` = 'INR'
       WHERE \`id\` IN (?)
         AND \`emirate\` IS NULL
         AND \`currency_code\` = 'AED'`,
      [LEGACY_INR_PROPERTY_IDS]
    );
    console.log(`[LEGACY CURRENCY] Tagged ${legacyUpd.affectedRows} legacy row(s) as INR`);

    // 4. Create `property_view_options` (never touches `property_views`)
    await connection.query(
      `CREATE TABLE IF NOT EXISTS \`property_view_options\` (
         \`id\` INT NOT NULL AUTO_INCREMENT,
         \`slug\` VARCHAR(60) NOT NULL,
         \`label\` VARCHAR(100) NOT NULL,
         \`is_active\` TINYINT(1) NOT NULL DEFAULT 1,
         PRIMARY KEY (\`id\`),
         UNIQUE KEY \`uq_view_option_slug\` (\`slug\`)
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`
    );
    console.log('[ENSURED TABLE] property_view_options');

    // Seed view options idempotently
    let seededCount = 0;
    for (const [slug, label] of SEED_VIEW_OPTIONS) {
      const [ins] = await connection.query(
        'INSERT IGNORE INTO `property_view_options` (`slug`, `label`, `is_active`) VALUES (?, ?, 1)',
        [slug, label]
      );
      seededCount += ins.affectedRows;
    }
    console.log(`[SEEDED VIEW OPTIONS] Inserted ${seededCount} new option(s)`);

    // 5. Create `property_view_mappings`
    await connection.query(
      `CREATE TABLE IF NOT EXISTS \`property_view_mappings\` (
         \`property_id\` INT NOT NULL,
         \`view_option_id\` INT NOT NULL,
         PRIMARY KEY (\`property_id\`, \`view_option_id\`),
         KEY \`idx_pvm_view_option\` (\`view_option_id\`),
         CONSTRAINT \`fk_pvm_property\` FOREIGN KEY (\`property_id\`) REFERENCES \`properties\` (\`id\`) ON DELETE CASCADE,
         CONSTRAINT \`fk_pvm_view_option\` FOREIGN KEY (\`view_option_id\`) REFERENCES \`property_view_options\` (\`id\`) ON DELETE CASCADE
       ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci`
    );
    console.log('[ENSURED TABLE] property_view_mappings');

    // 6. Add UAE indexes (only if not already present)
    for (const idx of INDEXES_TO_ADD) {
      const [idxRows] = await connection.query(
        `SELECT INDEX_NAME
         FROM INFORMATION_SCHEMA.STATISTICS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?`,
        [idx.table, idx.name]
      );
      if (!idxRows || idxRows.length === 0) {
        await connection.query(`ALTER TABLE \`${idx.table}\` ${idx.ddl}`);
        console.log(`[ADDED INDEX] ${idx.table}.${idx.name}`);
      } else {
        console.log(`[SKIP INDEX] ${idx.table}.${idx.name} already exists`);
      }
    }

    console.log('Migration 002 completed successfully.');
  } finally {
    connection.release();
    await pool.end();
  }
}

runMigration().catch((err) => {
  console.error('Migration 002 failed:', err);
  process.exit(1);
});
