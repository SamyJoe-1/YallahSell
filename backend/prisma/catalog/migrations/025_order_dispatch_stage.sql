-- 025_order_dispatch_stage.sql — a dispatch sub-stage UNDER `wfd`.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHAT THIS IS, AND WHAT IT IS NOT
-- ═════════════════════════════════════════════════════════════════════════════
--
--     A `logistic` order is BORN in `wfd`. It has no `pending`, no `processing`
--     — the call-center phase does not exist for it. So a brand-new logistic
--     order nobody has picked up yet, and one the warehouse has half-packed,
--     were the SAME state on screen and in the queue. A logistics operator
--     could not tell "untouched" from "in progress".
--
--     `dispatch_stage` is the fix: label_created -> preparing -> ready, a sub-
--     label that lives only while a `logistic` order sits in `wfd`.
--
-- IT IS NOT A STATUS.
--   * Not in the `orders.status` ENUM. Not an edge in the status machine
--     (order-status.ts `EDGES`). `ck_orders_status_type` is untouched.
--   * Never a billing point, never a stock trigger. `settle()` / `applyStock()`
--     do not read it. Moving it moves no money and no inventory.
--   * Every OTHER type reaches `wfd` from `confirmed` (the call centre already
--     did the work) and carries NO stage — `dispatch_stage` is NULL for
--     drop_shipping / full_operation / call_center, always. Enforced below by
--     `ck_orders_dispatch_stage`, not by convention.
--   * The `wfd -> dip` transition (parcel physically moving) clears it in the
--     same UPDATE. `dip` already reads "In Transit".
--   * Reset drops it back to `label_created` alongside everything else it
--     unwinds (handled in OrderApplyService.reset).
--
-- Kafka: a stage change is recorded through `ActivityService.record` exactly
-- like a status change — same `activity.v1` topic, same at-least-once sink,
-- same direct-write fallback. No new stream. (verb `order.dispatch_changed`.)
-- ═════════════════════════════════════════════════════════════════════════════


-- ─────────────────────────────────────────────────────────────────────────────
-- 1. The column
-- ─────────────────────────────────────────────────────────────────────────────
-- Guarded via information_schema + dynamic SQL, the same idiom 018 settled on:
-- this runner applies each file as one script with no transaction (MySQL DDL
-- auto-commits), so a file that fails halfway must be safe to re-run, and
-- `ADD COLUMN IF NOT EXISTS` is MariaDB-only syntax that MySQL rejects.
SET @dispatch_col_exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'orders'
    AND COLUMN_NAME = 'dispatch_stage'
);
SET @add_dispatch_col := IF(@dispatch_col_exists = 0,
  'ALTER TABLE `orders` ADD COLUMN `dispatch_stage` ENUM(''label_created'',''preparing'',''ready'') NULL DEFAULT NULL AFTER `status`',
  'DO 0'
);
PREPARE stmt FROM @add_dispatch_col;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;


-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Backfill
-- ─────────────────────────────────────────────────────────────────────────────
-- Any `logistic` order already sitting in `wfd` predates this feature. It is
-- not "untouched" — it has been in the queue — so it starts at `ready`, the
-- furthest-along stage, rather than reading as brand-new. New logistic orders
-- get `label_created` from the application on creation.
-- (No rows match today — the order-creation path is not built yet — but the
-- statement is correct for the day it is, and harmless now.)
UPDATE `orders`
   SET `dispatch_stage` = 'ready'
 WHERE `type` = 'logistic'
   AND `status` = 'wfd'
   AND `dispatch_stage` IS NULL;


-- ─────────────────────────────────────────────────────────────────────────────
-- 3. The constraint — the column cannot lie about where it applies
-- ─────────────────────────────────────────────────────────────────────────────
-- A non-NULL `dispatch_stage` on anything but a `logistic` order in `wfd` is a
-- bug, and this makes it an unstorable one rather than a thing code must
-- remember to check. Mirrors how `ck_orders_status_type` pins status to phase.
SET @dispatch_ck_exists := (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'orders'
    AND CONSTRAINT_NAME = 'ck_orders_dispatch_stage'
);
SET @add_dispatch_ck := IF(@dispatch_ck_exists = 0,
  'ALTER TABLE `orders` ADD CONSTRAINT `ck_orders_dispatch_stage` CHECK (`dispatch_stage` IS NULL OR (`type` = ''logistic'' AND `status` = ''wfd''))',
  'DO 0'
);
PREPARE stmt FROM @add_dispatch_ck;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;


-- ─────────────────────────────────────────────────────────────────────────────
-- 4. The index — the logistics queue splits `wfd` by stage
-- ─────────────────────────────────────────────────────────────────────────────
-- "Show me untouched shipments" vs "…the ones in progress" is a predicate the
-- logistics operator runs on every page load, and this table is millions of
-- rows within a year. `dispatch_stage` is written once at creation and moved
-- two or three times over a parcel's life, then read on every list render —
-- inserts << selects/updates, so it earns an index (doctrine §5).
--
-- Shape mirrors `idx_orders_queue` with `dispatch_stage` spliced in before the
-- sort key, so the sub-queue stays a pure index range scan:
--   WHERE deleted_at IS NULL AND status = 'wfd' AND dispatch_stage = ?
--   ORDER BY created_at, id
SET @dispatch_idx_exists := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'orders'
    AND INDEX_NAME = 'idx_orders_dispatch'
);
SET @add_dispatch_idx := IF(@dispatch_idx_exists = 0,
  'ALTER TABLE `orders` ADD INDEX `idx_orders_dispatch` (`deleted_at`, `status`, `dispatch_stage`, `created_at`, `id`)',
  'DO 0'
);
PREPARE stmt FROM @add_dispatch_idx;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
