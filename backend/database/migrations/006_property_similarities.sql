-- Migration 006: Property Similarity Storage (Phase 5)
-- Stores directed precomputed top-K (top 20) property similarity relationships.
-- Non-destructive and idempotent. Does not alter existing property or recommendation tables.

CREATE TABLE IF NOT EXISTS `property_similarities` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `source_property_id` INT NOT NULL,
  `similar_property_id` INT NOT NULL,
  `similarity_score` DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  `similarity_details_json` JSON DEFAULT NULL,
  `algorithm_version` VARCHAR(20) NOT NULL DEFAULT 'v1',
  `calculated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_ps_source_similar` (`source_property_id`, `similar_property_id`),
  KEY `idx_ps_source_score` (`source_property_id`, `similarity_score`, `similar_property_id`),
  KEY `idx_ps_similar_property` (`similar_property_id`),
  CONSTRAINT `fk_ps_source_property` FOREIGN KEY (`source_property_id`) REFERENCES `properties` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_ps_similar_property` FOREIGN KEY (`similar_property_id`) REFERENCES `properties` (`id`) ON DELETE CASCADE,
  CONSTRAINT `chk_ps_not_self` CHECK (`source_property_id` <> `similar_property_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
