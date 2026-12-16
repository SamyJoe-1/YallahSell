-- 141_manual_wallet_txn.sql — staff-created transactions on both wallets.
--
--   compensate  +amount   raises the available balance
--   deduct      -amount   lowers it
--
-- Always approved, no order behind them. `details` is the staff's own list
-- [{key, value}], `proof_path` the optional attachment, `idem_key` the form's key
-- (a retry never pays twice).
--
-- Additive, every step guarded, so a half-applied run can simply be run again.
-- Rollback (only while no such row exists): drop the three wallet_txn columns, the
-- trader `details` column and the new checks, then MODIFY both enums back.

-- ── 1. Merchant wallet ──────────────────────────────────────────────────────
SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'wallet_txn' AND COLUMN_NAME = 'kind'
             AND COLUMN_TYPE LIKE '%compensate%');
SET @s := IF(@c = 0,
  'ALTER TABLE `wallet_txn` MODIFY COLUMN `kind` ENUM(''order'',''adjustment'',''payout'',''refund'',''commission'',''store_fee'',''agency_fee'',''compensate'',''deduct'') NOT NULL DEFAULT ''order''',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'wallet_txn' AND COLUMN_NAME = 'idem_key');
SET @s := IF(@c = 0,
  'ALTER TABLE `wallet_txn` ADD COLUMN `details` JSON NULL, ADD COLUMN `proof_path` VARCHAR(500) NULL, ADD COLUMN `idem_key` VARCHAR(64) NULL, ADD UNIQUE KEY `uq_wtxn_idem` (`idem_key`)',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'wallet_txn' AND CONSTRAINT_NAME = 'ck_wtxn_manual_shape');
SET @s := IF(@c = 0,
  'ALTER TABLE `wallet_txn` ADD CONSTRAINT `ck_wtxn_manual_shape` CHECK (`kind` NOT IN (''compensate'',''deduct'') OR (`order_id` IS NULL AND `epoch` IS NULL AND `status` = ''approved'' AND ((`kind` = ''compensate'' AND `gross_base` > 0) OR (`kind` = ''deduct'' AND `gross_base` < 0))))',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ── 2. Trader wallet ────────────────────────────────────────────────────────
SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'trader_wallet_txn' AND COLUMN_NAME = 'kind'
             AND COLUMN_TYPE LIKE '%compensate%');
SET @s := IF(@c = 0,
  'ALTER TABLE `trader_wallet_txn` MODIFY COLUMN `kind` ENUM(''order'',''refund'',''withdrawal'',''compensate'',''deduct'') NOT NULL',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'trader_wallet_txn' AND COLUMN_NAME = 'details');
SET @s := IF(@c = 0, 'ALTER TABLE `trader_wallet_txn` ADD COLUMN `details` JSON NULL', 'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- The 140 checks only knew rows with an order, or a withdrawal.
SET @c := (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'trader_wallet_txn' AND CONSTRAINT_NAME = 'ck_twtxn_shape_141');
SET @s := IF(@c = 0,
  'ALTER TABLE `trader_wallet_txn` DROP CONSTRAINT `ck_twtxn_shape`, DROP CONSTRAINT `ck_twtxn_sign`, ADD CONSTRAINT `ck_twtxn_shape_141` CHECK ((`kind` IN (''withdrawal'',''compensate'',''deduct'') AND `order_id` IS NULL AND `epoch` IS NULL) OR (`kind` IN (''order'',''refund'') AND `order_id` IS NOT NULL AND `epoch` IS NOT NULL)), ADD CONSTRAINT `ck_twtxn_sign_141` CHECK ((`kind` = ''order'' AND `gross_src` >= 0 AND `gross_base` >= 0) OR (`kind` IN (''refund'',''withdrawal'') AND `gross_src` <= 0 AND `gross_base` <= 0) OR (`kind` = ''compensate'' AND `status` = ''approved'' AND `gross_src` > 0 AND `gross_base` > 0) OR (`kind` = ''deduct'' AND `status` = ''approved'' AND `gross_src` < 0 AND `gross_base` < 0))',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;
