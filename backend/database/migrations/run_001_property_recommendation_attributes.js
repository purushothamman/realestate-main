/**
 * Idempotent runner for Migration 001: Property Data Foundation
 * Safely adds the 12 nullable property specification columns, search/recommendation indexes,
 * and the (property_id, feature_name) unique key (only if no duplicate feature pairs exist).
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });
const pool = require('../../src/config/db');

const COLUMNS_TO_ADD = [
  {
    name: 'carpet_area_sqft',
    ddl: 'ADD COLUMN `carpet_area_sqft` INT DEFAULT NULL AFTER `area_sqft`',
  },
  {
    name: 'built_up_area_sqft',
    ddl: 'ADD COLUMN `built_up_area_sqft` INT DEFAULT NULL AFTER `carpet_area_sqft`',
  },
  {
    name: 'plot_area_sqft',
    ddl: 'ADD COLUMN `plot_area_sqft` INT DEFAULT NULL AFTER `built_up_area_sqft`',
  },
  {
    name: 'balconies',
    ddl: 'ADD COLUMN `balconies` INT DEFAULT NULL AFTER `bathrooms`',
  },
  {
    name: 'furnishing_status',
    ddl: "ADD COLUMN `furnishing_status` ENUM('unfurnished','semi_furnished','furnished','bare_shell','warm_shell') DEFAULT NULL AFTER `balconies`",
  },
  {
    name: 'year_built',
    ddl: 'ADD COLUMN `year_built` SMALLINT DEFAULT NULL AFTER `furnishing_status`',
  },
  {
    name: 'floor_number',
    ddl: 'ADD COLUMN `floor_number` INT DEFAULT NULL AFTER `year_built`',
  },
  {
    name: 'total_floors',
    ddl: 'ADD COLUMN `total_floors` INT DEFAULT NULL AFTER `floor_number`',
  },
  {
    name: 'parking_spaces',
    ddl: 'ADD COLUMN `parking_spaces` INT DEFAULT NULL AFTER `total_floors`',
  },
  {
    name: 'facing',
    ddl: 'ADD COLUMN `facing` VARCHAR(30) DEFAULT NULL AFTER `parking_spaces`',
  },
  {
    name: 'possession_status',
    ddl: "ADD COLUMN `possession_status` ENUM('ready_to_move','under_construction') DEFAULT NULL AFTER `facing`",
  },
  {
    name: 'commercial_subtype',
    ddl: 'ADD COLUMN `commercial_subtype` VARCHAR(30) DEFAULT NULL AFTER `possession_status`',
  },
];

const INDEXES_TO_ADD = [
  {
    table: 'properties',
    name: 'idx_prop_search',
    ddl: 'ADD INDEX `idx_prop_search` (`status`, `city`, `listing_type`, `property_type_id`, `price`)',
  },
  {
    table: 'properties',
    name: 'idx_prop_specs',
    ddl: 'ADD INDEX `idx_prop_specs` (`property_type_id`, `bedrooms`, `furnishing_status`)',
  },
];

async function runMigration() {
  const connection = await pool.getConnection();
  try {
    const [existingCols] = await connection.query(
      `SELECT COLUMN_NAME
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'properties'`
    );
    const colSet = new Set(existingCols.map((r) => r.COLUMN_NAME));

    for (const col of COLUMNS_TO_ADD) {
      if (!colSet.has(col.name)) {
        await connection.query(`ALTER TABLE \`properties\` ${col.ddl}`);
        console.log(`[ADDED COLUMN] properties.${col.name}`);
      } else {
        console.log(`[SKIP COLUMN] properties.${col.name} already exists`);
      }
    }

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

    // Check duplicates in property_features before adding uq_property_feature
    const [featIdxRows] = await connection.query(
      `SELECT INDEX_NAME
       FROM INFORMATION_SCHEMA.STATISTICS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME = 'property_features'
         AND INDEX_NAME = 'uq_property_feature'`
    );
    if (!featIdxRows || featIdxRows.length === 0) {
      const [dups] = await connection.query(
        `SELECT property_id, feature_name, COUNT(*) AS cnt
         FROM property_features
         GROUP BY property_id, feature_name
         HAVING cnt > 1`
      );
      if (dups && dups.length > 0) {
        console.warn(
          '[SKIP UNIQUE KEY] property_features has duplicate (property_id, feature_name) pairs:',
          JSON.stringify(dups)
        );
      } else {
        await connection.query(
          'ALTER TABLE `property_features` ADD UNIQUE KEY `uq_property_feature` (`property_id`, `feature_name`)'
        );
        console.log('[ADDED UNIQUE KEY] property_features.uq_property_feature');
      }
    } else {
      console.log('[SKIP UNIQUE KEY] property_features.uq_property_feature already exists');
    }

    console.log('Migration 001 completed successfully.');
  } finally {
    connection.release();
    await pool.end();
  }
}

runMigration().catch((err) => {
  console.error('Migration 001 failed:', err);
  process.exit(1);
});
