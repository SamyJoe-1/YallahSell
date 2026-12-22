-- 144_wallet_hold_note.sql — optional comment on a wallet hold (143).
--
-- Written by staff with the hold and shown to the merchant next to the held
-- amount. It lives on the hold's own row, so removing the hold removes it.
--
-- Additive, re-runnable. Moves no money.
-- Rollback: ALTER TABLE wallet_hold DROP COLUMN note;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'wallet_hold' AND COLUMN_NAME = 'note');
SET @s := IF(@c = 0,
  'ALTER TABLE `wallet_hold` ADD COLUMN `note` VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL AFTER `amount_base`',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;
