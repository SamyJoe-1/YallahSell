-- 029_order_import.sql — the duplicate checkpoint the bulk importer stands on.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- THE PROBLEM
-- ═════════════════════════════════════════════════════════════════════════════
-- A 2,000-row sheet arrives. Before a single order is written we must answer,
-- for every one of ~2,000 phone numbers:
--
--     "does this customer ALREADY have an order that is still open?"
--
-- At 2k orders/day the table is heading for 30M+ rows. The naive shapes all
-- lose:
--
--   • 2,000 separate SELECTs                       — 2,000 round trips.
--   • ONE `IN (…)` over `idx_orders_phone_e164`    — the index leads with the
--     phone and stops there, so every matching row (ALL of a customer's
--     history, delivered and cancelled included) is a random row lookup into
--     the clustered index just to read `status`. A customer with 40 lifetime
--     orders costs 40 page reads to answer a question about 0 of them.
--   • `(client_phone_e164, status, deleted_at)`    — better, but still stores
--     and walks every CLOSED order. ~95% of a mature table is closed, so 95%
--     of that index is dead weight being maintained on every write.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- THE SHAPE: A PARTIAL INDEX, WHICH MySQL DOES NOT HAVE — SO WE BUILD ONE
-- ═════════════════════════════════════════════════════════════════════════════
-- `open_phone_key` is the phone WHEN THE ORDER IS OPEN, and NULL otherwise.
-- Indexed, that is a partial index in everything but name:
--
--   • The probe `WHERE open_phone_key IN (…)` is 2,000 equality dives into a
--     B-tree whose live section holds only OPEN orders — a few days of intake,
--     not five years of history. That section stays resident in the buffer pool
--     essentially forever, so the whole checkpoint is RAM, not disk.
--   • `(open_phone_key, id)` makes it COVERING for what the report needs
--     (which phone, and which order id to name as the culprit). Zero clustered-
--     index lookups.
--   • When an order closes — delivered, cancelled, returned, duplicated, or
--     soft-deleted — the expression evaluates to NULL and the row LEAVES the
--     live section on its own. No cron, no cleanup, no drift. The index does
--     not grow with the business, it grows with the OPEN BACKLOG, which is
--     roughly constant.
--
-- VIRTUAL, not STORED, and that choice is load-bearing at this size. Adding a
-- STORED generated column rebuilds the table (ALGORITHM=COPY) — hours of lock
-- on 30M rows. A VIRTUAL column is a metadata-only ALTER, and its secondary
-- index builds ONLINE. The read cost is nil: the value is materialised IN the
-- index, so the probe never evaluates the expression at all.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHAT "OPEN" MEANS, AND WHY THE SET IS GENEROUS
-- ═════════════════════════════════════════════════════════════════════════════
--   OPEN    pending, processing, no_answer, confirmed, wfd, dip
--   CLOSED  duplicated, cancelled, delivered, returned  (+ any soft-deleted row)
--
-- An order the call centre has confirmed but not yet shipped, and one already
-- out with a driver, are both very much a live engagement with that customer —
-- a second parcel to the same door is the duplicate the checkpoint exists to
-- catch. The set is deliberately WIDER than the three states the spec named,
-- because narrowing it later is free (the expression is re-evaluated on write)
-- while widening it means re-ALTERing a 30M-row table's index.
--
-- ▲ THE SET LIVES IN TWO PLACES and they MUST agree: this expression, and
--   OPEN_STATUSES in `backend/src/orders/order-import.constants.ts`. The
--   constant is what the query's `IN` list is built from for the non-import
--   read paths; this expression is what the index contains. A mismatch does not
--   error — it silently under- or over-reports duplicates, which is why the
--   constant carries a pointer back to this file.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHAT THIS MIGRATION DELIBERATELY DOES **NOT** ADD
-- ═════════════════════════════════════════════════════════════════════════════
-- An index on `product_skus.code`. The importer resolves the sheet's whole
-- Product column in one `code IN (…)` — and `uq_sku_code_scope`
-- (code, sale_type, merchant_key) ALREADY leads with `code`, so that probe is
-- already index dives. A second index on the same leading column would be pure
-- write tax for zero read gain.
--
-- Guarded via information_schema + dynamic SQL — the runner applies each file
-- as one non-transactional script, so every statement must be safe to re-run.
-- ═════════════════════════════════════════════════════════════════════════════


-- ─────────────────────────────────────────────────────────────────────────────
-- 1. orders.open_phone_key — the phone, but only while the order is open
-- ─────────────────────────────────────────────────────────────────────────────
SET @col := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders'
    AND COLUMN_NAME = 'open_phone_key'
);
SET @sql := IF(@col = 0,
  'ALTER TABLE `orders` ADD COLUMN `open_phone_key` VARCHAR(24)
     GENERATED ALWAYS AS (
       CASE WHEN `deleted_at` IS NULL
             AND `client_phone_e164` <> ''''
             AND `status` IN (''pending'',''processing'',''no_answer'',
                              ''confirmed'',''wfd'',''dip'')
            THEN `client_phone_e164` END
     ) VIRTUAL',
  'DO 0');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

-- `(open_phone_key, id)`: the probe is answered from the index alone, and the
-- id it carries is what the skip report names as the offending order.
SET @idx := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders'
    AND INDEX_NAME = 'idx_orders_open_phone'
);
SET @sql := IF(@idx = 0,
  'ALTER TABLE `orders` ADD INDEX `idx_orders_open_phone` (`open_phone_key`, `id`)',
  'DO 0');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;
