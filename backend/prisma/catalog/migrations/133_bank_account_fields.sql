-- 133_bank_account_fields.sql — dynamic bank account fields.
--
--   `merchant_bank_account.account_number` (one fixed string) becomes `fields`:
--   an ordered JSON array of {"key": "...", "value": "..."} the user names
--   himself. The FIRST entry is what every label in the app shows.
--   The payment snapshot (`account_number_snap`) becomes `fields_snap` the same
--   way. Existing values are converted to key "Account number" BEFORE the old
--   columns are dropped. A CHECK that references only a dropped column
--   (`ck_mba_acct`) is dropped by MySQL with it.
--
--   Not indexed: neither column was ever filtered or sorted on.
--   Deploy together with the new backend — the old code selects the old columns.

ALTER TABLE `merchant_bank_account`
  ADD COLUMN `fields` JSON NULL AFTER `bank_name`;

UPDATE `merchant_bank_account`
   SET `fields` = JSON_ARRAY(JSON_OBJECT('key', 'Account number', 'value', `account_number`)),
       `updated_at` = `updated_at`;

ALTER TABLE `merchant_bank_account`
  MODIFY COLUMN `fields` JSON NOT NULL,
  DROP COLUMN `account_number`;

ALTER TABLE `wallet_invoice_payment`
  ADD COLUMN `fields_snap` JSON NULL AFTER `bank_name_snap`;

UPDATE `wallet_invoice_payment`
   SET `fields_snap` = JSON_ARRAY(JSON_OBJECT('key', 'Account number', 'value', `account_number_snap`))
 WHERE `account_number_snap` IS NOT NULL;

ALTER TABLE `wallet_invoice_payment`
  DROP COLUMN `account_number_snap`;
