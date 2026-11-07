-- 111_black_friday_banner_order.sql — 110 gave the Black Friday slides
-- sort_order 0/1, which tied with seed slide 1 and interleaved them. Seed
-- slides use 1..4, so the new ones go below that. Re-run = no-op.
UPDATE `banners` SET `sort_order` = -2 WHERE `image_en` = '/banners/black-friday-1-desktop.jpg';
UPDATE `banners` SET `sort_order` = -1 WHERE `image_en` = '/banners/black-friday-2-desktop.jpg';
