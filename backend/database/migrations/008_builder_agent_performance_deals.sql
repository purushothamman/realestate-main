-- Migration 008: Builder Agent Performance & Deal Tracking (Phase 2)
-- Target: MySQL 8.0+
-- Non-destructive and designed to preserve all existing relationships, assignments,
-- property statuses, and unattributed historical records.
--
-- IMPORTANT:
--   1. Does NOT backfill or fabricate historical deal records from `properties.status`.
--   2. Does NOT modify `properties.status` or existing `builder_agents` rows (all existing
--      accepted rows default to `status = 'active'`).
--   3. Does NOT physically delete historical `builder_agents` or
--      `property_agent_assignments` records.
--   4. Execute via `run_008_builder_agent_performance_deals.js` for full idempotency
--      against an existing MySQL 8 database.

-- ---------------------------------------------------------------------------
-- A. Builder-Agent Relationship Lifecycle (`builder_agents`)
-- ---------------------------------------------------------------------------
-- Preserves existing UNIQUE KEY `uq_builder_agent (builder_id, agent_id)` so a
-- former agent can be reappointed by reactivating the existing row without
-- losing historical timestamps or duplicating relationships.

ALTER TABLE `builder_agents`
  ADD COLUMN `status` ENUM('active','former') NOT NULL DEFAULT 'active' AFTER `agent_id`,
  ADD COLUMN `removed_at` TIMESTAMP NULL DEFAULT NULL AFTER `hired_at`,
  ADD COLUMN `removed_by` INT NULL DEFAULT NULL AFTER `removed_at`,
  ADD COLUMN `reactivated_at` TIMESTAMP NULL DEFAULT NULL AFTER `removed_by`,
  ADD COLUMN `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER `reactivated_at`,
  ADD KEY `idx_ba_builder_status` (`builder_id`, `status`, `hired_at`),
  ADD KEY `idx_ba_agent_status` (`agent_id`, `status`),
  ADD KEY `idx_ba_removed_by` (`removed_by`),
  ADD CONSTRAINT `fk_ba_removed_by` FOREIGN KEY (`removed_by`) REFERENCES `users` (`id`) ON DELETE SET NULL;

-- ---------------------------------------------------------------------------
-- B. Property Assignment History & Origin (`property_agent_assignments`)
-- ---------------------------------------------------------------------------
-- Ordering matters in MySQL 8 InnoDB:
--   1. Add `idx_paa_property_status (property_id, status, assigned_at)` FIRST
--      so `fk_paa_property` has a supporting index before dropping `uq_property`.
--   2. Drop `UNIQUE KEY uq_property (property_id)` so multiple historical
--      `status = 'ended'` rows can coexist for the same property.
--   3. Add virtual generated column `active_property_id` with
--      `UNIQUE KEY uq_paa_active_property (active_property_id)` to enforce at
--      most one `active` assignment per property while permitting unlimited
--      historical rows. (`VIRTUAL` is required in MySQL 8 InnoDB because
--      `property_id` participates in `fk_paa_property ... ON DELETE CASCADE`,
--      which forbids `STORED` generated columns.)

ALTER TABLE `property_agent_assignments`
  ADD COLUMN `assignment_origin` ENUM('builder_assigned','agent_submission_approved') NOT NULL DEFAULT 'builder_assigned' AFTER `builder_id`,
  ADD COLUMN `source_property_request_id` INT NULL DEFAULT NULL AFTER `assignment_origin`,
  ADD COLUMN `status` ENUM('active','ended') NOT NULL DEFAULT 'active' AFTER `source_property_request_id`,
  ADD COLUMN `end_reason` ENUM('unassigned','reassigned','agent_removed','property_closed','other') NULL DEFAULT NULL AFTER `status`,
  ADD COLUMN `assigned_by` INT NULL DEFAULT NULL AFTER `assigned_at`,
  ADD COLUMN `ended_at` TIMESTAMP NULL DEFAULT NULL AFTER `assigned_by`,
  ADD COLUMN `ended_by` INT NULL DEFAULT NULL AFTER `ended_at`,
  ADD COLUMN `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER `ended_by`,
  ADD COLUMN `active_property_id` INT GENERATED ALWAYS AS (IF(`status` = 'active', `property_id`, NULL)) VIRTUAL AFTER `updated_at`,
  ADD KEY `idx_paa_property_status` (`property_id`, `status`, `assigned_at`),
  ADD KEY `idx_paa_builder_agent_status` (`builder_id`, `agent_id`, `status`, `assigned_at`),
  ADD KEY `idx_paa_agent_status` (`agent_id`, `status`),
  ADD KEY `idx_paa_source_request` (`source_property_request_id`),
  ADD KEY `idx_paa_assigned_by` (`assigned_by`),
  ADD KEY `idx_paa_ended_by` (`ended_by`),
  ADD CONSTRAINT `fk_paa_source_request` FOREIGN KEY (`source_property_request_id`) REFERENCES `property_requests` (`id`) ON DELETE SET NULL,
  ADD CONSTRAINT `fk_paa_assigned_by` FOREIGN KEY (`assigned_by`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  ADD CONSTRAINT `fk_paa_ended_by` FOREIGN KEY (`ended_by`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  ADD CONSTRAINT `chk_paa_end_state` CHECK ((`status` = 'active' AND `ended_at` IS NULL) OR (`status` = 'ended'));

ALTER TABLE `property_agent_assignments`
  DROP INDEX `uq_property`,
  ADD UNIQUE KEY `uq_paa_active_property` (`active_property_id`);

-- ---------------------------------------------------------------------------
-- C. Explicit Deal Attribution & Multi-Transaction History (`property_deals`)
-- ---------------------------------------------------------------------------
-- Deliberately has NO unique constraint on `property_id` so the same property
-- can record multiple legitimate deals over time (e.g., rented -> rented again
-- -> sold). `uq_pd_inquiry` prevents duplicate deal rows for the same inquiry
-- while allowing multiple NULL values for non-inquiry deals.
--
-- Foreign-key deletion policy:
--   - `property_id`, `builder_id`, and `attributed_agent_id` use ON DELETE RESTRICT
--     so historical deal records survive accidental deletes (and satisfies MySQL 8
--     Error 3823: columns in CHECK constraints cannot use ON DELETE SET NULL).
--   - Optional metadata links (`assignment_id`, `inquiry_id`, `closed_by_user_id`,
--     `voided_by_user_id`) use ON DELETE SET NULL.

CREATE TABLE IF NOT EXISTS `property_deals` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `property_id` INT NOT NULL,
  `builder_id` INT NOT NULL COMMENT 'users.id of the owning builder',
  `attributed_to_role` ENUM('builder','agent') NOT NULL COMMENT 'Explicit attribution; never inferred from properties.status',
  `attributed_agent_id` INT NULL DEFAULT NULL COMMENT 'users.id of credited agent; NULL when attributed_to_role = builder',
  `assignment_id` INT NULL DEFAULT NULL COMMENT 'Optional link to property_agent_assignments.id',
  `inquiry_id` INT NULL DEFAULT NULL COMMENT 'Optional link to inquiries.id when closed via inquiry chat',
  `deal_type` ENUM('sold','rented') NOT NULL,
  `deal_status` ENUM('closed','voided') NOT NULL DEFAULT 'closed',
  `deal_price` DECIMAL(14,2) NULL DEFAULT NULL,
  `currency_code` CHAR(3) NOT NULL DEFAULT 'AED',
  `closed_by_user_id` INT NULL DEFAULT NULL,
  `closed_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `voided_at` TIMESTAMP NULL DEFAULT NULL,
  `voided_by_user_id` INT NULL DEFAULT NULL,
  `void_reason` VARCHAR(255) NULL DEFAULT NULL,
  `notes` TEXT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pd_inquiry` (`inquiry_id`),
  KEY `idx_pd_builder_agent_status_type` (`builder_id`, `attributed_agent_id`, `deal_status`, `deal_type`),
  KEY `idx_pd_builder_role_status_closed` (`builder_id`, `attributed_to_role`, `deal_status`, `closed_at`),
  KEY `idx_pd_property_status_closed` (`property_id`, `deal_status`, `closed_at`),
  KEY `idx_pd_assignment` (`assignment_id`),
  KEY `idx_pd_closed_by` (`closed_by_user_id`),
  KEY `idx_pd_voided_by` (`voided_by_user_id`),
  CONSTRAINT `fk_pd_property` FOREIGN KEY (`property_id`) REFERENCES `properties` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_pd_builder` FOREIGN KEY (`builder_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_pd_attributed_agent` FOREIGN KEY (`attributed_agent_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_pd_assignment` FOREIGN KEY (`assignment_id`) REFERENCES `property_agent_assignments` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_pd_inquiry` FOREIGN KEY (`inquiry_id`) REFERENCES `inquiries` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_pd_closed_by` FOREIGN KEY (`closed_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_pd_voided_by` FOREIGN KEY (`voided_by_user_id`) REFERENCES `users` (`id`) ON DELETE SET NULL,
  CONSTRAINT `chk_pd_attribution_consistency` CHECK (
    (`attributed_to_role` = 'builder' AND `attributed_agent_id` IS NULL)
    OR (`attributed_to_role` = 'agent' AND `attributed_agent_id` IS NOT NULL)
  ),
  CONSTRAINT `chk_pd_price_non_neg` CHECK (`deal_price` IS NULL OR `deal_price` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ---------------------------------------------------------------------------
-- Rollback Guidance (Manual — execute only if reverting Migration 008)
-- ---------------------------------------------------------------------------
-- 1. DROP TABLE IF EXISTS `property_deals`;
-- 2. Deduplicate/delete historical rows where status = 'ended' in
--    `property_agent_assignments` ONLY if reverting to single-row uniqueness,
--    then:
--      ALTER TABLE `property_agent_assignments`
--        ADD UNIQUE KEY `uq_property` (`property_id`),
--        DROP INDEX `uq_paa_active_property`,
--        DROP CHECK `chk_paa_end_state`,
--        DROP FOREIGN KEY `fk_paa_source_request`,
--        DROP FOREIGN KEY `fk_paa_assigned_by`,
--        DROP FOREIGN KEY `fk_paa_ended_by`,
--        DROP INDEX `idx_paa_property_status`,
--        DROP INDEX `idx_paa_builder_agent_status`,
--        DROP INDEX `idx_paa_agent_status`,
--        DROP INDEX `idx_paa_source_request`,
--        DROP INDEX `idx_paa_assigned_by`,
--        DROP INDEX `idx_paa_ended_by`,
--        DROP COLUMN `active_property_id`,
--        DROP COLUMN `updated_at`,
--        DROP COLUMN `ended_by`,
--        DROP COLUMN `ended_at`,
--        DROP COLUMN `assigned_by`,
--        DROP COLUMN `end_reason`,
--        DROP COLUMN `status`,
--        DROP COLUMN `source_property_request_id`,
--        DROP COLUMN `assignment_origin`;
-- 3. ALTER TABLE `builder_agents`
--      DROP FOREIGN KEY `fk_ba_removed_by`,
--      DROP INDEX `idx_ba_builder_status`,
--      DROP INDEX `idx_ba_agent_status`,
--      DROP INDEX `idx_ba_removed_by`,
--      DROP COLUMN `updated_at`,
--      DROP COLUMN `reactivated_at`,
--      DROP COLUMN `removed_by`,
--      DROP COLUMN `removed_at`,
--      DROP COLUMN `status`;
