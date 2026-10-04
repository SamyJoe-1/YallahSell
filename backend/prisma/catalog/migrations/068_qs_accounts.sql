-- 068_qs_accounts.sql — QS Integration: ONE QS ACCOUNT PER COUNTRY.
--
-- Until now QS was a single account in `qs_settings`. Each country we ship to has
-- its own QS account (own credentials, own stock, own AWB space), so credentials
-- move into `qs_accounts`, keyed by country. An order is only sent to QS when ITS
-- country has an enabled account; otherwise that country has no QS integration
-- and its orders move WFD → DIP like any other.
--
-- `qs_settings` keeps the GLOBAL parts only (master switch, cron, status words,
-- system user). Its credential / country_codes columns are left in place, unused,
-- so this migration drops nothing.
--
-- NOT re-runnable (plain ADD COLUMN: production is MySQL, which has no
-- ADD COLUMN IF NOT EXISTS) — the migration runner applies it exactly once.

CREATE TABLE IF NOT EXISTS `qs_accounts` (
  `id`                INT UNSIGNED    NOT NULL AUTO_INCREMENT,
  -- ISO-2, matches countries.code. UNIQUE = one QS account per country.
  `country_code`      CHAR(2)         NOT NULL,
  `label`             VARCHAR(80)     NULL,
  -- Per-account off switch (the global master switch is in qs_settings).
  `enabled`           TINYINT(1)      NOT NULL DEFAULT 1,
  `base_url`          VARCHAR(190)    NOT NULL DEFAULT 'https://erp.quick-silver.express',
  `account_number`    VARCHAR(120)    NOT NULL,
  `access_token_enc`  VARBINARY(512)  NOT NULL,
  `timeout_ms`        INT UNSIGNED    NOT NULL DEFAULT 20000,
  `last_test_at`      TIMESTAMP       NULL,
  `last_test_ok`      TINYINT(1)      NULL,
  `last_test_message` VARCHAR(500)    NULL,
  `updated_by`        BIGINT          NULL,
  `created_at`        TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`        TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_qs_acc_country` (`country_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Carry the existing single account over, as the first country of its scope
-- (QS was Saudi-only: SA when no scope was set).
INSERT INTO `qs_accounts`
  (`country_code`, `label`, `enabled`, `base_url`, `account_number`, `access_token_enc`,
   `timeout_ms`, `last_test_at`, `last_test_ok`, `last_test_message`)
SELECT
  UPPER(COALESCE(NULLIF(TRIM(SUBSTRING_INDEX(`country_codes`, ',', 1)), ''), 'SA')),
  NULL, 1, `base_url`, `account_number`, `access_token_enc`,
  `timeout_ms`, `last_test_at`, `last_test_ok`, `last_test_message`
FROM `qs_settings`
WHERE `id` = 1 AND `account_number` IS NOT NULL AND `access_token_enc` IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM `qs_accounts`);

ALTER TABLE `qs_shipments` ADD COLUMN `account_id` INT UNSIGNED NULL AFTER `epoch`;
ALTER TABLE `qs_call_log`  ADD COLUMN `account_id` INT UNSIGNED NULL AFTER `order_id`;

-- Everything pushed so far went through the one account that now exists.
UPDATE `qs_shipments` SET `account_id` = (SELECT MIN(`id`) FROM `qs_accounts`)
 WHERE `account_id` IS NULL;
