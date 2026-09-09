-- 054_sheet_fetch_checkpoint.sql — the Google Sheet becomes a two-way ledger.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHY
-- ═════════════════════════════════════════════════════════════════════════════
--   Until now a linked sheet was READ-ONLY: the poller crawled it forward from
--   `last_row_imported` and left no mark. A merchant could not tell, from the
--   sheet itself, which rows we had taken and which had failed and why — and a
--   row edited to fix a mistake was never looked at again.
--
--   The owner's model (carried over from the old Laravel app, renamed): three
--   columns WE own, written into the merchant's own tab —
--
--     fetch_status   NULL = untouched · 'success' = imported · 'failed' = rejected
--     fetch          the timestamp the row imported at (set with 'success')
--     fetch_logs     one short human sentence naming why it was rejected
--
--   The poller creates those columns if the tab lacks them, then on every pass
--   SKIPS any row whose `fetch_status` is non-empty. Clearing the cell is how a
--   merchant asks for a retry. Writing back needs read+WRITE access, so a sheet
--   is only polled once a Test has proved every link in the chain — credentials,
--   the account can open the tab, SOMEONE (the linked account or our service
--   account) can write to it, the mapped columns exist, a sample row validates.
--   That verdict is `integration.verified_at` (already exists) — this migration
--   only adds the WORKING STATE the poller and the Test screen need.
--
-- ─────────────────────────────────────────────────────────────────────────────
-- COLUMNS ADDED — all on `integration_google_sheet`, all NULL-able, no backfill
-- ─────────────────────────────────────────────────────────────────────────────
--   next_poll_at      TIMESTAMP  — per-sheet backoff cursor. A Google 429 / 5xx
--                                  sets it to now()+10min and revokes the badge;
--                                  the scheduled sweep skips a sheet whose
--                                  next_poll_at is in the future. NULL = due now.
--   verify_json       JSON       — the last Test run's structured checklist
--                                  (one {id,label,status,detail} per check) plus
--                                  the resolved writer mode. DISPLAY for the
--                                  wizard/table; `verified_at` is the gate.
--   sync_state_json   JSON       — the poller's own bookkeeping: which writer it
--                                  used ('account' | 'service'), the column
--                                  letters of the three checkpoint columns + a
--                                  signature of the header row they were found
--                                  against (re-resolved when the header moves),
--                                  and the row numbers it has stamped 'failed'
--                                  (so a later pass can re-read JUST those cells
--                                  instead of rescanning the tab). Never a
--                                  source of truth — `last_row_imported`, the
--                                  in-sheet `fetch_status` cell and
--                                  `integration_intake_job` remain authoritative.
--
-- Guarded via information_schema + dynamic SQL — the runner applies each file as
-- one non-transactional script, so every statement must be safe to re-run.
-- Production is MySQL 8, not MariaDB (see catalog-migration-baseline damage) —
-- `JSON` is first-class here, no LONGTEXT fallback.
-- ═════════════════════════════════════════════════════════════════════════════


-- ─────────────────────────────────────────────────────────────────────────────
-- 1. integration_google_sheet.next_poll_at
-- ─────────────────────────────────────────────────────────────────────────────
SET @col := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'integration_google_sheet'
    AND COLUMN_NAME = 'next_poll_at'
);
SET @sql := IF(@col = 0,
  'ALTER TABLE `integration_google_sheet` ADD COLUMN `next_poll_at` TIMESTAMP NULL DEFAULT NULL AFTER `last_fetch_at`',
  'DO 0');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;


-- ─────────────────────────────────────────────────────────────────────────────
-- 2. integration_google_sheet.verify_json
-- ─────────────────────────────────────────────────────────────────────────────
SET @col := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'integration_google_sheet'
    AND COLUMN_NAME = 'verify_json'
);
SET @sql := IF(@col = 0,
  'ALTER TABLE `integration_google_sheet` ADD COLUMN `verify_json` JSON NULL DEFAULT NULL AFTER `next_poll_at`',
  'DO 0');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;


-- ─────────────────────────────────────────────────────────────────────────────
-- 3. integration_google_sheet.sync_state_json
-- ─────────────────────────────────────────────────────────────────────────────
SET @col := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'integration_google_sheet'
    AND COLUMN_NAME = 'sync_state_json'
);
SET @sql := IF(@col = 0,
  'ALTER TABLE `integration_google_sheet` ADD COLUMN `sync_state_json` JSON NULL DEFAULT NULL AFTER `verify_json`',
  'DO 0');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;
