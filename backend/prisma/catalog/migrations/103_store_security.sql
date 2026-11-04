-- 103 — store security hardening for open (unknown-merchant) sign-up.
--
-- (First-publish review already exists since 086: a new store is created with
--  `active = 0` until staff switch it on. No new column for it.)
-- 2. store_abuse_reports — the public "Report this store" form. Staff see the
--    open count on /stores. Never auto-suspends (that would be a weapon).
-- 3. blocked_phones — COD fraud: numbers a seller (or staff, platform-wide)
--    refuses orders from. Checked inside the order mutation against MySQL,
--    never a cache (§5.1: no mutation decision from cache).
--    `scope_key` = merchant id, or 0 for platform-wide, so one UNIQUE covers
--    both scopes and the lookup `phone = ? AND scope_key IN (0, ?)` is a probe
--    of that unique index.
-- 4. store_domains.verify_token — proof of DOMAIN OWNERSHIP by DNS TXT
--    (`_yallahsell.<host>` = token). Without it a seller could squat a domain
--    he does not own, or take over somebody's dangling CNAME. `verified_at`
--    (090) now means "TXT proven".
-- 5. media_usage — per-user upload bytes, so one account cannot fill the disk
--    every tenant shares. Decided by an atomic conditional UPDATE.
-- Re-runnable.

-- 2 ──────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS `store_abuse_reports` (
  `id`         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `store_id`   BIGINT UNSIGNED NOT NULL,
  `reason`     ENUM('phishing','counterfeit','scam','illegal','other') NOT NULL,
  `details`    VARCHAR(1000) NULL,
  `contact`    VARCHAR(160)  NULL,
  `ip`         VARCHAR(45)   NULL,
  `status`     ENUM('open','closed') NOT NULL DEFAULT 'open',
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_sar_store` (`store_id`, `status`, `created_at`),
  CONSTRAINT `fk_sar_store` FOREIGN KEY (`store_id`) REFERENCES `merchant_stores` (`id`)
    ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3 ──────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS `blocked_phones` (
  `id`          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `merchant_id` BIGINT UNSIGNED NULL,
  `scope_key`   BIGINT UNSIGNED GENERATED ALWAYS AS (IFNULL(`merchant_id`, 0)) STORED,
  -- Digits only, country code included (`201001234567`).
  `phone`       VARCHAR(24) NOT NULL,
  `reason`      VARCHAR(200) NULL,
  `created_by`  BIGINT UNSIGNED NULL,
  `created_at`  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_bp_phone_scope` (`phone`, `scope_key`),
  -- No CHECK on the digit shape: MySQL refuses REGEXP in CHECK (error 1901,
  -- see 041). `phoneKey()` in `store-security.ts` is the one normaliser.
  KEY `idx_bp_scope` (`scope_key`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4 ──────────────────────────────────────────────────────────────────────────
SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'store_domains' AND COLUMN_NAME = 'verify_token');
SET @sql := IF(@c > 0, 'DO 0',
  'ALTER TABLE `store_domains` ADD COLUMN `verify_token` CHAR(32) NULL AFTER `cf_id`');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
-- Domains already active before 103 were connected under the old rule; they
-- keep working (grandfathered as verified) so no live store goes dark.
UPDATE `store_domains` SET `verified_at` = COALESCE(`verified_at`, `updated_at`)
  WHERE `status` = 'active' AND `verify_token` IS NULL AND `verified_at` IS NULL;

-- 5 ──────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS `media_usage` (
  `user_id`    BIGINT UNSIGNED NOT NULL,
  `bytes`      BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `files`      INT UNSIGNED NOT NULL DEFAULT 0,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
