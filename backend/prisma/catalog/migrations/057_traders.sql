-- 057: Traders / Sellers
--
-- Safe to re-run in any state:
--   * traders / product_traders are dropped and recreated (no data yet).
--   * product_skus additions are guarded via information_schema + PREPARE so
--     MySQL 8 (which rejects ADD COLUMN IF NOT EXISTS) is happy.

-- ── 1. clean slate for the two new tables ────────────────────────────────────

DROP TABLE IF EXISTS `product_traders`;
DROP TABLE IF EXISTS `traders`;

CREATE TABLE `traders` (
  `id`         INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  `name`       VARCHAR(120)  NOT NULL,
  `code`       VARCHAR(3)    NOT NULL,
  `active`     TINYINT(1)    NOT NULL DEFAULT 1,
  `created_at` DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  `deleted_at` DATETIME(3)       NULL DEFAULT NULL,
  PRIMARY KEY  (`id`),
  UNIQUE KEY   `uq_traders_code` (`code`),
  INDEX        `idx_traders_active` (`active`),
  INDEX        `idx_traders_deleted` (`deleted_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `product_traders` (
  `product_id` INT UNSIGNED NOT NULL,
  `trader_id`  INT UNSIGNED NOT NULL,
  PRIMARY KEY  (`product_id`, `trader_id`),
  INDEX        `idx_product_traders_trader` (`trader_id`),
  CONSTRAINT   `fk_product_traders_product` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE CASCADE,
  CONSTRAINT   `fk_product_traders_trader`  FOREIGN KEY (`trader_id`)  REFERENCES `traders`(`id`)  ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── 2. product_skus.trader_id ─────────────────────────────────────────────────

SET @c := (SELECT COUNT(*) FROM information_schema.columns
            WHERE table_schema = DATABASE() AND table_name = 'product_skus'
              AND column_name = 'trader_id');
SET @ddl := IF(@c = 0,
  'ALTER TABLE `product_skus` ADD COLUMN `trader_id` INT UNSIGNED NULL DEFAULT NULL AFTER `merchant_id`',
  'DO 0');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;

-- ── 3. index on product_skus.trader_id ───────────────────────────────────────

SET @i := (SELECT COUNT(*) FROM information_schema.statistics
            WHERE table_schema = DATABASE() AND table_name = 'product_skus'
              AND index_name = 'idx_sku_trader');
SET @ddl := IF(@i = 0,
  'ALTER TABLE `product_skus` ADD INDEX `idx_sku_trader` (`trader_id`)',
  'DO 0');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;

-- ── 4. FK from product_skus.trader_id to traders ─────────────────────────────

SET @f := (SELECT COUNT(*) FROM information_schema.table_constraints
            WHERE table_schema = DATABASE() AND table_name = 'product_skus'
              AND constraint_name = 'fk_product_skus_trader'
              AND constraint_type = 'FOREIGN KEY');
SET @ddl := IF(@f = 0,
  'ALTER TABLE `product_skus` ADD CONSTRAINT `fk_product_skus_trader` FOREIGN KEY (`trader_id`) REFERENCES `traders`(`id`) ON DELETE SET NULL',
  'DO 0');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
