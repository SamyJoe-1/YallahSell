-- 130 - Billing on agency (spec docs/agency/ P5).
--
-- orders.fee_payer_id : who is CHARGED the per-order fees. NULL = the merchant
--   (every existing order, and every order of a merchant whose agency has the
--   switch OFF). Set = the agency pays them. FROZEN at creation, exactly like
--   finance_managed / deduct_cost / fee_free: flipping the agency switch later
--   affects new orders only, and a re-settle always gives the same answer.
--   No backfill (NULL is correct for all history).
--
-- wallet_txn.kind gains agency_fee : the agency side of one settled order, a
--   NEGATIVE row (the fees it owes), source_user_id = the merchant.
--
-- Re-runnable.

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'fee_payer_id');
SET @s := IF(@c = 0, 'ALTER TABLE `orders` ADD COLUMN `fee_payer_id` BIGINT NULL, ALGORITHM=INPLACE, LOCK=NONE', 'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Rides: "orders whose fees this agency owes" (wallet Total Fees, drop-shipping snapshot arm).
SET @c := (SELECT COUNT(*) FROM information_schema.STATISTICS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND INDEX_NAME = 'idx_orders_fee_payer');
SET @s := IF(@c = 0, 'CREATE INDEX `idx_orders_fee_payer` ON `orders` (`fee_payer_id`, `finance_settled_at`, `id`)', 'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'wallet_txn' AND COLUMN_NAME = 'kind'
             AND COLUMN_TYPE LIKE '%agency_fee%');
SET @s := IF(@c = 0,
  'ALTER TABLE `wallet_txn` MODIFY COLUMN `kind` ENUM(''order'',''adjustment'',''payout'',''refund'',''commission'',''store_fee'',''agency_fee'') NOT NULL DEFAULT ''order''',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;
