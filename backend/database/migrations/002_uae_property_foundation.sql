-- Migration 002: UAE Property Data Foundation
-- Target: MySQL 8.0+ (InnoDB)
-- Safe / non-destructive:
--   - All new UAE columns on `properties` are nullable (except `currency_code` with DEFAULT 'AED').
--   - Reuses existing `built_up_area_sqft` (BUA) and `plot_area_sqft` (Plot Area); no duplicate area columns.
--   - Preserves all legacy columns (`area_sqft`, `carpet_area_sqft`, `possession_status`, `state`, `pincode`, `facing`).
--   - Does NOT modify or repurpose `property_views` (user viewing analytics) or `property_features`.
-- Note: Use `node backend/database/migrations/run_002_uae_property_foundation.js`
--       for idempotent execution against an existing database.

ALTER TABLE `properties`
  ADD COLUMN `currency_code` CHAR(3) NOT NULL DEFAULT 'AED' AFTER `price`,
  ADD COLUMN `rental_period` ENUM('monthly','yearly') DEFAULT NULL AFTER `listing_type`,
  ADD COLUMN `security_deposit_aed` DECIMAL(12,2) DEFAULT NULL AFTER `rental_period`,
  ADD COLUMN `number_of_cheques` SMALLINT UNSIGNED DEFAULT NULL AFTER `security_deposit_aed`,
  ADD COLUMN `agency_fee_aed` DECIMAL(12,2) DEFAULT NULL AFTER `number_of_cheques`,
  ADD COLUMN `is_studio` TINYINT(1) DEFAULT NULL AFTER `bedrooms`,
  ADD COLUMN `maids_room` TINYINT(1) DEFAULT NULL AFTER `is_studio`,
  ADD COLUMN `emirate` ENUM('abu_dhabi','dubai','sharjah','ajman','umm_al_quwain','ras_al_khaimah','fujairah') DEFAULT NULL AFTER `address`,
  ADD COLUMN `community` VARCHAR(150) DEFAULT NULL AFTER `emirate`,
  ADD COLUMN `building_name` VARCHAR(150) DEFAULT NULL AFTER `community`,
  ADD COLUMN `makani_number` VARCHAR(20) DEFAULT NULL AFTER `building_name`,
  ADD COLUMN `completion_status` ENUM('ready','off_plan') DEFAULT NULL AFTER `possession_status`,
  ADD COLUMN `handover_date` VARCHAR(20) DEFAULT NULL AFTER `completion_status`,
  ADD COLUMN `payment_plan` VARCHAR(100) DEFAULT NULL AFTER `handover_date`,
  ADD COLUMN `ownership_type` ENUM('freehold','leasehold') DEFAULT NULL AFTER `payment_plan`,
  ADD COLUMN `rera_permit_number` VARCHAR(60) DEFAULT NULL AFTER `ownership_type`,
  ADD COLUMN `trakheesi_qr_url` VARCHAR(500) DEFAULT NULL AFTER `rera_permit_number`,
  ADD COLUMN `service_charge_aed_per_sqft_year` DECIMAL(12,2) DEFAULT NULL AFTER `trakheesi_qr_url`,
  MODIFY COLUMN `status` ENUM('active','blocked','sold','rented') DEFAULT 'active',
  ADD INDEX `idx_prop_emirate_listing` (`emirate`, `listing_type`, `status`),
  ADD INDEX `idx_prop_emirate_community_listing` (`emirate`, `community`, `listing_type`),
  ADD INDEX `idx_prop_completion_ownership` (`completion_status`, `ownership_type`),
  ADD INDEX `idx_prop_studio_bedrooms` (`property_type_id`, `is_studio`, `bedrooms`);

-- Explicitly tag the 14 audited legacy Indian/test listings as INR without altering prices or other data
UPDATE `properties`
SET `currency_code` = 'INR'
WHERE `id` IN (50, 51, 52, 53, 54, 55, 56, 57, 63, 64, 65, 66, 67, 72)
  AND `emirate` IS NULL
  AND `currency_code` = 'AED';

-- Property View Options catalog (separate from `property_views` user viewing analytics)
CREATE TABLE IF NOT EXISTS `property_view_options` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `slug` VARCHAR(60) NOT NULL,
  `label` VARCHAR(100) NOT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_view_option_slug` (`slug`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

INSERT IGNORE INTO `property_view_options` (`slug`, `label`, `is_active`) VALUES
  ('sea_view', 'Sea View', 1),
  ('burj_khalifa_view', 'Burj Khalifa View', 1),
  ('marina_view', 'Marina View', 1),
  ('golf_course_view', 'Golf Course View', 1),
  ('community_view', 'Community View', 1),
  ('street_view', 'Street View', 1),
  ('city_skyline_view', 'City Skyline View', 1),
  ('pool_view', 'Pool View', 1),
  ('park_view', 'Park View', 1),
  ('canal_view', 'Canal View', 1);

-- Property-to-View-Option many-to-many mapping
CREATE TABLE IF NOT EXISTS `property_view_mappings` (
  `property_id` INT NOT NULL,
  `view_option_id` INT NOT NULL,
  PRIMARY KEY (`property_id`, `view_option_id`),
  KEY `idx_pvm_view_option` (`view_option_id`),
  CONSTRAINT `fk_pvm_property` FOREIGN KEY (`property_id`) REFERENCES `properties` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_pvm_view_option` FOREIGN KEY (`view_option_id`) REFERENCES `property_view_options` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
