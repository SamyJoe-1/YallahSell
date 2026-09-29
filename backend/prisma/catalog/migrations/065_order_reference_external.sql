-- 065_order_reference_external.sql — `orders.reference` stops being a value WE
-- generate and becomes the INTEGRATION'S OWN order number, or NULL.
--
-- The one identifier we own is `orders.id`; the application uses it everywhere.
-- `reference` now only carries what an integration or a sheet's "Reference"
-- column supplied (Shopify #1011, Salla reference_id, ...). Nothing reads,
-- searches or displays it.
--
--   * NOT NULL dropped  — in-house orders have none.
--   * uq_orders_reference dropped — two stores may legitimately send the same
--     number, and nothing looks orders up by it any more.
--   * widened to VARCHAR(190) — third-party numbers are not 20 chars.
--
-- Existing generated `CS-…` values are NOT touched here: the scrub CLI
-- (`npm run orders:scrub-reference`) must first rewrite the text that quotes
-- them, using orders.reference as the lookup, and only then NULLs them.
--
-- Guarded via information_schema + dynamic SQL so the file re-runs clean.

SET @has_uq := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders'
    AND INDEX_NAME = 'uq_orders_reference'
);
SET @sql := IF(@has_uq > 0,
  'ALTER TABLE `orders` DROP INDEX `uq_orders_reference`', 'DO 0');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

ALTER TABLE `orders`
  MODIFY COLUMN `reference` VARCHAR(190) NULL DEFAULT NULL;
