-- 062_open_phone_key_delayed.sql — widen `orders.open_phone_key` to cover
-- `delayed`, keeping it in lockstep with `OPEN_STATUSES` in
-- `backend/src/orders/order-import.constants.ts`.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHY
-- ═════════════════════════════════════════════════════════════════════════════
-- `delayed` (061_order_delayed_status.sql) is a call-centre callback — the
-- customer WAS reached and the order is very much a live engagement, exactly
-- like `processing`. Left out of the open set, a delayed order's phone number
-- would stop counting as an open engagement for the duplicate-phone dedup
-- gate, and a second parcel could be imported to the same door while the first
-- is only parked for a callback date.
--
-- The two places this set lives MUST agree (see 029_order_import.sql and the
-- doc-comment on `OPEN_STATUSES`): this file re-defines the generated
-- column's CASE expression to match the widened TS constant.
--
-- VIRTUAL, not STORED — redefining a VIRTUAL generated column's expression is
-- a metadata-only `MODIFY COLUMN`, not a table rewrite, so this is cheap even
-- heading for 30M rows. The covering index `idx_orders_open_phone` is
-- untouched; only the expression that feeds it changes.
--
-- Guarded via information_schema + dynamic SQL — the runner applies each file
-- as one non-transactional script, so every statement must be safe to re-run.
-- ═════════════════════════════════════════════════════════════════════════════


-- ─────────────────────────────────────────────────────────────────────────────
-- 1. orders.open_phone_key — add `delayed` to the CASE expression
-- ─────────────────────────────────────────────────────────────────────────────
-- Guarded on the expression itself (via GENERATION_EXPRESSION), not just
-- column existence, so this file is safe to re-run both before AND after it
-- has applied once.
SET @needs_delayed := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders'
    AND COLUMN_NAME = 'open_phone_key'
    AND GENERATION_EXPRESSION NOT LIKE '%delayed%'
);
SET @sql := IF(@needs_delayed = 1,
  'ALTER TABLE `orders` MODIFY COLUMN `open_phone_key` VARCHAR(24)
     GENERATED ALWAYS AS (
       CASE WHEN `deleted_at` IS NULL
             AND `client_phone_e164` <> ''''
             AND `status` IN (''pending'',''processing'',''delayed'',''no_answer'',
                              ''confirmed'',''wfd'',''dip'')
            THEN `client_phone_e164` END
     ) VIRTUAL',
  'DO 0');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;
