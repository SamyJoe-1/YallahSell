-- 132 — Affiliate commission TYPES.
--
-- 099 paid one fixed amount per DELIVERED order. Staff can now also pay per
-- up-sell UNIT and per cross-sell UNIT sold on a delivered order, any
-- combination of the three, each with its own amount per (affiliate, country).
--
--   amount        per delivered order        (was NOT NULL; now NULL = not paid)
--   upsell_amount per up-sell unit  (SUM(order_items.qty) WHERE kind='up_sell')
--   cross_amount  per cross-sell unit (… kind='cross_sell')
--
-- Every existing row keeps its `amount` and gets NULL in the two new columns,
-- so it pays exactly what it paid before: delivered-order commission only.
-- Still ONE wallet_txn('commission') per order+epoch — its total is the sum of
-- the enabled parts — so uq_wtxn_event, Reset and Refund are untouched.
--
-- ADDITIVE for data; the CHECK is replaced (a row needs at least one amount,
-- every present amount > 0). Each step is guarded, so a re-run is harmless.
--
-- Apply with `npm run catalog:migrate` — NEVER with --baseline. Then
-- `npm run catalog:generate` and restart the backend (schema.gql).

-- 132.1 — drop the old per-order CHECK only where it exists (some databases never
-- got it; MySQL 8 has no DROP CONSTRAINT IF EXISTS).
SET @has_ck := (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'affiliate_commission_rates'
    AND CONSTRAINT_NAME = 'ck_acr_amount' AND CONSTRAINT_TYPE = 'CHECK');
SET @sql := IF(@has_ck > 0,
  'ALTER TABLE `affiliate_commission_rates` DROP CONSTRAINT `ck_acr_amount`',
  'SELECT "132.1 skipped: ck_acr_amount not present"');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 132.2 — the columns.
SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'affiliate_commission_rates'
    AND COLUMN_NAME = 'upsell_amount');
SET @sql := IF(@has_col = 0,
  'ALTER TABLE `affiliate_commission_rates`
     MODIFY COLUMN `amount` DECIMAL(12,2) NULL,
     ADD COLUMN `upsell_amount` DECIMAL(12,2) NULL AFTER `amount`,
     ADD COLUMN `cross_amount`  DECIMAL(12,2) NULL AFTER `upsell_amount`',
  'SELECT "132.2 skipped: columns already present"');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 132.3 — the new CHECK (a row needs one amount at least; every present one > 0).
SET @has_ck2 := (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'affiliate_commission_rates'
    AND CONSTRAINT_NAME = 'ck_acr_amount' AND CONSTRAINT_TYPE = 'CHECK');
SET @sql := IF(@has_ck2 = 0,
  'ALTER TABLE `affiliate_commission_rates` ADD CONSTRAINT `ck_acr_amount` CHECK (
     (`amount` IS NULL OR `amount` > 0)
     AND (`upsell_amount` IS NULL OR `upsell_amount` > 0)
     AND (`cross_amount` IS NULL OR `cross_amount` > 0)
     AND (`amount` IS NOT NULL OR `upsell_amount` IS NOT NULL OR `cross_amount` IS NOT NULL))',
  'SELECT "132.3 skipped: ck_acr_amount already present"');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
