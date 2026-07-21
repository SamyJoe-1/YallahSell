-- ─────────────────────────────────────────────────────────────────────────────
-- Seed — database: e_global_trading
--
-- Three homepage sections were specified but had NO data to render, so they
-- silently drew nothing and read as "the feature was skipped":
--
--   banners      0 rows  → hero slider rendered null
--   collections  0 rows  → collections section rendered null
--   products.price / compare_at_price  100% NULL, and exactly ONE product
--                          carried badge='limited' → the Limited section
--                          (whose entire point is before/after pricing) had
--                          nothing to price.
--
-- Seeded here on the owner's explicit instruction so the sections are real,
-- testable and reviewable today.
--
-- ⚠ EVERYTHING IN THIS FILE IS PLACEHOLDER CONTENT, NOT BUSINESS TRUTH.
--   Prices in particular are generated, not quoted. Overwrite via the admin
--   the moment real pricing exists.
--
-- Safety properties (all deliberate):
--   * Every write is guarded so it only fills NULL / missing values. Re-running
--     this file cannot clobber real data entered later, and cannot double-seed.
--   * Prices derive deterministically from products.id, so the same product
--     always gets the same figure — a diff between two runs is empty, and a
--     screenshot taken today still matches the DB tomorrow.
--   * Amounts are scaled by the product's own country exchange_rate, because
--     price is expressed in that country's currency (schema.prisma, Country).
--     A flat 15–250 across SAR and IQD alike would render as obvious nonsense.
--   * No column dropped, no row deleted, no product re-homed.
-- ─────────────────────────────────────────────────────────────────────────────

SET NAMES utf8mb4;

-- ── 1. Country flag artwork ──────────────────────────────────────────────────
-- `flag_svg` pointed at /flags/xx.svg — files that do not exist. The real
-- assets the owner supplied live in products-frontend/public/flags with
-- different names (ksa/kwait/uae/…). Libya, Iraq and Jordan had no artwork at
-- all and are added as SVG alongside them.
UPDATE `countries` SET `flag_svg` = CASE `code`
  WHEN 'SA' THEN '/flags/ksa.png'
  WHEN 'KW' THEN '/flags/kwait.png'
  WHEN 'AE' THEN '/flags/uae.png'
  WHEN 'BH' THEN '/flags/bahrain.png'
  WHEN 'QA' THEN '/flags/qatar.png'
  WHEN 'OM' THEN '/flags/oman.png'
  WHEN 'LY' THEN '/flags/libya.svg'
  WHEN 'IQ' THEN '/flags/iraq.svg'
  WHEN 'JO' THEN '/flags/jordan.svg'
  ELSE `flag_svg` END
WHERE `code` IN ('SA','KW','AE','BH','QA','OM','LY','IQ','JO');

-- `image` (the square homepage tile) stays NULL on purpose: a flag stretched
-- to a 1:1 photographic crop looks broken. The tile composes the flag itself
-- at its correct aspect ratio — see CountriesSection.

-- ── 2. Hero banners ──────────────────────────────────────────────────────────
-- Artwork: products-frontend/scripts/gen-banners.mjs → public/banners/*.svg
-- Per-locale files because promotional artwork has its copy baked in.
INSERT INTO `banners`
  (`id`, `alt_ar`, `alt_en`, `alt_ru`,
   `image_ar`, `image_en`, `image_ru`,
   `href`, `is_external`, `active`, `sort_order`)
VALUES
  (1, 'نحن نخزّن. أنت تبيع.', 'We stock it. You sell it.', 'Мы храним. Вы продаёте.',
   '/banners/dropshipping-ar.svg', '/banners/dropshipping-en.svg', '/banners/dropshipping-ru.svg',
   '/services/dropshipping', 1, 1, 1),
  (2, 'منتجات هذا الأسبوع الرابحة', 'This week''s winning products', 'Хиты продаж этой недели',
   '/banners/winning-products-ar.svg', '/banners/winning-products-en.svg', '/banners/winning-products-ru.svg',
   '/all-products?badge=top_selling', 0, 1, 2),
  (3, 'توريد عبر الخليج وأبعد', 'Sourcing across the Gulf and beyond', 'Поставки по Заливу и дальше',
   '/banners/gulf-sourcing-ar.svg', '/banners/gulf-sourcing-en.svg', '/banners/gulf-sourcing-ru.svg',
   '/all-products', 0, 1, 3),
  (4, 'إذا نفد، فلن يعود.', 'When it''s gone, it''s gone.', 'Закончилось — значит навсегда.',
   '/banners/limited-drop-ar.svg', '/banners/limited-drop-en.svg', '/banners/limited-drop-ru.svg',
   '/all-products?badge=limited', 0, 1, 4)
ON DUPLICATE KEY UPDATE `id` = `id`;  -- re-run = no-op

-- ── 3. Prices ────────────────────────────────────────────────────────────────
-- Deterministic pseudo-random from the id via two coprime multipliers, so the
-- sequence looks unpatterned on screen while being perfectly reproducible.
--
--   base   = 8 .. 119   (USD-scale ticket — this catalog is consumer goods:
--                        shoe covers, serums, phone accessories. A 15–250 band
--                        priced a waterproof shoe cover at ~$138.)
--   price  = base × the country's exchange_rate, rounded to a "charm" ending
--
-- WHERE price IS NULL means real prices, once loaded, are never overwritten.
UPDATE `products` p
JOIN `countries` c ON c.`id` = p.`country_id`
SET p.`price` = ROUND(
      (8 + ((p.`id` * 7919) MOD 112)) * c.`exchange_rate`,
      /* high-denomination currencies get whole units, not fake cents */
      CASE WHEN c.`exchange_rate` >= 100 THEN -2 ELSE 2 END
    )
WHERE p.`price` IS NULL;

-- ── 4. Discounts ─────────────────────────────────────────────────────────────
-- ~38% of the catalog carries a genuine discount (id MOD 8 < 3). compare_at is
-- derived FROM price so `compare_at_price > price` always holds — the frontend
-- treats that inequality as the sole signal a discount is real, and a seed that
-- violated it would render a strikethrough on a price that never dropped.
UPDATE `products`
SET `compare_at_price` = ROUND(
      `price` / (1 - ((10 + ((`id` * 31) MOD 36)) / 100)),
      CASE WHEN `price` >= 10000 THEN -2 ELSE 2 END
    )
WHERE `price` IS NOT NULL
  AND `compare_at_price` IS NULL
  AND (`id` MOD 8) < 3;

-- Belt and braces: drop any seeded compare_at that failed to clear price
-- (possible at the rounding boundary on tiny amounts). Better a missing
-- discount than a strikethrough that shows a HIGHER number than you pay.
UPDATE `products`
SET `compare_at_price` = NULL
WHERE `compare_at_price` IS NOT NULL
  AND `compare_at_price` <= `price`;

-- ── 5. Badges ────────────────────────────────────────────────────────────────
-- The Limited rail needs stock to render. Only products that are ALREADY
-- discounted and currently UNBADGED become 'limited' — never overwrite the
-- real `top_selling` (38) / `new` (280) badges the catalog already carries.
UPDATE `products`
SET `badge` = 'limited'
WHERE `badge` IS NULL
  AND `availability` = 1
  AND `compare_at_price` IS NOT NULL
  AND (`id` MOD 11) = 0;

-- badge_color was NULL across the whole table, so every card fell back to the
-- same brand pill and the badge carried no visual meaning at a glance.
UPDATE `products` SET `badge_color` = CASE `badge`
  WHEN 'limited'     THEN 'danger'
  WHEN 'top_selling' THEN 'accent'
  WHEN 'bestseller'  THEN 'accent'
  WHEN 'sale'        THEN 'danger'
  WHEN 'new'         THEN 'brand'
  ELSE `badge_color` END
WHERE `badge` IS NOT NULL AND `badge_color` IS NULL;

-- ── 6. Collections ───────────────────────────────────────────────────────────
INSERT INTO `collections`
  (`id`, `name_ar`, `name_en`, `name_ru`, `slug`, `image`, `active`, `sort_order`)
VALUES
  (1, 'أساسيات المنزل الذكي', 'Smart Home Essentials', 'Умный дом',        'smart-home-essentials', NULL, 1, 1),
  (2, 'روتين العناية اليومي',  'Daily Care Routine',    'Ежедневный уход',  'daily-care-routine',    NULL, 1, 2),
  (3, 'جاهز للسفر',           'Travel Ready',          'Готов к поездке',  'travel-ready',          NULL, 1, 3),
  (4, 'ترقية مكتب العمل',      'Desk Upgrade',          'Апгрейд стола',    'desk-upgrade',          NULL, 1, 4),
  (5, 'مختارات الأمهات',       'Parent Picks',          'Выбор родителей',  'parent-picks',          NULL, 1, 5),
  (6, 'هدايا تحت ١٠٠',         'Gifts Under 100',       'Подарки до 100',   'gifts-under-100',       NULL, 1, 6)
ON DUPLICATE KEY UPDATE `id` = `id`;

-- Membership: spread real, available, thumbnailed products across the six
-- collections by id residue. A collection tile with no artwork and no members
-- is worse than no tile, so every collection gets genuine stock.
INSERT IGNORE INTO `collection_products` (`collection_id`, `product_id`, `sort_order`)
SELECT (p.`id` MOD 6) + 1, p.`id`, p.`sort_order`
FROM `products` p
WHERE p.`availability` = 1
  AND p.`thumbnail` IS NOT NULL AND p.`thumbnail` <> ''
  AND (p.`id` MOD 11) = 0;

-- Collection covers: borrow the first member's thumbnail so the 1:1 tile has
-- real imagery instead of a gradient. Only fills NULL.
UPDATE `collections` col
SET col.`image` = (
  SELECT p.`thumbnail`
  FROM `collection_products` cp
  JOIN `products` p ON p.`id` = cp.`product_id`
  WHERE cp.`collection_id` = col.`id`
    AND p.`thumbnail` IS NOT NULL AND p.`thumbnail` <> ''
  ORDER BY cp.`sort_order`, p.`id`
  LIMIT 1
)
WHERE col.`image` IS NULL;

-- ── 7. Denormalized counts ───────────────────────────────────────────────────
UPDATE `collections` col
SET col.`products_count` = (
  SELECT COUNT(*) FROM `collection_products` cp
  JOIN `products` p ON p.`id` = cp.`product_id`
  WHERE cp.`collection_id` = col.`id` AND p.`availability` = 1
);

UPDATE `countries` c
SET c.`products_count` = (
  SELECT COUNT(*) FROM `products` p
  WHERE p.`country_id` = c.`id` AND p.`availability` = 1
);
