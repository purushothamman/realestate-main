-- Migration 007: Recommendation Feedback & Privacy Controls (Phase 8)
-- Creates:
--   1. `user_recommendation_feedback` (per-user Not Interested / More Like This feedback)
--   2. `user_recommendation_settings` (per-user personalization toggle & privacy timestamps)
-- Non-destructive and idempotent. Does not alter Phase 1–7 tables or existing records.

CREATE TABLE IF NOT EXISTS `user_recommendation_feedback` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `user_id` INT NOT NULL,
  `property_id` INT NOT NULL,
  `feedback_type` ENUM('not_interested','more_like_this') NOT NULL,
  `expires_at` TIMESTAMP NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_urf_user_property` (`user_id`, `property_id`),
  KEY `idx_urf_user_type_exp` (`user_id`, `feedback_type`, `expires_at`),
  KEY `idx_urf_property` (`property_id`),
  CONSTRAINT `fk_urf_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_urf_property` FOREIGN KEY (`property_id`) REFERENCES `properties` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS `user_recommendation_settings` (
  `user_id` INT NOT NULL,
  `personalization_enabled` TINYINT(1) NOT NULL DEFAULT 1,
  `activity_cleared_at` TIMESTAMP NULL DEFAULT NULL,
  `inferred_reset_at` TIMESTAMP NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`),
  CONSTRAINT `fk_urs_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
