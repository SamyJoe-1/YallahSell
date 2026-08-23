-- 017_show_price.sql — per-product / per-SKU "contact us" price gating.
--
-- Dropshipping-only feature. Wholesale rows never reach the public storefront
-- (Product.isDropshipping / ProductSku.saleType already gate that — see 012),
-- so this column has no visible effect there; it only ever governs the
-- dropshipping side, which is the only side that renders a public price.
--
-- `products.show_price`     — whole-product default. TRUE (default) = show
--                              the real price everywhere the product sells.
--                              FALSE = every SKU renders the "contact our
--                              Account Managers" widget instead of a price,
--                              unless that SKU overrides it.
-- `product_skus.show_price` — per-SKU override. NULL (default) = inherit the
--                              product's flag. TRUE/FALSE = explicit override,
--                              so one variant of an otherwise-priced product
--                              can still be contact-only, or vice versa.

ALTER TABLE `products`
  ADD COLUMN `show_price` TINYINT(1) NOT NULL DEFAULT 1 AFTER `is_wholesale`;

ALTER TABLE `product_skus`
  ADD COLUMN `show_price` TINYINT(1) NULL DEFAULT NULL AFTER `sale_type`;
