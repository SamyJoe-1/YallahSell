-- 097_sku_list_account.sql — which QS account a physical SKU lives on.
--
-- WHY
--   A country can hold several QS accounts (priority order). Until now the QS
--   stock sync asked all of them for every SKU and forgot the answer, so nobody
--   could tell which account a SKU belonged to, and a SKU that lives on one
--   known account was still searched on all of them.
--
--   sku_list.account_id = the QS account (qs_accounts.id) this physical SKU is on.
--     NULL        not linked yet — sync asks every enabled account of the country.
--     set         sync asks ONLY that account for this SKU.
--   Written by the QS stock sync (on every hit, applied with the scan) and by an
--   admin through the Account cell on /stock-management (stock.sync).
--
-- ADMIN-ONLY: never selected for a merchant; the GraphQL field is null for them.
--
-- ON DELETE SET NULL: removing a QS account must not delete SKUs, it just
--   un-links them. Plain ADD COLUMN — the migration runner applies it once.

ALTER TABLE `sku_list`
  ADD COLUMN `account_id` INT UNSIGNED NULL AFTER `stock`,
  ADD KEY `idx_sku_list_account` (`account_id`),
  ADD CONSTRAINT `fk_sku_list_account` FOREIGN KEY (`account_id`)
    REFERENCES `qs_accounts` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;
