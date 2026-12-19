-- Migration 004: User Search & Filter Activity Tracking (Phase 3 of Personalised Recommendations)
-- Records explicit submitted searches and applied filter combinations only.
-- Keeps activity data separate from `user_preferences`, `property_views`, `favorites`, and `inquiries`.
-- Idempotent: uses CREATE TABLE IF NOT EXISTS.

USE realestate;

CREATE TABLE IF NOT EXISTS `user_search_activities` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `user_id` INT NOT NULL,
  `search_query` VARCHAR(255) DEFAULT NULL,
  `emirate` ENUM('abu_dhabi','dubai','sharjah','ajman','umm_al_quwain','ras_al_khaimah','fujairah') DEFAULT NULL,
  `community` VARCHAR(150) DEFAULT NULL,
  `listing_type` ENUM('sale','rent') DEFAULT NULL,
  `rental_period` ENUM('monthly','yearly') DEFAULT NULL,
  `property_type_id` INT DEFAULT NULL,
  `commercial_subtype` VARCHAR(30) DEFAULT NULL,
  `currency_code` CHAR(3) DEFAULT NULL,
  `min_price` DECIMAL(14,2) DEFAULT NULL,
  `max_price` DECIMAL(14,2) DEFAULT NULL,
  `is_studio` TINYINT(1) DEFAULT NULL,
  `bedrooms` TINYINT UNSIGNED DEFAULT NULL,
  `min_bedrooms` TINYINT UNSIGNED DEFAULT NULL,
  `min_bathrooms` TINYINT UNSIGNED DEFAULT NULL,
  `min_bua_sqft` INT UNSIGNED DEFAULT NULL,
  `max_bua_sqft` INT UNSIGNED DEFAULT NULL,
  `min_plot_area_sqft` INT UNSIGNED DEFAULT NULL,
  `max_plot_area_sqft` INT UNSIGNED DEFAULT NULL,
  `completion_status` ENUM('ready','off_plan') DEFAULT NULL,
  `ownership_type` ENUM('freehold','leasehold') DEFAULT NULL,
  `furnishing_status` ENUM('unfurnished','semi_furnished','furnished','bare_shell','warm_shell') DEFAULT NULL,
  `maids_room` TINYINT(1) DEFAULT NULL,
  `min_parking_spaces` TINYINT UNSIGNED DEFAULT NULL,
  `view_ids_json` JSON DEFAULT NULL,
  `extra_filters_json` JSON DEFAULT NULL,
  `result_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_usa_user_created` (`user_id`, `created_at`),
  KEY `idx_usa_created` (`created_at`),
  KEY `idx_usa_emirate_type` (`emirate`, `property_type_id`, `listing_type`),
  CONSTRAINT `fk_usa_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_usa_property_type` FOREIGN KEY (`property_type_id`) REFERENCES `property_types` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
