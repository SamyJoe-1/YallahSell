-- 028_order_lifecycle_dates.sql — filterable lifecycle timestamps on the queue.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHY COLUMNS ON `orders`, NOT A SIDE TABLE
-- ═════════════════════════════════════════════════════════════════════════════
--   The Orders queue's date filter now offers a DATE TYPE — Creation / Modified
--   / Confirmed / Assigned / Delivered / Cancelled — and the window applies to
--   whichever one is picked. Four of those already have a column
--   (`created_at`, `updated_at`, `confirmed_at`, `assigned_at`). This adds the
--   two that did not.
--
--   A column gives the exact shape the whole queue is built on:
--     WHERE deleted_at IS NULL AND delivered_at BETWEEN ? AND ? ORDER BY id
--   → one index range scan on (deleted_at, <ts>, id) that already yields the
--   sorted page. A 1:1 side table would add a join to every list render (these
--   are read on every render) and a second write per transition; a tall
--   `order_status_events` table would be ~80M rows at scale and turn the filter
--   into a range scan feeding a huge `id IN (…)` lookup. `activity_log` already
--   holds the full transition history — this is not that, it is a filter index.
--
--   `closed_at` already exists but conflates delivered / returned / cancelled;
--   the date-type selector must work WITHOUT also forcing a status filter, so
--   the two wanted milestones get their own column.
--
-- WRITE PATH: `OrderMutationsService.transition()` stamps `delivered_at` /
--   `cancelled_at` on entry to that status (mirrors `confirmed_at`), the
--   auto-cancel path stamps `cancelled_at`, and Reset clears both alongside
--   `confirmed_at` / `closed_at`.
--
-- Guarded via information_schema + dynamic SQL — same idiom as 025: the runner
-- applies each file as one non-transactional script, so every statement must be
-- safe to re-run.
-- ═════════════════════════════════════════════════════════════════════════════


-- ─────────────────────────────────────────────────────────────────────────────
-- 1. orders.delivered_at
-- ─────────────────────────────────────────────────────────────────────────────
SET @col := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders'
    AND COLUMN_NAME = 'delivered_at'
);
SET @sql := IF(@col = 0,
  'ALTER TABLE `orders` ADD COLUMN `delivered_at` TIMESTAMP NULL DEFAULT NULL AFTER `confirmed_at`',
  'DO 0');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @idx := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders'
    AND INDEX_NAME = 'idx_orders_delivered'
);
SET @sql := IF(@idx = 0,
  'ALTER TABLE `orders` ADD INDEX `idx_orders_delivered` (`deleted_at`, `delivered_at`, `id`)',
  'DO 0');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;


-- ─────────────────────────────────────────────────────────────────────────────
-- 2. orders.cancelled_at
-- ─────────────────────────────────────────────────────────────────────────────
SET @col := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders'
    AND COLUMN_NAME = 'cancelled_at'
);
SET @sql := IF(@col = 0,
  'ALTER TABLE `orders` ADD COLUMN `cancelled_at` TIMESTAMP NULL DEFAULT NULL AFTER `delivered_at`',
  'DO 0');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @idx := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders'
    AND INDEX_NAME = 'idx_orders_cancelled'
);
SET @sql := IF(@idx = 0,
  'ALTER TABLE `orders` ADD INDEX `idx_orders_cancelled` (`deleted_at`, `cancelled_at`, `id`)',
  'DO 0');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;


-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Backfill from what is already known
-- ─────────────────────────────────────────────────────────────────────────────
-- `closed_at` was stamped for every terminal transition (delivered / returned /
-- cancelled). Where the order's CURRENT status says which kind it was, that
-- timestamp is the milestone — copy it across. Orders that were reopened since
-- (back_to_pending / reset) have a NULL status match and are correctly left
-- NULL. Cancelled orders also carry `cancel_reason_id`, a second confirmation.
UPDATE `orders`
   SET `delivered_at` = `closed_at`
 WHERE `status` = 'delivered' AND `closed_at` IS NOT NULL AND `delivered_at` IS NULL;

UPDATE `orders`
   SET `cancelled_at` = `closed_at`
 WHERE `status` = 'cancelled' AND `closed_at` IS NOT NULL AND `cancelled_at` IS NULL;


-- ─────────────────────────────────────────────────────────────────────────────
-- 4. order_items.product_id — index for the "orders containing product X" filter
-- ─────────────────────────────────────────────────────────────────────────────
-- The new Product filter matches orders whose lines include a chosen product:
--   WHERE EXISTS (SELECT 1 FROM order_items
--                  WHERE order_id = orders.id AND product_id IN (?))
-- `sku_id` already has `idx_items_sku`; `product_id` had no index of its own
-- (only the composite `idx_items_order` leads with `order_id`). `product_id` on
-- a sold line never changes — inserts << the lookups this serves — so it earns
-- one (doctrine §5). Shape `(product_id, order_id)` so the EXISTS is answered
-- from the index alone.
SET @idx := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'order_items'
    AND INDEX_NAME = 'idx_items_product'
);
SET @sql := IF(@idx = 0,
  'ALTER TABLE `order_items` ADD INDEX `idx_items_product` (`product_id`, `order_id`)',
  'DO 0');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;
