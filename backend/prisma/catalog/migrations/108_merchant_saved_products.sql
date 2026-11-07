-- 108_merchant_saved_products.sql — "My Products": a merchant's picked
-- Dropshipping (marketplace) products.
--
-- A closed link table: ONLY the merchant's My Products list reads it. The
-- marketplace, search, order product picker, integrations and stock never join
-- it, so picking a product changes nothing outside that one screen.
--
-- Composite PK = (merchant_id, product_id): picking twice is a no-op, and
-- "which products did this merchant pick" is a PK prefix range scan. The
-- reverse lookup (product → merchants) is not used anywhere; no second index.

CREATE TABLE IF NOT EXISTS `merchant_saved_products` (
  `merchant_id` BIGINT UNSIGNED NOT NULL,
  `product_id`  INT UNSIGNED NOT NULL,
  `created_at`  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`merchant_id`, `product_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
