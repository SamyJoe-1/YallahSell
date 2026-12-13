-- 139_has_orders.sql — the stored "Active Orders" flag.
--
--   product_skus.has_orders  1 = this SKU row is on at least one live order (any status, all time).
--   products.has_orders      1 = any of the product's SKU rows has has_orders = 1.
--
-- Kept current by `HasOrdersSyncService` (every minute). Backfilled here.
-- No index: a boolean is too unselective to be worth the write cost.
-- Additive and guarded so a half-applied file re-runs clean.
-- Rollback: ALTER TABLE product_skus DROP COLUMN has_orders; ALTER TABLE products DROP COLUMN has_orders;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'product_skus' AND COLUMN_NAME = 'has_orders');
SET @sql := IF(@has_col = 0,
  'ALTER TABLE `product_skus` ADD COLUMN `has_orders` tinyint(1) NOT NULL DEFAULT 0',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products' AND COLUMN_NAME = 'has_orders');
SET @sql := IF(@has_col = 0,
  'ALTER TABLE `products` ADD COLUMN `has_orders` tinyint(1) NOT NULL DEFAULT 0',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

UPDATE `product_skus` s
   SET s.`has_orders` = 1, s.`updated_at` = s.`updated_at`
 WHERE EXISTS (SELECT 1 FROM `order_items` oi JOIN `orders` o ON o.id = oi.order_id
                WHERE oi.sku_id = s.id AND o.deleted_at IS NULL);

UPDATE `products` p
   SET p.`has_orders` = 1, p.`updated_at` = p.`updated_at`
 WHERE EXISTS (SELECT 1 FROM `product_skus` s WHERE s.product_id = p.id AND s.has_orders = 1);
