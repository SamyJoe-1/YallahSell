-- 064_integration_salla.sql — Salla (salla.sa) as a fifth integration platform.
--
-- Salla is a PUSH integration, same family as Shopify/EasyOrder: the merchant
-- (or Salla's app partner team) is given a webhook URL, and Salla POSTs an
-- `order.created` event to it. Only that event becomes an order.
--
--   integration_salla     the store: name, storefront URL, the PLATFORM-ASSERTED
--                         `merchant_id` (Salla sends it as `merchant` in every
--                         payload — the same identity role as shop_domain), and
--                         an optional sealed webhook secret used to verify
--                         `X-Salla-Signature` / the Token strategy.
--   integrations.salla_id the fifth target FK; ck_int_target rewritten so
--                         EXACTLY ONE of five targets is set and it is the one
--                         `type` names. ck_int_secret: salla is a push type.
--   integration_intake_job.source gains 'salla'.
--
-- Every step is guarded so a half-applied file re-runs clean (the 051 idiom; no
-- SIGNAL / compound blocks — MariaDB rejects them under the prepared protocol).

-- 1. The platform table ------------------------------------------------------
CREATE TABLE IF NOT EXISTS `integration_salla` (
  `id`                 int unsigned NOT NULL AUTO_INCREMENT,
  `user_id`            bigint unsigned NOT NULL,
  `store_name`         varchar(160) NOT NULL,
  `storefront_url`     varchar(512) DEFAULT NULL,
  -- Salla's numeric merchant/store id, read from the FIRST inbound payload.
  -- NULL until then; MySQL treats NULLs as distinct, and UNIQUE makes a claimed
  -- store un-claimable by a second connection (duplicate-store detection).
  `merchant_id`        bigint unsigned DEFAULT NULL,
  -- AES-256-GCM sealed (SecretBox). The webhook secret / token Salla shows the
  -- merchant when the webhook is created. Optional: without it the URL secret
  -- alone authenticates (logged as a weaker posture, same as Shopify).
  `webhook_secret_enc` varbinary(1024) DEFAULT NULL,
  `created_at`         timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`         timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_salla_merchant` (`merchant_id`),
  KEY `idx_salla_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. integrations.type enum (idempotent: MODIFY to the same list is a no-op) --
ALTER TABLE `integrations`
  MODIFY `type` enum('google-sheet','shopify','easy-order','custom','salla') NOT NULL;

-- 3. integrations.salla_id + index + FK (each guarded) -----------------------
SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'integrations' AND COLUMN_NAME = 'salla_id');
SET @sql := IF(@has_col = 0,
  'ALTER TABLE `integrations` ADD COLUMN `salla_id` int unsigned DEFAULT NULL AFTER `google_sheet_id`',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_idx := (SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'integrations' AND INDEX_NAME = 'idx_int_salla');
SET @sql := IF(@has_idx = 0,
  'ALTER TABLE `integrations` ADD KEY `idx_int_salla` (`salla_id`)', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_fk := (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'integrations' AND CONSTRAINT_NAME = 'fk_int_salla');
SET @sql := IF(@has_fk = 0,
  'ALTER TABLE `integrations` ADD CONSTRAINT `fk_int_salla` FOREIGN KEY (`salla_id`) REFERENCES `integration_salla` (`id`) ON DELETE CASCADE',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 4. ck_int_target — exactly one of FIVE targets, the one `type` names --------
SET @target_ok := (SELECT COUNT(*) FROM information_schema.CHECK_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'ck_int_target'
    AND CHECK_CLAUSE LIKE '%salla%');
SET @target_exists := (SELECT COUNT(*) FROM information_schema.CHECK_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'ck_int_target');
SET @sql := IF(@target_ok = 0 AND @target_exists > 0,
  'ALTER TABLE `integrations` DROP CONSTRAINT `ck_int_target`', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(@target_ok = 0,
  CONCAT('ALTER TABLE `integrations` ADD CONSTRAINT `ck_int_target` CHECK (',
    '(`type` = ''shopify''      AND `shopify_id`      IS NOT NULL AND `easy_order_id` IS NULL AND `custom_id` IS NULL AND `google_sheet_id` IS NULL AND `salla_id` IS NULL) OR ',
    '(`type` = ''easy-order''   AND `easy_order_id`   IS NOT NULL AND `shopify_id`    IS NULL AND `custom_id` IS NULL AND `google_sheet_id` IS NULL AND `salla_id` IS NULL) OR ',
    '(`type` = ''custom''       AND `custom_id`       IS NOT NULL AND `shopify_id`    IS NULL AND `easy_order_id` IS NULL AND `google_sheet_id` IS NULL AND `salla_id` IS NULL) OR ',
    '(`type` = ''google-sheet'' AND `google_sheet_id` IS NOT NULL AND `shopify_id`    IS NULL AND `easy_order_id` IS NULL AND `custom_id` IS NULL AND `salla_id` IS NULL) OR ',
    '(`type` = ''salla''        AND `salla_id`        IS NOT NULL AND `shopify_id`    IS NULL AND `easy_order_id` IS NULL AND `custom_id` IS NULL AND `google_sheet_id` IS NULL))'),
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ck_int_secret needs no change: `type <> 'google-sheet'` already demands a
-- secret_hash, and salla is a push type that holds one.

-- 5. Intake queue source enum -------------------------------------------------
ALTER TABLE `integration_intake_job`
  MODIFY `source` enum('shopify','easy-order','custom','google-sheet','excel','salla') NOT NULL;
