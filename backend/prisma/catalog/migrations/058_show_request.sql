-- 058_show_request.sql — whole-product stock visibility gate ("Show stock on
-- marketplace" checkbox, product edit page). Same shape as 017_show_price.sql.
--
-- `products.show_request` — TRUE (default) = show stock on the storefront.
--                            FALSE = hide stock everywhere this product
--                            sells, unless a SKU-level override is added
--                            later (none exists yet — this column has no
--                            SKU-level counterpart today).
--
-- NOT to be confused with `product_skus.on_request` (023): that column means
-- "no real stock figure has ever been saved for this SKU yet, show the
-- placeholder text". This one means "hide the stock display entirely,
-- regardless of the figure". Do not backfill one from the other.
ALTER TABLE `products`
  ADD COLUMN `show_request` TINYINT(1) NOT NULL DEFAULT 1 AFTER `show_price`;
