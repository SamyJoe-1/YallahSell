-- 027_order_assigned_at.sql — when the current operator was put on the order.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHAT THIS IS
-- ═════════════════════════════════════════════════════════════════════════════
--   `orders.agent_id` already says WHO owns the order. The queue's Agent column
--   now wants to show WHEN they were handed it, under the name. There was no
--   column for that — the assign path only ever wrote `agent_id` — so this adds
--   one.
--
--   Written by `OrderMutationsService.assign`: stamped `NOW()` when an operator
--   is set, reset to NULL when the operator is cleared. Nothing else touches it.
--
-- NOT INDEXED, on purpose (doctrine §5).
--   It is DISPLAYED, never filtered, sorted or joined on. "My Orders" scopes on
--   `agent_id` (indexed), not on this. inserts/updates ≈ every assign, reads
--   only ever as a column value on a row already fetched — an index here would
--   be pure write tax for zero read benefit.
--
-- Existing rows stay NULL. There is no assign history to backfill from — the
-- order-creation and assign paths went live in this same batch of work — so a
-- NULL simply renders as the name with no date until the order is next
-- (re)assigned. Correct, not a gap.
-- ═════════════════════════════════════════════════════════════════════════════

-- Guarded via information_schema + dynamic SQL — the same idiom 018/025 settled
-- on: the runner applies each file as one non-transactional script (MySQL DDL
-- auto-commits), so a file that fails halfway must be safe to re-run, and
-- `ADD COLUMN IF NOT EXISTS` is MariaDB-only syntax MySQL rejects.
SET @assigned_at_col_exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'orders'
    AND COLUMN_NAME = 'assigned_at'
);
SET @add_assigned_at_col := IF(@assigned_at_col_exists = 0,
  'ALTER TABLE `orders` ADD COLUMN `assigned_at` TIMESTAMP NULL DEFAULT NULL AFTER `agent_id`',
  'DO 0'
);
PREPARE stmt FROM @add_assigned_at_col;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
