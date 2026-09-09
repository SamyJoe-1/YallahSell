-- 053_sheet_fetch_visibility.sql — a visible trace for every Google Sheet fetch.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHY
-- ═════════════════════════════════════════════════════════════════════════════
--   A merchant wired a sheet, waited days, and saw NOTHING — no proof the
--   poller ran, no proof it read the tab, no reason a row did not import. The
--   intake queue (047) records rows that PARSED and then FAILED, but it says
--   nothing about a poll that scanned a tab and found no new rows, hit a
--   permission error on the Sheets API, or skipped blank rows and advanced the
--   cursor past them.
--
--   `last_fetch_json` is that trace: a small JSON summary of the most recent
--   poll of this sheet — scanned / new / duplicate / skipped counts, the row
--   cursor before and after, and up to a handful of per-row skip reasons.
--   Written by BOTH the scheduled poller and the manual "Fetch" action, read
--   by the per-integration log popup. `last_fetch_at` is its timestamp, kept
--   as its own column so "when did this sheet last sync" is an index range, not
--   a JSON extract.
--
--   This is a DISPLAY cache, never a source of truth: the row cursor
--   (`last_row_imported`) and the intake queue remain authoritative. A missed
--   write here loses a status line, nothing more — so both columns are NULL-able
--   with no backfill.
--
-- Guarded via information_schema + dynamic SQL — the runner applies each file
-- as one non-transactional script, so every statement must be safe to re-run.
-- Production is MySQL 8, not MariaDB (see catalog-migration-baseline damage) —
-- `JSON` is a first-class type here, no `LONGTEXT` fallback needed.
-- ═════════════════════════════════════════════════════════════════════════════


-- ─────────────────────────────────────────────────────────────────────────────
-- 1. integration_google_sheet.last_fetch_json
-- ─────────────────────────────────────────────────────────────────────────────
SET @col := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'integration_google_sheet'
    AND COLUMN_NAME = 'last_fetch_json'
);
SET @sql := IF(@col = 0,
  'ALTER TABLE `integration_google_sheet` ADD COLUMN `last_fetch_json` JSON NULL DEFAULT NULL AFTER `last_synced_at`',
  'DO 0');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;


-- ─────────────────────────────────────────────────────────────────────────────
-- 2. integration_google_sheet.last_fetch_at
-- ─────────────────────────────────────────────────────────────────────────────
SET @col := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'integration_google_sheet'
    AND COLUMN_NAME = 'last_fetch_at'
);
SET @sql := IF(@col = 0,
  'ALTER TABLE `integration_google_sheet` ADD COLUMN `last_fetch_at` TIMESTAMP NULL DEFAULT NULL AFTER `last_fetch_json`',
  'DO 0');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;
