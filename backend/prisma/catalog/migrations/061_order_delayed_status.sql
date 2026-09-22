-- 061_order_delayed_status.sql — new order status `delayed` + `delayed_to`.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHY
-- ═════════════════════════════════════════════════════════════════════════════
-- A call-centre agent who reaches the customer but cannot commit them yet
-- ("call me back next Tuesday") today has nowhere to put the order except
-- leaving it in `processing` with no record of when to try again, or parking
-- it in `no_answer`, which is a lie — the customer WAS reached.
--
-- `delayed` is a pure clone of `processing` in the status machine
-- (order-status.ts: same phase, same items-editable window, same
-- `orders.status.advance` permission, never a stock or billing point) reached
-- ONLY from `processing`, with outgoing edges that mirror `processing`'s own
-- EXACTLY (no_answer / duplicated / cancelled / confirmed) — not the narrower
-- `{cancelled, confirmed}` set the old Laravel app used.
--
-- `delayed_to` is the one piece of information the state itself does not
-- carry: the date the agent promised to call back. FORWARD-looking, unlike
-- every other milestone column on this table (`confirmed_at`, `delivered_at`,
-- …), which is why it is a plain nullable DATE and not a `*_at` timestamp.
-- Required on entry to `delayed`, cleared back to NULL the moment the order
-- leaves it — enforced in OrderMutationsService.transition(), not by a CHECK,
-- because "required" here is a UI-facing validation error, not a data
-- integrity fact the app could not have produced.
--
-- WRITE PATH: OrderMutationsService.transition() stamps/clears `delayed_to`
-- alongside the status write, inside the same conditional UPDATE.
--
-- Guarded via information_schema + dynamic SQL — the runner applies each file
-- as one non-transactional script, so every statement must be safe to re-run.
-- ═════════════════════════════════════════════════════════════════════════════


-- ─────────────────────────────────────────────────────────────────────────────
-- 1. orders.status — widen the ENUM to add `delayed`
-- ─────────────────────────────────────────────────────────────────────────────
-- Adding an ENUM member never renames or reorders the existing ones (MySQL
-- assigns each label a fixed internal index; this file only appends), so no
-- existing row's stored value changes meaning. Safe to MODIFY in place, no
-- data rewrite.
SET @has_delayed := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders'
    AND COLUMN_NAME = 'status'
    AND COLUMN_TYPE LIKE '%''delayed''%'
);
SET @sql := IF(@has_delayed = 0,
  'ALTER TABLE `orders` MODIFY COLUMN `status` ENUM(
     ''pending'',''processing'',''no_answer'',''duplicated'',''cancelled'',''confirmed'',
     ''wfd'',''dip'',''delivered'',''returned'',''delayed''
   ) NOT NULL',
  'DO 0');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;


-- ─────────────────────────────────────────────────────────────────────────────
-- 2. ck_orders_status_type — let the call-centre phase reach `delayed`
-- ─────────────────────────────────────────────────────────────────────────────
-- Guarded DROP, same reasoning as 032: `DROP CONSTRAINT` (not `DROP CHECK`,
-- which is MySQL-only) so this file applies unchanged on either engine, and it
-- must be re-runnable after a partial failure.
SET @ck_exists := (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
   WHERE CONSTRAINT_SCHEMA = DATABASE()
     AND TABLE_NAME = 'orders'
     AND CONSTRAINT_NAME = 'ck_orders_status_type'
);
SET @drop_ck := IF(@ck_exists = 1,
  'ALTER TABLE `orders` DROP CONSTRAINT `ck_orders_status_type`',
  'DO 0'
);
PREPARE stmt FROM @drop_ck;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- `logistic` is untouched: it never sees `processing` either, so it never
-- sees `delayed`. `drop_shipping` / `full_operation` are unconstrained here
-- (their legality already comes from EDGES/TYPE_EDGES in the application).
ALTER TABLE `orders`
  ADD CONSTRAINT `ck_orders_status_type` CHECK (
    (`type` = 'call_center' AND `status` IN
        ('pending','processing','no_answer','duplicated','cancelled','confirmed','delayed'))
    OR (`type` = 'logistic' AND `status` IN
        ('pending','wfd','dip','delivered','returned','cancelled'))
    OR `type` IN ('drop_shipping','full_operation')
  );


-- ─────────────────────────────────────────────────────────────────────────────
-- 3. orders.delayed_to — the call-back date
-- ─────────────────────────────────────────────────────────────────────────────
-- No index: this is a display/validation field, never filtered or sorted on
-- today (doctrine §5 — index only when selects/updates on the column exceed
-- inserts). Add one later if a "delayed orders due today" view is built.
SET @col := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders'
    AND COLUMN_NAME = 'delayed_to'
);
SET @sql := IF(@col = 0,
  'ALTER TABLE `orders` ADD COLUMN `delayed_to` DATE NULL DEFAULT NULL AFTER `cancel_reason_id`',
  'DO 0');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;
