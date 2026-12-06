-- 136_integration_lightfunnels.sql — Lightfunnels as a sixth integration platform.
--
-- Installed from inside Lightfunnels (OAuth app), NOT from the integration wizard: the merchant
-- approves the app, lands on a one-screen setup, and our server registers the order webhook with
-- Lightfunnels itself. Orders then arrive through the same intake queue as every other source.
--
--   integration_lightfunnels  the store: name, the PLATFORM-ASSERTED `account_id` (Lightfunnels
--                             sends it as `node.account_id` in every order payload — claimed on
--                             the first one, UNIQUE so one Lightfunnels account feeds one
--                             connection). No OAuth tokens are kept: the payload carries the whole order, so
--                             nothing is read back from the API after install.
--   integrations.lightfunnels_id  the sixth target FK; ck_int_target rewritten so EXACTLY ONE of
--                             six targets is set and it is the one `type` names.
--                             ck_int_secret needs no change (push type, holds a secret).
--   integration_intake_job.source gains 'lightfunnels'.
--
-- Every step is guarded so a half-applied file re-runs clean (the 064 idiom).

-- 1. The platform table ------------------------------------------------------
CREATE TABLE IF NOT EXISTS `integration_lightfunnels` (
  `id`             int unsigned NOT NULL AUTO_INCREMENT,
  `user_id`        bigint unsigned NOT NULL,
  `store_name`     varchar(160) NOT NULL,
  `storefront_url` varchar(512) DEFAULT NULL,
  -- Lightfunnels account id (e.g. "account_..."), read from the FIRST inbound order. NULL until
  -- then; UNIQUE makes a claimed account un-claimable by a second connection.
  `account_id`     varchar(64) DEFAULT NULL,
  `created_at`     timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`     timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_lf_account` (`account_id`),
  KEY `idx_lf_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. integrations.type enum (idempotent: MODIFY to the same list is a no-op) --
ALTER TABLE `integrations`
  MODIFY `type` enum('google-sheet','shopify','easy-order','custom','salla','lightfunnels') NOT NULL;

-- 3. integrations.lightfunnels_id + index + FK (each guarded) -----------------
SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'integrations' AND COLUMN_NAME = 'lightfunnels_id');
SET @sql := IF(@has_col = 0,
  'ALTER TABLE `integrations` ADD COLUMN `lightfunnels_id` int unsigned DEFAULT NULL AFTER `salla_id`',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_idx := (SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'integrations' AND INDEX_NAME = 'idx_int_lightfunnels');
SET @sql := IF(@has_idx = 0,
  'ALTER TABLE `integrations` ADD KEY `idx_int_lightfunnels` (`lightfunnels_id`)', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_fk := (SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = 'integrations' AND CONSTRAINT_NAME = 'fk_int_lightfunnels');
SET @sql := IF(@has_fk = 0,
  'ALTER TABLE `integrations` ADD CONSTRAINT `fk_int_lightfunnels` FOREIGN KEY (`lightfunnels_id`) REFERENCES `integration_lightfunnels` (`id`) ON DELETE CASCADE',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 4. ck_int_target — exactly one of SIX targets, the one `type` names ---------
SET @target_ok := (SELECT COUNT(*) FROM information_schema.CHECK_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'ck_int_target'
    AND CHECK_CLAUSE LIKE '%lightfunnels%');
SET @target_exists := (SELECT COUNT(*) FROM information_schema.CHECK_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE() AND CONSTRAINT_NAME = 'ck_int_target');
SET @sql := IF(@target_ok = 0 AND @target_exists > 0,
  'ALTER TABLE `integrations` DROP CONSTRAINT `ck_int_target`', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @sql := IF(@target_ok = 0,
  CONCAT('ALTER TABLE `integrations` ADD CONSTRAINT `ck_int_target` CHECK (',
    '(`type` = ''shopify''      AND `shopify_id`      IS NOT NULL AND `easy_order_id` IS NULL AND `custom_id` IS NULL AND `google_sheet_id` IS NULL AND `salla_id` IS NULL AND `lightfunnels_id` IS NULL) OR ',
    '(`type` = ''easy-order''   AND `easy_order_id`   IS NOT NULL AND `shopify_id`    IS NULL AND `custom_id` IS NULL AND `google_sheet_id` IS NULL AND `salla_id` IS NULL AND `lightfunnels_id` IS NULL) OR ',
    '(`type` = ''custom''       AND `custom_id`       IS NOT NULL AND `shopify_id`    IS NULL AND `easy_order_id` IS NULL AND `google_sheet_id` IS NULL AND `salla_id` IS NULL AND `lightfunnels_id` IS NULL) OR ',
    '(`type` = ''google-sheet'' AND `google_sheet_id` IS NOT NULL AND `shopify_id`    IS NULL AND `easy_order_id` IS NULL AND `custom_id` IS NULL AND `salla_id` IS NULL AND `lightfunnels_id` IS NULL) OR ',
    '(`type` = ''salla''        AND `salla_id`        IS NOT NULL AND `shopify_id`    IS NULL AND `easy_order_id` IS NULL AND `custom_id` IS NULL AND `google_sheet_id` IS NULL AND `lightfunnels_id` IS NULL) OR ',
    '(`type` = ''lightfunnels'' AND `lightfunnels_id` IS NOT NULL AND `shopify_id`    IS NULL AND `easy_order_id` IS NULL AND `custom_id` IS NULL AND `google_sheet_id` IS NULL AND `salla_id` IS NULL))'),
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 5. Intake queue source enum -------------------------------------------------
ALTER TABLE `integration_intake_job`
  MODIFY `source` enum('shopify','easy-order','custom','google-sheet','excel','salla','lightfunnels') NOT NULL;
