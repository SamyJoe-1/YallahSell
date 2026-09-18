-- 059: `my_products_skus` — Stock Management, merchant "Product List" scope.
--
-- Isolated, additive table. Owns no existing FK, touches no existing column.
--
-- Why it exists: a merchant's Product List must show his own ("services")
-- SKUs PLUS every marketplace (drop-shipping) SKU he has actually moved stock
-- on through an order — never the whole marketplace catalog. `product_skus`
-- has no merchant attribution for a pooled marketplace row (by design, see
-- 012), so that "have I touched this SKU" fact is derived from
-- `order_stock_moves` joined through `orders.merchant_id` and captured here,
-- once, so the roster query is a plain indexed lookup instead of a per-page
-- join across the movement ledger.
--
-- Populated by `MyProductsSkusService` (backend/src/stock-report), which
-- INSERTs new (merchant_id, sku, product_id) triples it has not seen yet.
-- `uq_mps_merchant_sku_product` is what makes that operation safe to run
-- concurrently and to re-run over already-seen rows: INSERT ... ON DUPLICATE
-- KEY UPDATE never double-inserts, and a lost cursor only costs an idempotent
-- re-scan, never a duplicate row.
--
-- `sku` is the SKU CODE (string), not `product_skus.id` — a marketplace SKU
-- has no merchant-scoped id to hang a merchant-owned row off, and the code is
-- what a merchant actually recognises. Never a foreign key: a SKU can be
-- retired/recoded on `product_skus` and this row must not vanish with it —
-- it is a historical "have I sold this" fact, not a live relation.
CREATE TABLE IF NOT EXISTS `my_products_skus` (
  `id`          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `merchant_id` BIGINT UNSIGNED NOT NULL,
  `sku`         VARCHAR(64)     NOT NULL,
  `product_id`  INT UNSIGNED    NOT NULL,
  `created_at`  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_mps_merchant_sku_product` (`merchant_id`, `sku`, `product_id`),
  INDEX       `idx_mps_merchant` (`merchant_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
