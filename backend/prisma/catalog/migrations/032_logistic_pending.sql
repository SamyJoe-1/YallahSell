-- 032_logistic_pending.sql — give `logistic` a `pending`, so stock has ONE gate.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHY
-- ═════════════════════════════════════════════════════════════════════════════
-- Stock leaves the shelf on the way INTO `wfd`. A `logistic` order was BORN at
-- `wfd` (016 / INITIAL_STATUS), so for that type there was no edge to hang the
-- check on and therefore no gate at all:
--
--   • it could not be refused for being out of stock — there was no transition
--     to refuse;
--   • `order-create` and `order-import` deliberately move no stock (see
--     order-intake.ts), so a logistic order reached `wfd` holding nothing;
--   • every other type deducted at `confirmed`, which put the same rule in two
--     places with two different answers.
--
-- Starting `logistic` at `pending` restores the edge. `pending → wfd` becomes
-- the same gate as `confirmed → wfd`, so all three stock-bearing types deduct
-- at exactly one status, and a 2,000-row import creating rows at `pending`
-- moves nothing whatever its type.
--
-- ─────────────────────────────────────────────────────────────────────────────
-- WHAT THIS DOES *NOT* NEED
-- ─────────────────────────────────────────────────────────────────────────────
-- No data backfill. `wfd` stays legal for `logistic`, so every existing
-- logistic order sitting in `wfd` remains valid exactly as it is — this widens
-- the constraint, it does not move any row. Orders created from here on start
-- one status earlier.
--
-- No change to `ck_orders_dispatch_stage`: it already reads
-- `dispatch_stage IS NULL OR (type = 'logistic' AND status = 'wfd')`, and a
-- logistic order at `pending` carries a NULL stage (dispatchStageOnEnter
-- returns null for it), which that constraint already permits. The stage is
-- stamped `label_created` by the application when the order ENTERS `wfd`.
-- ═════════════════════════════════════════════════════════════════════════════


-- ─────────────────────────────────────────────────────────────────────────────
-- ck_orders_status_type — add `pending` to the logistic arm
-- ─────────────────────────────────────────────────────────────────────────────
-- Guarded DROP: this file must be re-runnable after a partial failure, and
-- dropping a constraint that is not there aborts the migration.
--
-- `DROP CONSTRAINT`, not `DROP CHECK`. The latter is MySQL-only syntax and this
-- schema runs on MariaDB 10.4 in development, where it is a parse error —
-- `DROP CONSTRAINT` is understood by both (MariaDB 10.2.22+, MySQL 8.0.19+),
-- so the same file applies on either engine. Worth stating because migration
-- 025 reached for the same information_schema guard and it is easy to assume
-- the DDL beside it is equally portable.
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

-- The status machine, by phase — `pending` is now the intake state of EVERY
-- type rather than a call-center state. `logistic` still never sees the
-- call-center working statuses (processing / no_answer / duplicated /
-- confirmed): it has no call centre, it has an inbox.
ALTER TABLE `orders`
  ADD CONSTRAINT `ck_orders_status_type` CHECK (
    (`type` = 'call_center' AND `status` IN
        ('pending','processing','no_answer','duplicated','cancelled','confirmed'))
    OR (`type` = 'logistic' AND `status` IN
        ('pending','wfd','dip','delivered','returned','cancelled'))
    OR `type` IN ('drop_shipping','full_operation')
  );
