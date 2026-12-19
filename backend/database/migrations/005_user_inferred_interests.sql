-- Migration 005: Behaviour Analysis & Inferred Interests (Phase 4)
-- Adds `user_interest_profiles` (lightweight stale/recalculation state)
-- and `user_inferred_interests` (deterministic rule-based inferred interests).
-- Non-destructive and idempotent. Does not touch existing activity tables or `user_preferences`.

CREATE TABLE IF NOT EXISTS `user_interest_profiles` (
  `user_id` INT NOT NULL,
  `is_stale` TINYINT(1) NOT NULL DEFAULT 1,
  `last_activity_at` TIMESTAMP NULL DEFAULT NULL,
  `last_calculated_at` TIMESTAMP NULL DEFAULT NULL,
  `activity_signal_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `decay_half_life_days` DECIMAL(6,2) NOT NULL DEFAULT 30.00,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`),
  KEY `idx_uip_stale_calc` (`is_stale`, `last_calculated_at`),
  CONSTRAINT `fk_uip_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `user_inferred_interests` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `user_id` INT NOT NULL,
  `dimension` VARCHAR(50) NOT NULL,
  `interest_value` VARCHAR(150) NOT NULL,
  `interest_score` DECIMAL(10,4) NOT NULL DEFAULT 0.0000,
  `normalized_score` DECIMAL(6,2) NOT NULL DEFAULT 0.00,
  `confidence_score` DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  `positive_signal_count` INT UNSIGNED NOT NULL DEFAULT 0,
  `distinct_source_count` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `metadata_json` JSON DEFAULT NULL,
  `last_observed_at` TIMESTAMP NULL DEFAULT NULL,
  `calculated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_uii_user_dim_val` (`user_id`, `dimension`, `interest_value`),
  KEY `idx_uii_user_dim_score` (`user_id`, `dimension`, `interest_score`),
  KEY `idx_uii_user_calc` (`user_id`, `calculated_at`),
  CONSTRAINT `fk_uii_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
