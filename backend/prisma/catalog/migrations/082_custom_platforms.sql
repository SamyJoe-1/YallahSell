-- 082_custom_platforms.sql — Website Integration → Custom Platform.
--
-- An admin registers an outside platform (name, base URL, optional credential
-- headers), then per tab ("feed") maps OUR product fields to THEIR keys. Once a
-- one-product test request succeeds the feed may be enabled, and every day at
-- 06:00 Africa/Cairo ONE request carrying ALL drop-shipping products is sent.
--
-- Three new tables, nothing existing is altered.

CREATE TABLE IF NOT EXISTS `custom_platforms` (
  `id`              INT UNSIGNED    NOT NULL AUTO_INCREMENT,
  `name`            VARCHAR(120)    NOT NULL,
  `base_url`        VARCHAR(500)    NOT NULL,
  -- Sealed (common/crypto/secret-box) JSON array [{"key","value"}]. NULL = no
  -- credentials. Write-only over GraphQL; only key names + masked tails leave.
  `headers_enc`     VARBINARY(4096) NULL,
  -- Language of title/description in the pushed body.
  `locale`          ENUM('en','ar','ru') NOT NULL DEFAULT 'en',
  `created_by`      BIGINT          NULL,
  `created_at`      TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`      TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `deleted_at`      TIMESTAMP       NULL,
  PRIMARY KEY (`id`),
  KEY `idx_cp_deleted` (`deleted_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `custom_platform_feeds` (
  `id`              INT UNSIGNED    NOT NULL AUTO_INCREMENT,
  `platform_id`     INT UNSIGNED    NOT NULL,
  -- One row per tab. 'orders' is reserved (coming soon).
  `kind`            ENUM('products','orders') NOT NULL,
  `method`          ENUM('POST','PUT','PATCH') NOT NULL DEFAULT 'POST',
  -- Appended to the platform base_url.
  `path`            VARCHAR(500)    NOT NULL DEFAULT '',
  -- {"wrapper":"products","product":{...our→their},"sku":{...our→their}}
  `mapping_json`    JSON            NOT NULL,
  -- sha256 of method|url|headers|mapping|locale at the last SUCCESSFUL test.
  -- Enable requires it to equal the current config hash; any edit that changes
  -- the hash switches the feed off in the same UPDATE.
  `tested_hash`     CHAR(64)        NULL,
  `tested_at`       TIMESTAMP       NULL,
  `enabled`         TINYINT(1)      NOT NULL DEFAULT 0,
  -- Africa/Cairo calendar day of the last cron run. Claimed with one atomic
  -- conditional UPDATE, so N API replicas fire exactly once a day.
  `last_cron_day`   DATE            NULL,
  `last_run_at`     TIMESTAMP       NULL,
  `last_run_ok`     TINYINT(1)      NULL,
  `created_at`      TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`      TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_cpf_platform_kind` (`platform_id`, `kind`),
  KEY `idx_cpf_enabled` (`enabled`, `kind`),
  CONSTRAINT `fk_cpf_platform` FOREIGN KEY (`platform_id`)
    REFERENCES `custom_platforms` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `custom_platform_runs` (
  `id`              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `feed_id`         INT UNSIGNED    NOT NULL,
  `trigger`         ENUM('cron','test') NOT NULL,
  `product_count`   INT UNSIGNED    NOT NULL DEFAULT 0,
  `sku_count`       INT UNSIGNED    NOT NULL DEFAULT 0,
  `payload_bytes`   INT UNSIGNED    NOT NULL DEFAULT 0,
  `attempts`        TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `http_status`     SMALLINT UNSIGNED NULL,
  `ok`              TINYINT(1)      NOT NULL DEFAULT 0,
  `duration_ms`     INT UNSIGNED    NOT NULL DEFAULT 0,
  `response_excerpt` VARCHAR(2000)  NULL,
  `error`           VARCHAR(1000)   NULL,
  `created_at`      TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_cpr_feed` (`feed_id`, `id`),
  KEY `idx_cpr_created` (`created_at`),
  CONSTRAINT `fk_cpr_feed` FOREIGN KEY (`feed_id`)
    REFERENCES `custom_platform_feeds` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
