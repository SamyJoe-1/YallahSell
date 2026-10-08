-- 070_qs_accounts_multi.sql — QS Integration: SEVERAL QS accounts per country.
--
-- 068 allowed one account per country (UNIQUE country_code). A country may now
-- hold several, asked in `priority` order (lower first, then id): for anything
-- SKU- or AWB-related the first account that has it wins (QsAccountRouter).
--
-- NOT re-runnable (DROP INDEX / ADD COLUMN) — the migration runner applies it once.

ALTER TABLE `qs_accounts`
  DROP INDEX `uq_qs_acc_country`,
  ADD COLUMN `priority` INT NOT NULL DEFAULT 100 AFTER `label`,
  ADD KEY `idx_qs_acc_country` (`country_code`, `priority`, `id`);
