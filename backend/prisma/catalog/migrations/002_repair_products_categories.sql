-- ─────────────────────────────────────────────────────────────────────────────
-- Repair — database: e_global_trading
--
-- Incident: the `products` and `categories` tables were accidentally stripped
-- of their keys/indexes/FKs (and `categories` lost all of its row data — no
-- backup existed anywhere on this machine or its dump/backup DBs). Row data
-- on `products` itself was NOT affected: 1,088 rows, no duplicate ids/slugs.
--
-- This migration:
--   1. Restores `categories` structure (PK, unique slug, sort index,
--      `products_count`) and reseeds it with PLACEHOLDER rows — one per
--      category_id still referenced by a product row — so the FK below can
--      be added without orphaning any product. Names are placeholders; a
--      human must rename them via the admin.
--   2. Restores `products` structure to match schema.prisma exactly: PK,
--      unique slug, the 3 columns added by 001 (price, compare_at_price,
--      updated_at), every secondary/fulltext index, and both FKs.
--   3. Restores `collection_products.fk_cp_product`, which was dropped as a
--      side effect of `products.id` losing its key.
--
-- STRICTLY ADDITIVE / restorative. No column dropped, no data deleted.
-- ─────────────────────────────────────────────────────────────────────────────

SET NAMES utf8mb4;

-- ── 1. categories: structure ──────────────────────────────────────────────
ALTER TABLE `categories`
  ADD PRIMARY KEY (`id`),
  MODIFY `id` int(10) unsigned NOT NULL AUTO_INCREMENT;

ALTER TABLE `categories`
  ADD COLUMN `products_count` int UNSIGNED NOT NULL DEFAULT '0' AFTER `sort_order`,
  ADD UNIQUE KEY `uq_categories_slug` (`slug`),
  ADD KEY `idx_categories_sort_order` (`sort_order`);

-- Placeholder rows — one per category_id still referenced by `products`.
-- products_count is seeded from the real, current count per id.
INSERT INTO `categories` (`id`, `name_ar`, `name_en`, `name_ru`, `slug`, `active`, `sort_order`, `products_count`) VALUES
  (1,  'فئة 1 (يرجى إعادة التسمية)',  'Category 1 (please rename)',  'Категория 1 (переименуйте)',  'category-1',  1, 1,  102),
  (2,  'فئة 2 (يرجى إعادة التسمية)',  'Category 2 (please rename)',  'Категория 2 (переименуйте)',  'category-2',  1, 2,  7),
  (3,  'فئة 3 (يرجى إعادة التسمية)',  'Category 3 (please rename)',  'Категория 3 (переименуйте)',  'category-3',  1, 3,  104),
  (4,  'فئة 4 (يرجى إعادة التسمية)',  'Category 4 (please rename)',  'Категория 4 (переименуйте)',  'category-4',  1, 4,  415),
  (5,  'فئة 5 (يرجى إعادة التسمية)',  'Category 5 (please rename)',  'Категория 5 (переименуйте)',  'category-5',  1, 5,  11),
  (6,  'فئة 6 (يرجى إعادة التسمية)',  'Category 6 (please rename)',  'Категория 6 (переименуйте)',  'category-6',  1, 6,  16),
  (7,  'فئة 7 (يرجى إعادة التسمية)',  'Category 7 (please rename)',  'Категория 7 (переименуйте)',  'category-7',  1, 7,  2),
  (8,  'فئة 8 (يرجى إعادة التسمية)',  'Category 8 (please rename)',  'Категория 8 (переименуйте)',  'category-8',  1, 8,  9),
  (9,  'فئة 9 (يرجى إعادة التسمية)',  'Category 9 (please rename)',  'Категория 9 (переименуйте)',  'category-9',  1, 9,  183),
  (11, 'فئة 11 (يرجى إعادة التسمية)', 'Category 11 (please rename)', 'Категория 11 (переименуйте)', 'category-11', 1, 11, 44),
  (12, 'فئة 12 (يرجى إعادة التسمية)', 'Category 12 (please rename)', 'Категория 12 (переименуйте)', 'category-12', 1, 12, 10),
  (14, 'فئة 14 (يرجى إعادة التسمية)', 'Category 14 (please rename)', 'Категория 14 (переименуйте)', 'category-14', 1, 14, 14),
  (15, 'فئة 15 (يرجى إعادة التسمية)', 'Category 15 (please rename)', 'Категория 15 (переименуйте)', 'category-15', 1, 15, 45),
  (17, 'فئة 17 (يرجى إعادة التسمية)', 'Category 17 (please rename)', 'Категория 17 (переименуйте)', 'category-17', 1, 17, 90),
  (18, 'فئة 18 (يرجى إعادة التسمية)', 'Category 18 (please rename)', 'Категория 18 (переименуйте)', 'category-18', 1, 18, 16),
  (19, 'فئة 19 (يرجى إعادة التسمية)', 'Category 19 (please rename)', 'Категория 19 (переименуйте)', 'category-19', 1, 19, 6),
  (20, 'فئة 20 (يرجى إعادة التسمية)', 'Category 20 (please rename)', 'Категория 20 (переименуйте)', 'category-20', 1, 20, 12);

-- ids 10, 13, 16 were never referenced by any product row, so no placeholder
-- is created for them; next auto-generated category starts clear of the
-- range that was in use.
ALTER TABLE `categories` AUTO_INCREMENT = 21;

-- ── 2. products: structure ────────────────────────────────────────────────
ALTER TABLE `products`
  ADD PRIMARY KEY (`id`),
  MODIFY `id` int(10) unsigned NOT NULL AUTO_INCREMENT;

ALTER TABLE `products` AUTO_INCREMENT = 1157;

ALTER TABLE `products`
  ADD COLUMN `price`            decimal(12,2) DEFAULT NULL AFTER `availability`,
  ADD COLUMN `compare_at_price` decimal(12,2) DEFAULT NULL AFTER `price`,
  ADD COLUMN `updated_at`       timestamp     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER `created_at`;

ALTER TABLE `products`
  ADD UNIQUE KEY `uq_products_slug` (`slug`);

ALTER TABLE `products`
  ADD KEY `idx_products_country_id`         (`country_id`),
  ADD KEY `idx_products_category_id`        (`category_id`),
  ADD KEY `idx_products_availability`       (`availability`),
  ADD KEY `idx_products_sort_order`         (`sort_order`),
  ADD KEY `idx_products_avail_cat_sort`     (`availability`, `category_id`, `sort_order`),
  ADD KEY `idx_products_avail_country_sort` (`availability`, `country_id`, `sort_order`),
  ADD KEY `idx_products_avail_badge_sort`   (`availability`, `badge`, `sort_order`),
  ADD KEY `idx_products_avail_created`      (`availability`, `created_at` DESC),
  ADD KEY `idx_products_avail_price`        (`availability`, `price`),
  ADD KEY `idx_products_updated_at`         (`updated_at`);

ALTER TABLE `products`
  ADD FULLTEXT KEY `ft_products_titles` (`title_ar`, `title_en`, `title_ru`);

ALTER TABLE `products`
  ADD CONSTRAINT `fk_products_category` FOREIGN KEY (`category_id`)
    REFERENCES `categories` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_products_country` FOREIGN KEY (`country_id`)
    REFERENCES `countries` (`id`) ON UPDATE CASCADE;

-- ── 3. collection_products: restore the side-effect-dropped FK ───────────
ALTER TABLE `collection_products`
  ADD CONSTRAINT `fk_cp_product` FOREIGN KEY (`product_id`)
    REFERENCES `products` (`id`) ON DELETE CASCADE ON UPDATE CASCADE;
