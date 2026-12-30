-- 149 - Order Purchases: quantity offers on the selling price.
--
--   purchase_offers   from `min_qty` pieces up, one piece sells for `selling`.
--                     For any supplier. One offer per quantity of a product.
--
-- One NEW table, no foreign key to an existing one (see 145).
-- Rollback: DROP TABLE purchase_offers.
--
-- Additive, re-runnable.

CREATE TABLE IF NOT EXISTS `purchase_offers` (
  `id`               int unsigned  NOT NULL AUTO_INCREMENT,
  `product_id`       int unsigned  NOT NULL,
  `min_qty`          int unsigned  NOT NULL,
  `selling`          decimal(12,2) NOT NULL,
  `selling_currency` char(3)       NOT NULL DEFAULT 'SAR',
  `updated_by`       bigint        DEFAULT NULL,
  `created_at`       timestamp     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`       timestamp     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_poffer_qty` (`product_id`, `min_qty`),
  CONSTRAINT `ck_poffer_qty` CHECK (`min_qty` BETWEEN 2 AND 999999),
  CONSTRAINT `ck_poffer_price` CHECK (`selling` BETWEEN 1 AND 999999)
) ENGINE=InnoDB;
