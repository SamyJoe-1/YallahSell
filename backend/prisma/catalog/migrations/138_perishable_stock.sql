-- 138_perishable_stock.sql — perishable (expiring) stock.
--
--   products.perishable        1 = the product's stock is tracked in expiring batches.
--   product_skus.expired_stock running total of units written off as expired (never part of sellable stock).
--   stock_batches              one row per received lot: qty in, remaining, expires_at; closed_at /
--                              closed_reason / expired_qty are set when the lot expires or is reset.
--   perishable_trackers        one row per SKU: last_stock / last_tick_at, so the expiry tick can
--                              tell how much stock moved since it last ran.
--
-- Additive and guarded so a half-applied file re-runs clean (the 064 idiom).
-- Rollback: DROP TABLE perishable_trackers; DROP TABLE stock_batches;
--           ALTER TABLE product_skus DROP COLUMN expired_stock; ALTER TABLE products DROP COLUMN perishable;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND COLUMN_NAME = 'perishable');
SET @sql := IF(@has_col = 0,
  'ALTER TABLE `products` ADD COLUMN `perishable` tinyint(1) NOT NULL DEFAULT 0',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'product_skus' AND COLUMN_NAME = 'expired_stock');
SET @sql := IF(@has_col = 0,
  'ALTER TABLE `product_skus` ADD COLUMN `expired_stock` int NOT NULL DEFAULT 0',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

CREATE TABLE IF NOT EXISTS `stock_batches` (
  `id`             bigint unsigned NOT NULL AUTO_INCREMENT,
  `product_sku_id` bigint unsigned NOT NULL,
  `qty`            int             NOT NULL,
  `remaining`      int             NOT NULL,
  `expires_at`     datetime        NOT NULL,
  `source`         enum('manual','split') NOT NULL,
  `created_by`     bigint          DEFAULT NULL,
  `created_at`     timestamp       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `closed_at`      datetime        DEFAULT NULL,
  `closed_reason`  enum('expired','reset') DEFAULT NULL,
  `expired_qty`    int             DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_sb_closed_expires` (`closed_at`, `expires_at`),
  KEY `idx_sb_sku_closed` (`product_sku_id`, `closed_at`),
  CONSTRAINT `fk_sb_sku` FOREIGN KEY (`product_sku_id`) REFERENCES `product_skus` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `perishable_trackers` (
  `product_sku_id` bigint unsigned NOT NULL,
  `last_stock`     int             NOT NULL,
  `last_tick_at`   datetime(3)     NOT NULL,
  PRIMARY KEY (`product_sku_id`),
  CONSTRAINT `fk_pt_sku` FOREIGN KEY (`product_sku_id`) REFERENCES `product_skus` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB;
