-- 125_client_stats_local_currency.sql — COD / Sales in the client's LOCAL currency.
--
-- WHY
--   The Clients pages showed COD and Sales in USD. Operators think in the order's
--   own currency (SAR, AED, KWD…), so the rollup now also stores the amounts in
--   local currency. `cod_usd` / `sales_usd` STAY: they are the one comparable unit
--   across currencies, so the table still SORTS on them.
--
-- HOW THE LOCAL FIGURE IS BUILT (see ClientStatsService)
--   `currency_code` = the currency of the row's LATEST order. Orders in that
--   currency are summed as stored (their own frozen amounts, no conversion at all
--   in the normal one-country client). An order in another currency is converted
--   through USD with ITS OWN frozen rate, then into the latest order's rate.
--
-- Existing rows are healed by `npm run clients:rebuild` (the stats signature now
-- includes these columns, so a rebuild rewrites every row).
--
-- ▲ RE-RUNNABLE. Apply with `npm run catalog:migrate` — NEVER with --baseline.

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'client_stats' AND COLUMN_NAME = 'currency_code');
SET @s := IF(@c = 0,
  'ALTER TABLE `client_stats`
     ADD COLUMN `cod_local` decimal(16,2) NOT NULL DEFAULT 0.00 AFTER `sales_usd`,
     ADD COLUMN `sales_local` decimal(16,2) NOT NULL DEFAULT 0.00 AFTER `cod_local`,
     ADD COLUMN `currency_code` char(3) NULL AFTER `sales_local`',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'client_merchant_stats' AND COLUMN_NAME = 'currency_code');
SET @s := IF(@c = 0,
  'ALTER TABLE `client_merchant_stats`
     ADD COLUMN `cod_local` decimal(16,2) NOT NULL DEFAULT 0.00 AFTER `sales_usd`,
     ADD COLUMN `sales_local` decimal(16,2) NOT NULL DEFAULT 0.00 AFTER `cod_local`,
     ADD COLUMN `currency_code` char(3) NULL AFTER `sales_local`',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Force one full rebuild at the next boot: the backfill is keyed on the sentinel
-- row (client_id 0), and the existing rows have no local amounts yet.
DELETE FROM `client_stats` WHERE `client_id` = 0;
