-- 104 — automatic abuse blocking, store country lock, landing-page mode.
--
-- 1. abuse_blocks — one row per active (or lifted) block on an identity:
--      kind  phone  | device (our signed-in-browser id) | fp (browser
--            fingerprint) | ip
--      mode  block      → the request is refused outright
--            challenge  → the request must pass Cloudflare Turnstile first.
--      IPs and fingerprints are NEVER hard-blocked: Gulf mobile carriers put
--      thousands of phones behind one IP (CGNAT) and identical phone models
--      share fingerprints, so a hard block there punishes real customers.
--      `scope_key` = merchant id, or 0 for platform-wide (permanent blocks).
--      `until` NULL = permanent. Lifted rows are kept (audit), with lifted_*.
--    The lookup (kind, value, scope_key) is a probe of `idx_ab_lookup`; it
--    runs only on public ORDER attempts (writes), never on page views.
-- 2. abuse_strikes — offence counter per identity for escalation
--      1st strike → the rule's base time (72h phone / 1h burst)
--      2nd strike within 30 days → 7 days
--      3rd strike within 30 days → permanent, platform-wide.
-- 3. merchant_stores.allowed_countries — JSON array of ISO-3166 alpha-2
--    codes; NULL = open to every country.
-- 4. merchant_stores.landing_mode — 1 = clicking a product in the store opens
--    it as a standalone one-page landing page instead of the store product
--    page + cart. Default 0 (today's behaviour).
-- Re-runnable.

CREATE TABLE IF NOT EXISTS `abuse_blocks` (
  `id`          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `kind`        ENUM('phone','device','fp','ip') NOT NULL,
  `value`       VARCHAR(64) NOT NULL,
  `merchant_id` BIGINT UNSIGNED NULL,
  `scope_key`   BIGINT UNSIGNED GENERATED ALWAYS AS (IFNULL(`merchant_id`, 0)) STORED,
  `mode`        ENUM('block','challenge') NOT NULL,
  `reason`      VARCHAR(40) NOT NULL,
  `strike`      TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `until`       TIMESTAMP NULL,
  `created_at`  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `lifted_at`   TIMESTAMP NULL,
  `lifted_by`   BIGINT UNSIGNED NULL,
  PRIMARY KEY (`id`),
  KEY `idx_ab_lookup` (`kind`, `value`, `scope_key`),
  KEY `idx_ab_list` (`scope_key`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `abuse_strikes` (
  `kind`    ENUM('phone','device','fp','ip') NOT NULL,
  `value`   VARCHAR(64) NOT NULL,
  `count`   INT UNSIGNED NOT NULL DEFAULT 0,
  `last_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`kind`, `value`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'merchant_stores' AND COLUMN_NAME = 'allowed_countries');
SET @sql := IF(@c > 0, 'DO 0',
  'ALTER TABLE `merchant_stores` ADD COLUMN `allowed_countries` JSON NULL AFTER `active`');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'merchant_stores' AND COLUMN_NAME = 'landing_mode');
SET @sql := IF(@c > 0, 'DO 0',
  'ALTER TABLE `merchant_stores` ADD COLUMN `landing_mode` TINYINT(1) NOT NULL DEFAULT 0 AFTER `allowed_countries`');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
