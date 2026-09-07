-- 050_order_returned_at.sql — the third dedicated lifecycle timestamp on `orders`.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHY
-- ═════════════════════════════════════════════════════════════════════════════
--   028 added `delivered_at` / `cancelled_at` so the Orders queue's date-type
--   filter could target a milestone WITHOUT also pinning the status. The
--   Reports section (Reports → Filters → "date type") offers the same list plus
--   one more option — Returned — and there was no column for it: `closed_at`
--   conflates delivered / returned / cancelled, so filtering "orders returned
--   in August" off it also catches every delivery and cancellation that month.
--
--   Same shape and rationale as 028: a column gives
--     WHERE deleted_at IS NULL AND returned_at BETWEEN ? AND ? ...
--   as one index range scan, no join, and it holds at ten million rows. The
--   full transition history already lives in `activity_log`; this is a filter
--   index, not an audit trail.
--
-- WRITE PATH: `OrderMutationsService.transition()` stamps `returned_at` on
--   entry to `returned` (mirrors `delivered_at` / `cancelled_at`), and Reset /
--   Back-to-Pending clear it alongside the other milestone columns.
--
-- Guarded via information_schema + dynamic SQL — the runner applies each file
-- as one non-transactional script, so every statement must be safe to re-run.
-- ═════════════════════════════════════════════════════════════════════════════


-- ─────────────────────────────────────────────────────────────────────────────
-- 1. orders.returned_at
-- ─────────────────────────────────────────────────────────────────────────────
SET @col := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders'
    AND COLUMN_NAME = 'returned_at'
);
SET @sql := IF(@col = 0,
  'ALTER TABLE `orders` ADD COLUMN `returned_at` TIMESTAMP NULL DEFAULT NULL AFTER `cancelled_at`',
  'DO 0');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @idx := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders'
    AND INDEX_NAME = 'idx_orders_returned'
);
SET @sql := IF(@idx = 0,
  'ALTER TABLE `orders` ADD INDEX `idx_orders_returned` (`deleted_at`, `returned_at`, `id`)',
  'DO 0');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;


-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Backfill from what is already known
-- ─────────────────────────────────────────────────────────────────────────────
-- `closed_at` was stamped for every terminal transition. Where the order's
-- CURRENT status is `returned`, that timestamp IS the return milestone — copy
-- it across. Orders reopened since (back_to_pending / reset) no longer match on
-- status and are correctly left NULL.
UPDATE `orders`
   SET `returned_at` = `closed_at`
 WHERE `status` = 'returned' AND `closed_at` IS NOT NULL AND `returned_at` IS NULL;


-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Reporting index — the Reports aggregate scan
-- ─────────────────────────────────────────────────────────────────────────────
-- Reports groups orders by a date bucket, scoped by country / merchant / agent,
-- and sums conditional status counts. The queue indexes lead with `status`; the
-- report leads with the DATE and carries the scope columns so the grouped scan
-- is covered. `created_at` is the default date-type and by far the hottest.
-- Selects/updates on these columns dwarf the per-row insert, so it earns the
-- write cost (doctrine §5).
SET @idx := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders'
    AND INDEX_NAME = 'idx_orders_report'
);
SET @sql := IF(@idx = 0,
  'ALTER TABLE `orders` ADD INDEX `idx_orders_report` (`deleted_at`, `created_at`, `country_id`, `merchant_id`, `status`)',
  'DO 0');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;
