-- Migration 009: Assignment End-State Constraint Fix, Source Request Uniqueness & Verified Backfill (Phase 3)
-- Target: MySQL 8.0+
--
-- IMPORTANT:
--   1. Does NOT fabricate historical deals or infer deal attribution from `properties.status`.
--   2. Enforces that `status = 'ended'` rows in `property_agent_assignments` MUST have a non-null `ended_at`.
--   3. Adds `UNIQUE KEY uq_paa_source_request (source_property_request_id)` so backfills are strictly
--      idempotent and duplicate assignments cannot be created for the same `property_requests.id`.
--   4. Execute via `run_009_assignment_end_state_and_backfill.js` for idempotent execution and detailed
--      reporting of eligible, inserted, skipped, and excluded/ambiguous approved requests.

-- 1. Normalize any existing ended assignment row missing `ended_at` before tightening CHECK.
UPDATE `property_agent_assignments`
SET `ended_at` = COALESCE(`updated_at`, `assigned_at`, CURRENT_TIMESTAMP)
WHERE `status` = 'ended' AND `ended_at` IS NULL;

-- 2. Tighten `chk_paa_end_state` so ended assignments require a non-null `ended_at`.
ALTER TABLE `property_agent_assignments`
  DROP CHECK `chk_paa_end_state`,
  ADD CONSTRAINT `chk_paa_end_state` CHECK (
    (`status` = 'active' AND `ended_at` IS NULL)
    OR (`status` = 'ended' AND `ended_at` IS NOT NULL)
  );

-- 3. Enforce unique `source_property_request_id` (MySQL allows multiple NULLs for builder_assigned rows).
--    Add unique index FIRST so `fk_paa_source_request` remains backed before dropping non-unique index.
ALTER TABLE `property_agent_assignments`
  ADD UNIQUE KEY `uq_paa_source_request` (`source_property_request_id`),
  DROP INDEX `idx_paa_source_request`;

-- 4. Reference SQL for verified historical backfill (executed row-by-row with exclusion reporting
--    in `run_009_assignment_end_state_and_backfill.js`):
--
-- INSERT INTO `property_agent_assignments`
--   (`property_id`, `agent_id`, `builder_id`, `assignment_origin`, `source_property_request_id`,
--    `status`, `assigned_at`, `assigned_by`)
-- SELECT
--   pr.property_id,
--   pr.agent_id,
--   pr.builder_id,
--   'agent_submission_approved',
--   pr.id,
--   'active',
--   COALESCE(pr.responded_at, pr.created_at, CURRENT_TIMESTAMP),
--   pr.builder_id
-- FROM `property_requests` pr
-- JOIN `properties` p ON p.id = pr.property_id AND p.uploaded_by = pr.builder_id
-- JOIN `users` ua ON ua.id = pr.agent_id AND ua.role = 'agent'
-- JOIN `users` ub ON ub.id = pr.builder_id AND ub.role = 'builder'
-- LEFT JOIN `property_agent_assignments` paa_req ON paa_req.source_property_request_id = pr.id
-- LEFT JOIN `property_agent_assignments` paa_act ON paa_act.property_id = pr.property_id AND paa_act.status = 'active'
-- WHERE pr.status = 'approved'
--   AND pr.agent_id <> pr.builder_id
--   AND paa_req.id IS NULL
--   AND paa_act.id IS NULL;

-- ---------------------------------------------------------------------------
-- Rollback Guidance (Manual — execute only if reverting Migration 009)
-- ---------------------------------------------------------------------------
-- 1. Remove ONLY rows inserted by this backfill if reverting:
--    DELETE FROM `property_agent_assignments`
--    WHERE `assignment_origin` = 'agent_submission_approved' AND `source_property_request_id` IS NOT NULL;
-- 2. Restore non-unique index and drop unique index:
--    ALTER TABLE `property_agent_assignments`
--      ADD KEY `idx_paa_source_request` (`source_property_request_id`),
--      DROP INDEX `uq_paa_source_request`;
-- 3. Revert check constraint if needed:
--    ALTER TABLE `property_agent_assignments`
--      DROP CHECK `chk_paa_end_state`,
--      ADD CONSTRAINT `chk_paa_end_state` CHECK (
--        (`status` = 'active' AND `ended_at` IS NULL) OR (`status` = 'ended')
--      );
