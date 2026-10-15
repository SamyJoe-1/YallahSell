-- 075_bank_account_country_code.sql — a bank account's country is a plain ISO code.
--
-- WHY
--   `merchant_bank_account.country_id` was a soft reference to the `countries`
--   table, which lists the markets we SHIP to. A bank's country is unrelated to
--   that list, so the Add/Edit form could only offer markets we happened to have
--   and every list had to join `countries` to show a name. It now stores the
--   ISO-3166 alpha-2 code directly (CHAR(2)); names come from a static world
--   list in the app. No join, no FK, no dependency on a market being active.
--
-- EXISTING ROWS
--   Handled here, in the same migration: the code is copied from the country the
--   row already pointed at BEFORE `country_id` is dropped. A row with NULL
--   country_id (or one whose country was since hard-deleted) stays NULL — "not
--   stated" is a valid value, exactly as before.
--
-- NOT re-runnable (plain ADD/DROP COLUMN; production is MySQL) — the runner
-- applies it once.

ALTER TABLE `merchant_bank_account`
  ADD COLUMN `country_code` CHAR(2) CHARACTER SET ascii COLLATE ascii_general_ci NULL AFTER `holder_name`;

UPDATE `merchant_bank_account` b
  JOIN `countries` c ON c.`id` = b.`country_id`
   SET b.`country_code` = UPPER(c.`code`)
 WHERE b.`country_id` IS NOT NULL
   AND CHAR_LENGTH(c.`code`) = 2;

ALTER TABLE `merchant_bank_account`
  DROP COLUMN `country_id`;
