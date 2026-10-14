-- 073_sku_list.sql — ONE row per physical SKU; product_skus rows point at it.
--
-- WHY
--   One physical SKU (one shelf, one QS inventory line) can be sold on the
--   drop-shipping lane AND on the Services (wholesale) lane by several
--   merchants. Each of those is its own `product_skus` row with its own stock.
--   Until now nothing held the PHYSICAL total, so a QS sync had nowhere to put
--   "the shelf now holds 140" without guessing which owner the units belong to.
--
-- THE MODEL
--   sku_list.stock            the physical total (QS's number after a sync).
--   product_skus.stock        each owner's share, as before. Orders decrement it.
--   UNALLOCATED               = sku_list.stock − Σ stock of its LIVE rows.
--                             DERIVED, never stored: a stored copy would have to
--                             be kept in step by every stock writer and by the
--                             archive/restore engine; derived, it cannot drift.
--                             Archiving a row frees its units into unallocated;
--                             restoring it takes them back — automatically.
--   Every stock writer moves product_skus.stock AND sku_list.stock by the same
--   delta in the same transaction (orders, manual edit, product save). Only an
--   allocation moves a row without moving the total.
--
-- IDENTITY = (country_id, code). The code itself moves here; product_skus.code
-- is dropped. Composite FKs make the database refuse a row that points at a
-- sku_list entry of another product or another country.
--
-- PRE-FLIGHT: a code that today sits on two different products in one country
-- cannot collapse into one sku_list row. Section 0 RESOLVES it automatically:
-- the lowest product_id keeps the code, every other product's rows get
-- '<code>-P<product_id>'. Each rename is logged in `_073_code_renames`
-- (old_code -> new_code) so it can be reviewed or reversed. Matching is done
-- case/accent-insensitively (utf8mb4_unicode_ci), the same rule sku_list uses,
-- so 'AB-1' and 'ab-1' count as the same code. A final guard still fails the
-- migration if any conflict somehow remains.
--
-- NOT re-runnable (production is MySQL; the runner applies it once).

-- ── 0. Resolve conflicting codes, then guard ──────────────────────────────
CREATE TABLE IF NOT EXISTS `_073_code_renames` (
                                                   `product_sku_id` BIGINT UNSIGNED NOT NULL,
                                                   `country_id`     INT UNSIGNED NOT NULL,
                                                   `product_id`     INT UNSIGNED NOT NULL,
                                                   `old_code`       VARCHAR(64) NOT NULL,
    `new_code`       VARCHAR(64) NOT NULL,
    PRIMARY KEY (`product_sku_id`)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT IGNORE INTO `_073_code_renames` (`product_sku_id`, `country_id`, `product_id`, `old_code`, `new_code`)
SELECT s.`id`, s.`country_id`, s.`product_id`, s.`code`,
       CONCAT(LEFT(s.`code`, 64 - CHAR_LENGTH(CONCAT('-P', s.`product_id`))), '-P', s.`product_id`)
FROM `product_skus` s
         JOIN (SELECT `country_id`,
                      CONVERT(`code` USING utf8mb4) COLLATE utf8mb4_unicode_ci AS `code_ci`,
                      MIN(`product_id`) AS `keep_pid`
               FROM `product_skus`
               GROUP BY `country_id`, CONVERT(`code` USING utf8mb4) COLLATE utf8mb4_unicode_ci
               HAVING COUNT(DISTINCT `product_id`) > 1) d
              ON d.`country_id` = s.`country_id`
                  AND d.`code_ci` = CONVERT(s.`code` USING utf8mb4) COLLATE utf8mb4_unicode_ci
WHERE s.`product_id` <> d.`keep_pid`;

UPDATE `product_skus` s
    JOIN `_073_code_renames` r ON r.`product_sku_id` = s.`id`
    SET s.`code` = r.`new_code`;

-- Safety net: nothing should be left, but if it is, fail before any DDL.
CREATE TEMPORARY TABLE `_073_guard` (
  `code` VARCHAR(64) NOT NULL,
  `ok` TINYINT NOT NULL,
  CONSTRAINT `073_same_code_on_two_products_resolve_first` CHECK (`ok` = 1)
);
INSERT INTO `_073_guard` (`code`, `ok`)
SELECT MIN(`code`), 0
FROM `product_skus`
GROUP BY `country_id`, CONVERT(`code` USING utf8mb4) COLLATE utf8mb4_unicode_ci
HAVING COUNT(DISTINCT `product_id`) > 1;
DROP TEMPORARY TABLE `_073_guard`;

-- ── 1. The table ───────────────────────────────────────────────────────────
CREATE TABLE `sku_list` (
                            `id`              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                            `country_id`      INT UNSIGNED NOT NULL,
                            `code`            VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
                            `product_id`      INT UNSIGNED NOT NULL,
    -- Kept true/false by the product save: a LIVE row exists on that lane.
                            `is_dropshipping` TINYINT(1) NOT NULL DEFAULT 0,
                            `is_services`     TINYINT(1) NOT NULL DEFAULT 0,
    -- Physical total. SIGNED on purpose: orders keep decrementing it exactly as
    -- they decrement the row, so arithmetic never clamps and never drifts — it
    -- can only dip below zero when QS reported fewer units than the rows hold.
                            `stock`           INT NOT NULL DEFAULT 0,
                            `created_at`      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                            `updated_at`      TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                            PRIMARY KEY (`id`),
                            UNIQUE KEY `uq_sku_list_code` (`country_id`, `code`),
    -- Composite-FK targets: pin a product_skus row to this entry's product + country.
                            UNIQUE KEY `uq_sku_list_id_product` (`id`, `product_id`),
                            UNIQUE KEY `uq_sku_list_id_country` (`id`, `country_id`),
    -- Country-less prefix search (catalog search, order import, filters).
                            KEY `idx_sku_list_code` (`code`),
                            KEY `idx_sku_list_product` (`product_id`),
                            CONSTRAINT `fk_sku_list_country` FOREIGN KEY (`country_id`) REFERENCES `countries` (`id`) ON UPDATE CASCADE,
                            CONSTRAINT `fk_sku_list_product` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── 2. Backfill ────────────────────────────────────────────────────────────
-- Total = Σ ALL rows (archived included): an archived row's units are then
-- exactly "unallocated", and restoring it takes them back — the same rule the
-- application follows from now on.
INSERT INTO `sku_list` (`country_id`, `code`, `product_id`, `is_dropshipping`, `is_services`, `stock`)
SELECT `country_id`,
       MIN(CONVERT(`code` USING utf8mb4)),
       MIN(`product_id`),
       MAX(`deleted_at` IS NULL AND `sale_type` = 'dropshipping'),
       MAX(`deleted_at` IS NULL AND `sale_type` = 'wholesale'),
       SUM(`stock`)
FROM `product_skus`
GROUP BY `country_id`, CONVERT(`code` USING utf8mb4) COLLATE utf8mb4_unicode_ci;

ALTER TABLE `product_skus`
    ADD COLUMN `sku_list_id` BIGINT UNSIGNED NULL AFTER `country_id`;

UPDATE `product_skus` s
    JOIN `sku_list` l ON l.`country_id` = s.`country_id`
    AND l.`code` = CONVERT(s.`code` USING utf8mb4) COLLATE utf8mb4_unicode_ci
    SET s.`sku_list_id` = l.`id`;

-- ── 3. Keys: the code-scoped uniqueness becomes sku_list-scoped ────────────
ALTER TABLE `product_skus`
    MODIFY COLUMN `sku_list_id` BIGINT UNSIGNED NOT NULL,
DROP INDEX `uq_sku_code_scope`,
  ADD UNIQUE KEY `uq_sku_list_scope` (`sku_list_id`, `sale_type`, `merchant_key`),
  ADD CONSTRAINT `fk_sku_list_product_pin` FOREIGN KEY (`sku_list_id`, `product_id`)
      REFERENCES `sku_list` (`id`, `product_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_sku_list_country_pin` FOREIGN KEY (`sku_list_id`, `country_id`)
      REFERENCES `sku_list` (`id`, `country_id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- ── 4. The column goes ─────────────────────────────────────────────────────
ALTER TABLE `product_skus` DROP COLUMN `code`;