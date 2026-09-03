-- 036_sku_cross_sell.sql — cross-sell becomes SKU→SKU, same-country, priced on
-- the link.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHAT 035 GOT WRONG
-- ═════════════════════════════════════════════════════════════════════════════
-- 035 (and 024 before it) modelled cross-sell as a PRODUCT→PRODUCT edge in
-- `product_links`, with the price hanging off the target SKU in
-- `product_sell_prices.cross_sell_price`. Two things are wrong with that:
--
--   1. The SOURCE is a product, so "cross-sell of product X" fired for every
--      SKU of X regardless of country or variant. An order is ONE country; the
--      source is always ONE specific SKU. The edge has to start at a SKU.
--
--   2. The price lived per TARGET SKU, so the same target pulled in from two
--      different sources could only ever carry one number. The price belongs
--      on the PAIR — "this SKU, sold beside that SKU, costs N".
--
-- ═════════════════════════════════════════════════════════════════════════════
-- THE NEW SHAPE
-- ═════════════════════════════════════════════════════════════════════════════
--   sku_cross_sells(source_sku_id, target_sku_id, merchant_key, country_id,
--                   unit_price)
--
-- • SKU→SKU. `source_sku_id` is a primary line's SKU; `target_sku_id` is what
--   may be added beside it.
-- • SAME COUNTRY, HARD. Both SKUs sit in `country_id`, enforced by a composite
--   FK against a new `uq_sku_id_country` on `product_skus`.
-- • SAME STOCK POOL. Both SKUs sit in `merchant_key`'s pool — the same
--   `(id, merchant_key)` brace `product_sell_prices` already uses.
-- • PRICE ON THE ROW. `unit_price` is NOT NULL; a row with no price is not a
--   cross-sell, so there is simply no row.
--
-- up_sell and free_gift are untouched.
--
-- ─────────────────────────────────────────────────────────────────────────────
-- ▲ EVERY STATEMENT BELOW IS IDEMPOTENT (the runner re-runs a failed file whole
--   and MySQL/MariaDB DDL auto-commits, so a partial apply must resume
--   cleanly). Column/index existence is checked through information_schema +
--   PREPARE because `ADD/DROP COLUMN IF [NOT] EXISTS` is MariaDB-only and this
--   file has to run unchanged on MySQL 8 too.
-- ─────────────────────────────────────────────────────────────────────────────


-- ═════════════════════════════════════════════════════════════════════════════
-- 1. product_skus — the brace the same-country FK rides
-- ═════════════════════════════════════════════════════════════════════════════
SET @has_idx := (
  SELECT COUNT(*) FROM information_schema.statistics
   WHERE table_schema = DATABASE()
     AND table_name = 'product_skus'
     AND index_name = 'uq_sku_id_country'
);
SET @ddl := IF(@has_idx = 0,
  'ALTER TABLE `product_skus` ADD UNIQUE KEY `uq_sku_id_country` (`id`, `country_id`)',
  'DO 0');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;


-- ═════════════════════════════════════════════════════════════════════════════
-- 2. sku_cross_sells — the SKU→SKU list
-- ═════════════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS `sku_cross_sells` (
  `id`            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `source_sku_id` BIGINT UNSIGNED NOT NULL,
  `target_sku_id` BIGINT UNSIGNED NOT NULL,
  `merchant_id`   BIGINT          DEFAULT NULL,
  `merchant_key`  BIGINT          NOT NULL DEFAULT 0,
  `country_id`    INT UNSIGNED    NOT NULL,
  `unit_price`    DECIMAL(12,2)   NOT NULL,
  `active`        TINYINT(1)      NOT NULL DEFAULT 1,
  `created_at`    TIMESTAMP       NOT NULL DEFAULT current_timestamp(),
  `updated_at`    TIMESTAMP       NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `deleted_at`    TIMESTAMP       NULL DEFAULT NULL,
  `deleted_by`    BIGINT          DEFAULT NULL,
  `deleted_batch` CHAR(36)        DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_xsell_edge` (`merchant_key`, `source_sku_id`, `target_sku_id`),
  KEY `idx_xsell_source` (`merchant_key`, `source_sku_id`, `active`),
  KEY `idx_xsell_target` (`target_sku_id`),
  KEY `idx_xsell_country` (`country_id`, `merchant_key`),
  KEY `idx_xsell_deleted` (`deleted_at`),
  KEY `idx_xsell_batch` (`deleted_batch`),
  CONSTRAINT `ck_xsell_self` CHECK (`source_sku_id` <> `target_sku_id`),
  CONSTRAINT `ck_xsell_merchant` CHECK (`merchant_key` = COALESCE(`merchant_id`, 0)),
  CONSTRAINT `ck_xsell_price` CHECK (`unit_price` >= 0),
  CONSTRAINT `fk_xsell_source_pool` FOREIGN KEY (`source_sku_id`, `merchant_key`)
    REFERENCES `product_skus` (`id`, `merchant_key`) ON DELETE CASCADE,
  CONSTRAINT `fk_xsell_target_pool` FOREIGN KEY (`target_sku_id`, `merchant_key`)
    REFERENCES `product_skus` (`id`, `merchant_key`) ON DELETE CASCADE,
  CONSTRAINT `fk_xsell_source_country` FOREIGN KEY (`source_sku_id`, `country_id`)
    REFERENCES `product_skus` (`id`, `country_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_xsell_target_country` FOREIGN KEY (`target_sku_id`, `country_id`)
    REFERENCES `product_skus` (`id`, `country_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_xsell_merchant` FOREIGN KEY (`merchant_id`)
    REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ═════════════════════════════════════════════════════════════════════════════
-- 3. product_links — retire the cross_sell rows
-- ═════════════════════════════════════════════════════════════════════════════
-- Product→product with no SKU and no price: nothing to carry into section 2.
-- Soft-deleted; the app stops reading `type = 'cross_sell'` from this table.
-- Naturally idempotent — zero rows match on a re-run.
UPDATE `product_links`
   SET `deleted_at` = current_timestamp()
 WHERE `type` = 'cross_sell' AND `deleted_at` IS NULL;


-- ═════════════════════════════════════════════════════════════════════════════
-- 4. product_sell_prices — cross_sell_price moves out
-- ═════════════════════════════════════════════════════════════════════════════
-- The price now lives on `sku_cross_sells.unit_price`.

-- The two CHECKs that name the column, gone first. Guarded through
-- information_schema + PREPARE because `DROP CONSTRAINT / CHECK IF EXISTS` is
-- MariaDB-only — plain MySQL 8 rejects the `IF EXISTS` and throws 1064. A
-- re-run after a partial apply must not trip over an already-dropped
-- constraint, so we look it up first.
SET @has_ck_any := (
  SELECT COUNT(*) FROM information_schema.table_constraints
   WHERE table_schema = DATABASE()
     AND table_name = 'product_sell_prices'
     AND constraint_name = 'ck_sellprice_any'
     AND constraint_type = 'CHECK'
);
SET @ddl := IF(@has_ck_any = 1,
  'ALTER TABLE `product_sell_prices` DROP CHECK `ck_sellprice_any`',
  'DO 0');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;

SET @has_ck_pos := (
  SELECT COUNT(*) FROM information_schema.table_constraints
   WHERE table_schema = DATABASE()
     AND table_name = 'product_sell_prices'
     AND constraint_name = 'ck_sellprice_positive'
     AND constraint_type = 'CHECK'
);
SET @ddl := IF(@has_ck_pos = 1,
  'ALTER TABLE `product_sell_prices` DROP CHECK `ck_sellprice_positive`',
  'DO 0');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;

-- ▲ A row whose ONLY price was the cross-sell one now asserts nothing — its
--   content has moved to `sku_cross_sells` (or, on a fresh run, is being
--   dropped alongside the product→product `product_links` edges in section 3,
--   which have no SKU-level successor). HARD delete, not soft: a CHECK applies
--   to every row regardless of `deleted_at`, so a soft-deleted all-NULL row
--   would still fail the new `ck_sellprice_any` below. Idempotent — zero rows
--   match on a re-run.
DELETE FROM `product_sell_prices`
 WHERE `up_sell_price` IS NULL
   AND `sell_price` IS NULL;

-- Drop the column, guarded — `DROP COLUMN IF EXISTS` is MariaDB-only.
SET @has_col := (
  SELECT COUNT(*) FROM information_schema.columns
   WHERE table_schema = DATABASE()
     AND table_name = 'product_sell_prices'
     AND column_name = 'cross_sell_price'
);
SET @ddl := IF(@has_col = 1,
  'ALTER TABLE `product_sell_prices` DROP COLUMN `cross_sell_price`',
  'DO 0');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;

-- Re-add the two CHECKs without the dropped column. The guarded `DROP CHECK`
-- above guarantees they are absent here on every run, so a plain ADD is safe.
ALTER TABLE `product_sell_prices`
  ADD CONSTRAINT `ck_sellprice_any` CHECK (
    `up_sell_price` IS NOT NULL OR `sell_price` IS NOT NULL
  ),
  ADD CONSTRAINT `ck_sellprice_positive` CHECK (
    (`up_sell_price` IS NULL OR `up_sell_price` >= 0) AND
    (`sell_price`    IS NULL OR `sell_price`    >= 0)
  );
