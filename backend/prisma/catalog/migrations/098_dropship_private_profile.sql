-- 098 — Private drop-shipping profiles.
--
-- A PRIVATE (public = 0) profile with operation = 'dropshipping' may switch the
-- call-center phase or the logistics phase OFF for the marketer it was
-- negotiated with, and carries his own fee amounts. Those amounts REPLACE the
-- country_fees legs (delivery / RTO / call-center) inside settle() — they are
-- never charged on top.
--
-- ▲ WHERE THE PROFILE LIVES ON THE ORDER: `orders.drop_profile_id`, a NEW
--   column. `orders.fee_profile_id` stays NULL on every drop-shipping order, so
--   `ck_orders_dropship` is UNTOUCHED and every existing "fee_profile_id IS NULL
--   means drop-shipping" check keeps meaning exactly that. The service-fee
--   accrual (`accrueFee`, keyed on fee_profile_id) therefore stays off for these
--   orders by construction — no double charging.
--
-- ▲ ADDITIVE AND BEHAVIOUR-PRESERVING. Every new column defaults to "phase on"
--   / NULL, so every existing profile and order reads exactly as before.
--   Nothing is backfilled, no row is rewritten, no existing CHECK is changed.
--
-- ▲ RE-RUNNABLE (guarded on information_schema, same pattern as 032). Apply with
--   `npm run catalog:migrate` — NEVER with --baseline (see
--   catalog-migration-baseline-damage).

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. profile_fees — the switches
-- ─────────────────────────────────────────────────────────────────────────────
SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'profile_fees'
             AND COLUMN_NAME = 'call_center_on');
SET @s := IF(@c = 0,
  'ALTER TABLE `profile_fees` ADD COLUMN `call_center_on` tinyint(1) NOT NULL DEFAULT 1, ADD COLUMN `logistic_on` tinyint(1) NOT NULL DEFAULT 1',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'profile_fees'
             AND CONSTRAINT_NAME = 'ck_pfees_phases');
SET @s := IF(@c = 0,
  'ALTER TABLE `profile_fees` ADD CONSTRAINT `ck_pfees_phases` CHECK (
     (`call_center_on` = 1 OR `logistic_on` = 1)
     AND (`operation` = ''dropshipping'' OR (`call_center_on` = 1 AND `logistic_on` = 1))
   )',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. orders — the profile pointer and the FROZEN copy of the switches (policy
--    is frozen at creation; the profile may be edited later, a live shipment
--    must not change shape under it)
-- ─────────────────────────────────────────────────────────────────────────────
SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders'
             AND COLUMN_NAME = 'drop_profile_id');
SET @s := IF(@c = 0,
  'ALTER TABLE `orders`
     ADD COLUMN `drop_profile_id` int unsigned DEFAULT NULL,
     ADD COLUMN `call_center_on` tinyint(1) NOT NULL DEFAULT 1,
     ADD COLUMN `logistic_on` tinyint(1) NOT NULL DEFAULT 1',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- RESTRICT/RESTRICT, not CASCADE: MySQL refuses a CHECK (ck_orders_phases below)
-- over a column whose foreign key has a CASCADE/SET NULL action (errno 3823) —
-- the same reason fk_orders_profile is RESTRICT. A first run of this file used
-- ON UPDATE CASCADE; the repair drops that FK so the re-run recreates it.
SET @c := (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS
           WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'orders'
             AND CONSTRAINT_NAME = 'fk_orders_drop_profile'
             AND (UPDATE_RULE <> 'RESTRICT' OR DELETE_RULE <> 'RESTRICT'));
SET @s := IF(@c = 1, 'ALTER TABLE `orders` DROP FOREIGN KEY `fk_orders_drop_profile`', 'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders'
             AND CONSTRAINT_NAME = 'fk_orders_drop_profile');
SET @s := IF(@c = 0,
  'ALTER TABLE `orders` ADD CONSTRAINT `fk_orders_drop_profile`
     FOREIGN KEY (`drop_profile_id`) REFERENCES `profile_fees` (`id`)
     ON DELETE RESTRICT ON UPDATE RESTRICT',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Only the profile's own orders are ever looked up through it (re-pricing, "who
-- uses this profile"); a tiny, rarely-written column.
SET @c := (SELECT COUNT(*) FROM information_schema.STATISTICS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders'
             AND INDEX_NAME = 'idx_orders_drop_profile');
SET @s := IF(@c = 0,
  'ALTER TABLE `orders` ADD KEY `idx_orders_drop_profile` (`drop_profile_id`)',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- The switches mean something ONLY on a profiled drop-shipping order, and at
-- least one phase must be on.
SET @c := (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders'
             AND CONSTRAINT_NAME = 'ck_orders_phases');
SET @s := IF(@c = 0,
  'ALTER TABLE `orders` ADD CONSTRAINT `ck_orders_phases` CHECK (
     (`call_center_on` = 1 AND `logistic_on` = 1)
     OR (`type` = ''drop_shipping'' AND `drop_profile_id` IS NOT NULL
         AND (`call_center_on` = 1 OR `logistic_on` = 1))
   )',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;
