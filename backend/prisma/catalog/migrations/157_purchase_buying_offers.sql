-- 157 - Order Purchases: quantity offers on the buying price, per supplier.
--
--   purchase_prices.min_qty   1 = the normal price, as every row was until now.
--                             2 and more = an offer: from that many pieces up, one
--                             piece is bought for `buying`. An offer has no selling
--                             side, that one lives in purchase_offers (149).
--   purchase_prices.offer_for the supplier of an offer, 0 = any supplier, NULL = not
--                             an offer. Only there for the unique key: one offer per
--                             product, supplier and quantity.
--
-- Old rows do not change. Goes BEFORE the backend. Re-runnable.
-- Rollback: DELETE FROM purchase_prices WHERE min_qty > 1;
--           ALTER TABLE purchase_prices DROP KEY uq_pprice_offer,
--             DROP CONSTRAINT ck_pprice_offer, DROP COLUMN offer_for, DROP COLUMN min_qty;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'purchase_prices'
             AND COLUMN_NAME = 'min_qty');
SET @s := IF(@c = 0,
  'ALTER TABLE `purchase_prices`
     ADD COLUMN `min_qty` int unsigned NOT NULL DEFAULT 1 AFTER `supplier_id`,
     ADD COLUMN `offer_for` int unsigned GENERATED ALWAYS AS (IF(`min_qty` > 1, IFNULL(`supplier_id`, 0), NULL)) VIRTUAL,
     ADD UNIQUE KEY `uq_pprice_offer` (`product_id`, `offer_for`, `min_qty`),
     ADD CONSTRAINT `ck_pprice_offer` CHECK (
       `min_qty` = 1
       OR (`min_qty` BETWEEN 2 AND 999999 AND `buying` IS NOT NULL AND `selling` IS NULL)
     )',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;
