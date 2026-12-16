-- Migration 001: Property Data Foundation for Personalized Recommendations
-- Target: MySQL 8.0+ (InnoDB)
-- Safe / non-destructive: all new columns on `properties` are NULL-able so existing rows remain intact.
-- Note: Use `node backend/database/migrations/run_001_property_recommendation_attributes.js`
--       for idempotent execution against an existing database.

ALTER TABLE `properties`
  ADD COLUMN `carpet_area_sqft` INT DEFAULT NULL AFTER `area_sqft`,
  ADD COLUMN `built_up_area_sqft` INT DEFAULT NULL AFTER `carpet_area_sqft`,
  ADD COLUMN `plot_area_sqft` INT DEFAULT NULL AFTER `built_up_area_sqft`,
  ADD COLUMN `balconies` INT DEFAULT NULL AFTER `bathrooms`,
  ADD COLUMN `furnishing_status` ENUM('unfurnished','semi_furnished','furnished','bare_shell','warm_shell') DEFAULT NULL AFTER `balconies`,
  ADD COLUMN `year_built` SMALLINT DEFAULT NULL AFTER `furnishing_status`,
  ADD COLUMN `floor_number` INT DEFAULT NULL AFTER `year_built`,
  ADD COLUMN `total_floors` INT DEFAULT NULL AFTER `floor_number`,
  ADD COLUMN `parking_spaces` INT DEFAULT NULL AFTER `total_floors`,
  ADD COLUMN `facing` VARCHAR(30) DEFAULT NULL AFTER `parking_spaces`,
  ADD COLUMN `possession_status` ENUM('ready_to_move','under_construction') DEFAULT NULL AFTER `facing`,
  ADD COLUMN `commercial_subtype` VARCHAR(30) DEFAULT NULL AFTER `possession_status`,
  ADD INDEX `idx_prop_search` (`status`, `city`, `listing_type`, `property_type_id`, `price`),
  ADD INDEX `idx_prop_specs` (`property_type_id`, `bedrooms`, `furnishing_status`);

-- Only safe when (property_id, feature_name) has no duplicates (verified prior to applying)
ALTER TABLE `property_features`
  ADD UNIQUE KEY `uq_property_feature` (`property_id`, `feature_name`);
