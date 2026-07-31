-- 010: drop `product_skus.ships_from_country_id`.
--
-- Deprecated by 007: `shipping_lane_id` became the single source of truth for
-- a SKU's origin (and its transit durations), and this column was kept around
-- only so the 007 backfill could be audited and reversed if the lane data
-- turned out wrong. 007's own comment says "drop it in 008 once the lane data
-- is verified in production" — it never happened, and grepping the whole
-- backend (application code only, not the generated Prisma client) confirms
-- nothing reads or writes it anymore: every ships-from resolution goes through
-- `shippingLaneId` (falling back to the OFFER's `ships_from_country_id`, a
-- different, still-live column on `product_country_offers`).
--
-- Keeping a second, unread column describing the same fact is exactly the
-- drift this file existed to prevent — see 007's docblock.
START TRANSACTION;

SELECT COUNT(*) INTO @exists
FROM information_schema.TABLE_CONSTRAINTS
WHERE CONSTRAINT_SCHEMA = DATABASE()
  AND TABLE_NAME = 'product_skus'
  AND CONSTRAINT_NAME = 'fk_sku_ships_from';

SET @drop_fk := IF(@exists > 0,
  'ALTER TABLE `product_skus` DROP FOREIGN KEY `fk_sku_ships_from`',
  'SELECT 1');
PREPARE stmt FROM @drop_fk;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SELECT COUNT(*) INTO @idx_exists
FROM information_schema.STATISTICS
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME = 'product_skus'
  AND INDEX_NAME = 'fk_sku_ships_from';

SET @drop_idx := IF(@idx_exists > 0,
  'ALTER TABLE `product_skus` DROP INDEX `fk_sku_ships_from`',
  'SELECT 1');
PREPARE stmt FROM @drop_idx;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SELECT COUNT(*) INTO @col_exists
FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE()
  AND TABLE_NAME = 'product_skus'
  AND COLUMN_NAME = 'ships_from_country_id';

SET @drop_col := IF(@col_exists > 0,
  'ALTER TABLE `product_skus` DROP COLUMN `ships_from_country_id`',
  'SELECT 1');
PREPARE stmt FROM @drop_col;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

COMMIT;
