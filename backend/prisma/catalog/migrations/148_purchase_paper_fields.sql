-- 148 - Order Purchases: what the printed papers show and we did not store.
--
--   purchase_suppliers.bank_details   JSON: bankName, accountName, accountNumber,
--                                     swift, iban. Hidden like the phone.
--   purchase_payments.reference       the bank's or the supplier's own number
--
-- Two empty columns on purchase tables; nothing else changes.
-- Rollback: drop both columns.
--
-- Re-runnable.

SET @s = IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'purchase_suppliers' AND COLUMN_NAME = 'bank_details') = 0,
  'ALTER TABLE `purchase_suppliers` ADD COLUMN `bank_details` JSON NULL AFTER `currency_code`',
  'DO 0');
PREPARE q FROM @s; EXECUTE q; DEALLOCATE PREPARE q;

SET @s = IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'purchase_payments' AND COLUMN_NAME = 'reference') = 0,
  'ALTER TABLE `purchase_payments` ADD COLUMN `reference` VARCHAR(100) NULL AFTER `paid_at`',
  'DO 0');
PREPARE q FROM @s; EXECUTE q; DEALLOCATE PREPARE q;
