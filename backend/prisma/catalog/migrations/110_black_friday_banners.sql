-- 110_black_friday_banners.sql — the two Black Friday hero slides.
--
-- Artwork has its copy baked in (English only), so the same file fills the
-- ar/en/ru columns. Slide 2 ships no mobile crop, so it falls back to its
-- desktop image. sort_order 0/1 puts them ahead of the four seed slides.
-- Re-run = no-op (keyed on image_en). Banner reads are cached: flush the
-- `banners` cache after applying (cache-flush CLI / dashboard).
INSERT INTO `banners`
  (`alt_ar`, `alt_en`, `alt_ru`,
   `image_ar`, `image_en`, `image_ru`,
   `image_mobile_ar`, `image_mobile_en`, `image_mobile_ru`,
   `href`, `is_external`, `active`, `sort_order`)
SELECT * FROM (SELECT
  'Black Friday. More products. More profits.' AS a1, 'Black Friday. More products. More profits.' AS a2, 'Black Friday. More products. More profits.' AS a3,
  '/banners/black-friday-1-desktop.jpg' AS i1, '/banners/black-friday-1-desktop.jpg' AS i2, '/banners/black-friday-1-desktop.jpg' AS i3,
  '/banners/black-friday-1-mobile.jpg' AS m1, '/banners/black-friday-1-mobile.jpg' AS m2, '/banners/black-friday-1-mobile.jpg' AS m3,
  '/all-products' AS h, 0 AS e, 1 AS act, 0 AS so) t
WHERE NOT EXISTS (SELECT 1 FROM `banners` WHERE `image_en` = '/banners/black-friday-1-desktop.jpg');

INSERT INTO `banners`
  (`alt_ar`, `alt_en`, `alt_ru`,
   `image_ar`, `image_en`, `image_ru`,
   `href`, `is_external`, `active`, `sort_order`)
SELECT * FROM (SELECT
  'Black Friday. More products. More savings.' AS a1, 'Black Friday. More products. More savings.' AS a2, 'Black Friday. More products. More savings.' AS a3,
  '/banners/black-friday-2-desktop.jpg' AS i1, '/banners/black-friday-2-desktop.jpg' AS i2, '/banners/black-friday-2-desktop.jpg' AS i3,
  '/all-products' AS h, 0 AS e, 1 AS act, 1 AS so) t
WHERE NOT EXISTS (SELECT 1 FROM `banners` WHERE `image_en` = '/banners/black-friday-2-desktop.jpg');
