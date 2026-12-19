-- Migration 003: User Explicit Preferences (Phase 1 of Personalised Recommendations)
-- Scope: Explicit user preferences ONLY (no inferred behavioural preferences).
-- All FKs reference signed INT PKs on users(id), property_types(id), and property_view_options(id).
-- Idempotent: uses CREATE TABLE IF NOT EXISTS.

USE realestate;

CREATE TABLE IF NOT EXISTS `user_preferences` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `user_id` INT NOT NULL,
  `listing_type` ENUM('sale','rent') DEFAULT NULL,
  `listing_type_priority` ENUM('must_have','preferred') NOT NULL DEFAULT 'must_have',
  `rental_period` ENUM('monthly','yearly') DEFAULT NULL,
  `currency_code` CHAR(3) NOT NULL DEFAULT 'AED',
  `min_budget_aed` DECIMAL(14,2) DEFAULT NULL,
  `max_budget_aed` DECIMAL(14,2) DEFAULT NULL,
  `budget_priority` ENUM('must_have','preferred') NOT NULL DEFAULT 'must_have',
  `min_bathrooms` TINYINT UNSIGNED DEFAULT NULL,
  `bathrooms_priority` ENUM('must_have','preferred') NOT NULL DEFAULT 'preferred',
  `min_bua_sqft` INT UNSIGNED DEFAULT NULL,
  `max_bua_sqft` INT UNSIGNED DEFAULT NULL,
  `min_plot_area_sqft` INT UNSIGNED DEFAULT NULL,
  `max_plot_area_sqft` INT UNSIGNED DEFAULT NULL,
  `area_priority` ENUM('must_have','preferred') NOT NULL DEFAULT 'preferred',
  `furnishing_status` ENUM('unfurnished','semi_furnished','furnished','bare_shell','warm_shell') DEFAULT NULL,
  `furnishing_priority` ENUM('must_have','preferred') NOT NULL DEFAULT 'preferred',
  `maids_room` TINYINT(1) DEFAULT NULL,
  `maids_room_priority` ENUM('must_have','preferred') NOT NULL DEFAULT 'preferred',
  `min_parking_spaces` TINYINT UNSIGNED DEFAULT NULL,
  `parking_priority` ENUM('must_have','preferred') NOT NULL DEFAULT 'preferred',
  `completion_status` ENUM('ready','off_plan') DEFAULT NULL,
  `completion_priority` ENUM('must_have','preferred') NOT NULL DEFAULT 'preferred',
  `ownership_type` ENUM('freehold','leasehold') DEFAULT NULL,
  `ownership_priority` ENUM('must_have','preferred') NOT NULL DEFAULT 'preferred',
  `created_at` TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_user_preferences_user` (`user_id`),
  KEY `idx_up_listing_budget` (`listing_type`, `min_budget_aed`, `max_budget_aed`),
  CONSTRAINT `fk_up_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `user_preference_locations` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `preference_id` INT NOT NULL,
  `emirate` ENUM('abu_dhabi','dubai','sharjah','ajman','umm_al_quwain','ras_al_khaimah','fujairah') NOT NULL,
  `community` VARCHAR(150) NOT NULL DEFAULT '',
  `priority` ENUM('must_have','preferred') NOT NULL DEFAULT 'preferred',
  `created_at` TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pref_location` (`preference_id`, `emirate`, `community`),
  KEY `idx_pref_loc_emirate` (`emirate`, `community`),
  CONSTRAINT `fk_upl_pref` FOREIGN KEY (`preference_id`) REFERENCES `user_preferences` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `user_preference_property_types` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `preference_id` INT NOT NULL,
  `property_type_id` INT NOT NULL,
  `commercial_subtype` VARCHAR(30) NOT NULL DEFAULT '',
  `priority` ENUM('must_have','preferred') NOT NULL DEFAULT 'must_have',
  `created_at` TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pref_prop_type` (`preference_id`, `property_type_id`, `commercial_subtype`),
  KEY `idx_pref_pt_type` (`property_type_id`, `commercial_subtype`),
  CONSTRAINT `fk_uppt_pref` FOREIGN KEY (`preference_id`) REFERENCES `user_preferences` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_uppt_type` FOREIGN KEY (`property_type_id`) REFERENCES `property_types` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `user_preference_bedrooms` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `preference_id` INT NOT NULL,
  `is_studio` TINYINT(1) NOT NULL DEFAULT 0,
  `bedrooms` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `priority` ENUM('must_have','preferred') NOT NULL DEFAULT 'preferred',
  `created_at` TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pref_bedroom_cfg` (`preference_id`, `is_studio`, `bedrooms`),
  KEY `idx_pref_bedrooms_lookup` (`is_studio`, `bedrooms`),
  CONSTRAINT `fk_upb_pref` FOREIGN KEY (`preference_id`) REFERENCES `user_preferences` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `user_preference_features` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `preference_id` INT NOT NULL,
  `feature_name` VARCHAR(100) NOT NULL,
  `priority` ENUM('must_have','preferred') NOT NULL DEFAULT 'preferred',
  `created_at` TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pref_feature` (`preference_id`, `feature_name`),
  KEY `idx_pref_feature_name` (`feature_name`),
  CONSTRAINT `fk_upf_pref` FOREIGN KEY (`preference_id`) REFERENCES `user_preferences` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `user_preference_views` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `preference_id` INT NOT NULL,
  `view_option_id` INT NOT NULL,
  `priority` ENUM('must_have','preferred') NOT NULL DEFAULT 'preferred',
  `created_at` TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pref_view` (`preference_id`, `view_option_id`),
  KEY `idx_pref_view_option` (`view_option_id`),
  CONSTRAINT `fk_upv_pref` FOREIGN KEY (`preference_id`) REFERENCES `user_preferences` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_upv_view` FOREIGN KEY (`view_option_id`) REFERENCES `property_view_options` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
