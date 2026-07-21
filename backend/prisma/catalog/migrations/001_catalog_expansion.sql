-- ─────────────────────────────────────────────────────────────────────────────
-- Catalog expansion — database: e_global_trading
--
-- STRICTLY ADDITIVE. No column is renamed. No column is dropped. No existing
-- index is replaced. Every statement below either creates a new table or adds
-- a new column / index to an existing one.
--
-- Run once:  mysql -u <user> -p e_global_trading < 001_catalog_expansion.sql
--
-- Design notes are inline. The governing question for every index here is
-- CLAUDE.md §5: "what if this table has 10 million rows?"
-- ─────────────────────────────────────────────────────────────────────────────

SET NAMES utf8mb4;
SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";

-- ═════════════════════════════════════════════════════════════════════════════
-- 1. products — new columns
-- ═════════════════════════════════════════════════════════════════════════════
--
-- `price` / `compare_at_price`: DECIMAL, never FLOAT. Money in binary floating
-- point is a correctness bug waiting for a rounding complaint. `compare_at_price`
-- is the "before discount" figure and is NULL when there is no discount — the UI
-- shows the struck-through price only when it is non-NULL *and* greater than
-- `price`, so a stale or equal value can never render a fake discount.
--
-- Deliberately NO `currency` column on products. Currency is a property of the
-- product's country (`countries.currency_code` / `currency_symbol`), which
-- already exists. Duplicating it here would create two sources of truth that
-- drift, and the first symptom of that drift is a price shown in the wrong
-- currency — the worst class of bug this catalog could have.
--
-- Prices are NOT converted between currencies at display time. Each product is
-- priced in its own country's currency and rendered with that country's symbol.
-- `countries.exchange_rate` therefore does not participate in the public
-- catalog's read path at all.
--
-- `updated_at`: drives cache invalidation and `<lastmod>` in the sitemap.
--
ALTER TABLE `products`
  ADD COLUMN `price`            decimal(12,2) DEFAULT NULL AFTER `availability`,
  ADD COLUMN `compare_at_price` decimal(12,2) DEFAULT NULL AFTER `price`,
  ADD COLUMN `updated_at`       timestamp     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER `created_at`;

-- ── products: composite indexes for the actual query shapes ──────────────────
--
-- The four existing single-column indexes (country_id, category_id,
-- availability, sort_order) are kept untouched, but MySQL can only use one of
-- them per query. Every catalog listing filters on `availability` first and then
-- sorts, so the leading column of each composite is `availability`.
--
-- Column order is (equality predicates …, sort column) so a single index
-- satisfies both the WHERE and the ORDER BY and the optimizer never falls back
-- to a filesort over the whole result set.
--
ALTER TABLE `products`
  -- "All Products" filtered by category, default sort
  ADD KEY `idx_products_avail_cat_sort`     (`availability`, `category_id`, `sort_order`),
  -- "All Products" filtered by country, default sort
  ADD KEY `idx_products_avail_country_sort` (`availability`, `country_id`, `sort_order`),
  --
  -- THE section index. `badge` is the single column that decides whether a
  -- product belongs to "Limited", "Top Selling", or any future rail, and it
  -- stays freely editable content — so it must be indexed, not scanned.
  --
  -- Key length: 1 (tinyint) + 482 (varchar(120) utf8mb4 + length prefix)
  -- + 4 (int) = ~487 bytes, comfortably under InnoDB's 3072-byte limit, so the
  -- full column is indexed and no prefix truncation breaks the ORDER BY.
  --
  -- Consequence to be aware of: the exact badge string is now load-bearing for
  -- the homepage. The resolver reads each section's badge value from AppSetting
  -- rather than hardcoding it, so renaming a badge is one admin edit and not a
  -- deploy.
  ADD KEY `idx_products_avail_badge_sort`   (`availability`, `badge`, `sort_order`),
  -- "Sort by newest" and sitemap generation
  ADD KEY `idx_products_avail_created`      (`availability`, `created_at` DESC),
  -- Price sorting and price-range filters in the All Products sidebar
  ADD KEY `idx_products_avail_price`        (`availability`, `price`),
  -- Sitemap <lastmod> / incremental cache warming
  ADD KEY `idx_products_updated_at`         (`updated_at`);

-- ── products: full-text index for the text search box ────────────────────────
--
-- Powers the navbar search and its live suggestions. One combined FULLTEXT
-- index across all three title columns lets a single MATCH…AGAINST serve every
-- language without the resolver knowing which locale the query is in.
--
-- NOTE: the default parser tokenises on whitespace/punctuation, which is
-- correct for Arabic, Latin and Cyrillic. Do NOT switch to the ngram parser —
-- that is CJK-specific and would degrade all three of these languages. Typo
-- tolerance is layered on in the application; FULLTEXT is the fast
-- candidate-generation stage, not the whole ranking.
--
ALTER TABLE `products`
  ADD FULLTEXT KEY `ft_products_titles` (`title_ar`, `title_en`, `title_ru`);


-- ═════════════════════════════════════════════════════════════════════════════
-- 2. categories — denormalized product count
-- ═════════════════════════════════════════════════════════════════════════════
--
-- The homepage renders every category tile with a product count. Doing that as
-- COUNT(*) per tile is N queries per page view, each one a scan. Denormalize it,
-- refresh it in a scheduled job, serve it from cache. Counts on a marketing page
-- do not need to be transactionally exact — and the UI rounds them down to the
-- nearest 100 anyway, which absorbs batch lag for free.
--
ALTER TABLE `categories`
  ADD COLUMN `products_count` int UNSIGNED NOT NULL DEFAULT '0' AFTER `sort_order`;


-- ═════════════════════════════════════════════════════════════════════════════
-- 3. countries — display image + denormalized product count
-- ═════════════════════════════════════════════════════════════════════════════
--
-- The existing table already has: id, name_ar, name_en, name_ru, code (char(2),
-- indexed), currency_code, currency_symbol, exchange_rate, flag_svg, active,
-- sort_order. Only two things are missing for the homepage.
--
-- `image`: the country tiles are specified as photographic images, NOT flags.
-- `flag_svg` is kept and untouched — it stays useful for compact UI (filter
-- sidebar rows, search results) where a flag reads better than a photo.
--
-- No `slug` column is added, on purpose. `code` is ISO-3166 alpha-2, already
-- indexed, and immutable by nature — `/all-products?country=ma` is a better URL
-- key than an editable slug that can be renamed into a dead link.
--
ALTER TABLE `countries`
  ADD COLUMN `image`          varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL AFTER `flag_svg`,
  ADD COLUMN `products_count` int UNSIGNED NOT NULL DEFAULT '0' AFTER `sort_order`;

-- Country tiles are listed by (active, sort_order) on every homepage render.
ALTER TABLE `countries`
  ADD KEY `idx_countries_active_sort` (`active`, `sort_order`);


-- ═════════════════════════════════════════════════════════════════════════════
-- 4. collections (new table)
-- ═════════════════════════════════════════════════════════════════════════════
--
-- Mirrors the `categories` shape deliberately: same trilingual column pattern,
-- same slug/active/sort_order convention, same collation. A new table that looks
-- like the tables around it is a table the next engineer can read without
-- asking.
--
-- A collection is an editorial grouping ("Winter Picks", "Under $10") —
-- orthogonal to `category`, which is taxonomy. That is why this is many-to-many
-- while `products.category_id` stays a plain single FK.
--
CREATE TABLE IF NOT EXISTS `collections` (
  `id`             int UNSIGNED NOT NULL AUTO_INCREMENT,
  `name_ar`        varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name_en`        varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `name_ru`        varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `slug`           varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `image`          varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `active`         tinyint(1)   NOT NULL DEFAULT '1',
  `sort_order`     int          NOT NULL DEFAULT '0',
  `products_count` int UNSIGNED NOT NULL DEFAULT '0',
  `created_at`     timestamp    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`     timestamp    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_collections_slug` (`slug`),
  KEY `idx_collections_active_sort` (`active`, `sort_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── collection_products pivot ────────────────────────────────────────────────
--
-- Composite PK (collection_id, product_id) gives uniqueness AND the "products in
-- this collection" lookup in one structure — no surrogate id, no second unique
-- index, no duplicate-row bug.
--
-- The reverse index (product_id, collection_id) serves "which collections is
-- this product in?" on the product page. Both directions covered, neither scans.
--
-- ON DELETE CASCADE both sides: a pivot row is meaningless once either end is
-- gone, so the database enforces that rather than trusting application code to
-- remember.
--
CREATE TABLE IF NOT EXISTS `collection_products` (
  `collection_id` int UNSIGNED NOT NULL,
  `product_id`    int UNSIGNED NOT NULL,
  `sort_order`    int          NOT NULL DEFAULT '0',
  PRIMARY KEY (`collection_id`, `product_id`),
  KEY `idx_cp_product` (`product_id`, `collection_id`),
  KEY `idx_cp_collection_sort` (`collection_id`, `sort_order`),
  CONSTRAINT `fk_cp_collection` FOREIGN KEY (`collection_id`)
    REFERENCES `collections` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_cp_product` FOREIGN KEY (`product_id`)
    REFERENCES `products` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ═════════════════════════════════════════════════════════════════════════════
-- 5. banners (new table) — the 2:1 hero slider
-- ═════════════════════════════════════════════════════════════════════════════
--
-- Per-locale image AND link, because a promotional banner is artwork with text
-- baked into it; serving an Arabic audience English-lettered artwork is the kind
-- of detail that quietly costs conversions.
--
-- `starts_at` / `ends_at` let marketing schedule a campaign without a deploy and
-- let an expired banner drop out of rotation on its own.
--
-- The banner is pure artwork — the image IS the content, no text fields beyond
-- alt (which is an accessibility/SEO requirement, not copy).
CREATE TABLE IF NOT EXISTS `banners` (
  `id`         int UNSIGNED NOT NULL AUTO_INCREMENT,
  -- Accessible alt text, per locale. An <img> with no alt on the largest
  -- element of the homepage is an SEO and accessibility own-goal.
  `alt_ar`     varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `alt_en`     varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `alt_ru`     varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  -- 2:1 artwork, one per locale (fallback: requested → en → first non-null).
  `image_ar`   varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `image_en`   varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `image_ru`   varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  -- Narrower artwork for phones; NULL falls back to the 2:1 image.
  `image_mobile_ar` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `image_mobile_en` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `image_mobile_ru` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  -- Where the whole banner navigates when clicked. The artwork is the primary
  -- CTA; the arrows are deliberately secondary.
  `href`       varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  -- Set when the slide points at the dropshipping service in Project 1, so the
  -- frontend renders a cross-property link (and can tag it for attribution)
  -- instead of a same-app route.
  `is_external` tinyint(1)  NOT NULL DEFAULT '0',
  `active`     tinyint(1)   NOT NULL DEFAULT '1',
  `sort_order` int          NOT NULL DEFAULT '0',
  `starts_at`  timestamp    NULL DEFAULT NULL,
  `ends_at`    timestamp    NULL DEFAULT NULL,
  `created_at` timestamp    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` timestamp    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_banners_active_sort` (`active`, `sort_order`),
  KEY `idx_banners_window` (`starts_at`, `ends_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ═════════════════════════════════════════════════════════════════════════════
-- 6. Cross-database link surface (clickshare_v2 ↔ e_global_trading)
-- ═════════════════════════════════════════════════════════════════════════════
--
-- Both schemas live on the same MySQL instance, so InnoDB *can* enforce a real
-- foreign key across them:
--
--     ALTER TABLE `e_global_trading`.`products`
--       ADD CONSTRAINT `fk_products_owner`
--       FOREIGN KEY (`owner_user_id`)
--       REFERENCES `clickshare_v2`.`users` (`id`);
--
-- Two things to understand before using that, both of which bite later:
--
--   1. It only works while the two schemas share one server instance. The day
--      the catalog moves to its own host, the constraint cannot follow and must
--      be re-implemented in the application layer.
--   2. Prisma cannot model a relation whose two sides live in different
--      datasources. Even with the FK in place, Prisma sees only an integer
--      column; the join is stitched in the resolver, batched via DataLoader,
--      never per-row.
--
-- No such column is added yet — nothing in the current spec requires the public
-- catalog to know about a user, and an unused cross-database FK is a permanent
-- deployment constraint bought for nothing.
--
-- When the requirement arrives, the column goes HERE as a plain indexed
-- `bigint UNSIGNED` with the FK left OFF, so that a future database split costs
-- a migration rather than a re-architecture.
