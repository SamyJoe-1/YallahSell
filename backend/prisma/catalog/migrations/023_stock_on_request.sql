-- 023_stock_on_request.sql — per-SKU "on request" gate, same shape as 017.
--
-- A brand-new SKU already sits at `stock = 0` until someone with
-- `products.stock` visits page 3 and enters a real figure (see
-- CLAUDE.md's SkuStockInput / adjustStock). That default-zero is
-- indistinguishable from an admin who genuinely typed 0 (sold out) — both
-- read the same on the storefront. This column breaks the tie.
--
-- `product_skus.on_request` — TRUE (default) = nobody has ever saved a stock
--                              figure for this SKU; the storefront must show
--                              "On Request" instead of the unit count.
--                              FALSE = a real figure has been saved at least
--                              once (adjustStock flips it), so 0 means
--                              genuinely sold out and renders as such.
ALTER TABLE `product_skus`
  ADD COLUMN `on_request` TINYINT(1) NOT NULL DEFAULT 1 AFTER `virtual_stock`;
