-- ─────────────────────────────────────────────────────────────────────────────
-- Restore — database: e_global_trading
--
-- Migration 002 reseeded `categories` with PLACEHOLDER rows ("Category N
-- (please rename)") on the stated grounds that no backup existed. That was
-- wrong: a full mysqldump of this database is on the owner's Desktop at
--   C:\Users\pc\Desktop\e_global_sourcing.sql
-- and it contains all 20 real categories with their ar/en/ru names,
-- descriptions, cover images and lucide icon names.
--
-- This migration replaces the placeholders with the real data.
--
--   * Matched by PRIMARY KEY id, so every products.category_id FK stays valid
--     and no product is re-homed.
--   * `products_count` is deliberately NOT in the column list — existing rows
--     keep the live count 002 computed; the 3 restored-but-unreferenced ids
--     (10, 13, 16) get the column default 0 and are corrected by the
--     recount at the bottom of this file.
--   * ids 10, 13, 16 exist in the dump but were never referenced by a product,
--     so 002 never created them. They are inserted here — losing three real
--     categories just because they are currently empty would be a second
--     data loss on top of the first.
--
-- STRICTLY restorative. No column dropped, no product row touched.
-- ─────────────────────────────────────────────────────────────────────────────

SET NAMES utf8mb4;

-- ── Real category data, recovered from the dump ──────────────────────────────
INSERT INTO `categories` (`id`, `name_ar`, `name_en`, `name_ru`, `slug`, `description_ar`, `description_en`, `description_ru`, `image`, `icon`, `active`, `sort_order`) VALUES
(1, 'إلكترونيات', 'Electronics', 'Электроника', 'electronics', 'أجهزة عالية الطلب مناسبة للمتاجر الإلكترونية.', 'High-demand devices suited for ecommerce stores.', 'Востребованная электроника для интернет-магазинов.', 'https://dashboard.e-global-trading.com/storage/categories/01KR5Y2BSDN5PKDA73Y5WFJF8D.png', 'MonitorSmartphone', 1, 1),
(2, 'أزياء', 'Fashion', 'Мода', 'fashion', 'منتجات أزياء وإكسسوارات قابلة للتخصيص.', 'Fashion items and accessories with customization options.', 'Товары моды и аксессуары с возможностью кастомизации.', 'https://dashboard.e-global-trading.com/storage/categories/01KR5Y3BQ7TBN72E4RYQB1WZTK.png', 'Shirt', 1, 2),
(3, 'المنزل والمطبخ', 'Home & Kitchen', 'Дом и кухня', 'home-kitchen', 'حلول منزلية عملية وتجهيزات مطبخ حديثة.', 'Practical home solutions and modern kitchen products.', 'Практичные товары для дома и кухни.', 'https://dashboard.e-global-trading.com/storage/categories/01KR5Y44Y7KMD6TF5Q4TVSHXJN.png', 'CookingPot', 1, 3),
(4, 'الجمال والعناية', 'Beauty & Personal Care', 'Красота и уход', 'beauty-personal-care', 'مستلزمات العناية الشخصية والجمال للعلامات الخاصة.', 'Beauty and personal care products for private labels.', 'Товары красоты и ухода для private label.', 'https://dashboard.e-global-trading.com/storage/categories/01KR5Y4SVWX06KXST4X0A49XVF.png', 'Sparkles', 1, 4),
(5, 'الأطفال', 'Baby & Kids', 'Детские товары', 'baby-kids', 'منتجات آمنة ومناسبة لفئة الأطفال.', 'Safe and reliable products for the kids segment.', 'Безопасные товары для детского сегмента.', 'https://dashboard.e-global-trading.com/storage/categories/01KR5Y5CX4ZA94C9E16DN6TTT9.png', 'Baby', 1, 5),
(6, 'الرياضة والهواء الطلق', 'Sports & Outdoors', 'Спорт и отдых', 'sports-outdoors', 'منتجات رياضية ومستلزمات الاستخدام الخارجي.', 'Sports gear and outdoor essentials for active shoppers.', 'Спортивные товары и товары для отдыха на природе.', 'https://dashboard.e-global-trading.com/storage/categories/01KR5Y68ZT1KRM4S9EA4ACWS8F.png', 'Dumbbell', 1, 6),
(7, 'مستلزمات المكاتب', 'Office Supplies', 'Офисные товары', 'office-supplies', 'أدوات مكتبية مناسبة للشركات والمتاجر.', 'Office-ready goods for business and retail channels.', 'Офисные товары для бизнеса и розницы.', 'https://dashboard.e-global-trading.com/storage/categories/01KRTF7RFTBJHQXYASF2RB0WW1.png', 'BriefcaseBusiness', 1, 7),
(8, 'السيارات', 'Automotive', 'Автотовары', 'automotive', 'إكسسوارات سيارات واستهلاكات عالية المبيعات.', 'Automotive accessories and fast-moving consumables.', 'Автоаксессуары и расходные материалы.', 'https://dashboard.e-global-trading.com/storage/categories/01KR5Y7T59DFX3G5VXTT4ZGSBS.png', 'Car', 1, 8),
(9, 'الصحة والعافية', 'Health & Wellness', 'Здоровье и благополучие', 'health-wellness', 'منتجات صحية وعناية يومية مطلوبة باستمرار.', 'Wellness and daily care products with steady demand.', 'Товары здоровья и ежедневного ухода с устойчивым спросом.', 'https://dashboard.e-global-trading.com/storage/categories/01KR5Y8GW5J281HBQP89AJ7VAC.png', 'HeartPulse', 1, 9),
(10, 'مستلزمات الحيوانات الأليفة', 'Pet Supplies', 'Товары для питомцев', 'pet-supplies', 'إكسسوارات ومستلزمات للحيوانات الأليفة.', 'Accessories and supplies for the pet market.', 'Аксессуары и товары для рынка домашних животных.', 'https://dashboard.e-global-trading.com/storage/categories/01KR5Y92S6WWCEADB320840Y33.png', 'Bone', 1, 10),
(11, 'العطور ', 'Perfumes', 'Парфюмерия', 'perfumes', NULL, NULL, NULL, 'https://dashboard.e-global-trading.com/storage/categories/01KR5Y9P1VD74P1SGGYWSGGP8K.png', NULL, 1, 11),
(12, 'مستلزمات الحديقة ', 'Garden supplies', 'Сад', 'garden-supplies', NULL, NULL, NULL, 'https://dashboard.e-global-trading.com/storage/categories/01KRTF2EWBCFK888BJC29SRW5V.jpeg', NULL, 1, 12),
(13, 'مستلزمات التعبئة والتغليف', 'Packaging supplies', 'Упаковочные материалы', 'packaging-supplies', NULL, NULL, NULL, 'https://dashboard.e-global-trading.com/storage/categories/01KRTF9PJJMWZNDMB0716S4BEV.png', NULL, 1, 13),
(14, 'هواتف واكسسوارات', 'Phones and Accessories.', 'Телефоны и аксессуары', 'phones-and-accessories', NULL, NULL, NULL, 'https://dashboard.e-global-trading.com/storage/categories/01KRTFGY6BGRAGVSP13H3RDZ0N.png', NULL, 1, 14),
(15, 'ساعات وإكسسورارت', 'Watches and Accessories.', 'Часы и аксессуары', 'watches-and-accessories', NULL, NULL, NULL, 'https://dashboard.e-global-trading.com/storage/categories/01KRTFMD18JTNA600ZRWG1MGY8.png', NULL, 1, 15),
(16, 'كتب', 'Books', 'книги', 'books', NULL, NULL, NULL, 'https://dashboard.e-global-trading.com/storage/categories/01KRTFRASG5NYVA6MHBHK356EQ.png', NULL, 1, 16),
(17, 'ألعاب', 'Games', 'игры', 'games', NULL, NULL, NULL, 'https://dashboard.e-global-trading.com/storage/categories/01KRTFTWB5RY73EVTH1FWF43P8.png', NULL, 1, 17),
(18, 'أجهزة منزلية', 'Home appliances', 'Бытовая техника', 'home-appliances', NULL, NULL, NULL, 'https://dashboard.e-global-trading.com/storage/categories/01KRTFY4CJE6AFVKH9DA2W284Q.png', NULL, 1, 18),
(19, 'شنط و أحذية', 'Bags and shoes', 'Сумки и обувь', 'bags-and-shoes', NULL, NULL, NULL, 'https://dashboard.e-global-trading.com/storage/categories/01KRTGH0WARP77XTBM2FYBDYV8.png', NULL, 1, 19),
(20, 'معدات', 'Equipment', 'оборудование', 'equipment', NULL, NULL, NULL, 'https://dashboard.e-global-trading.com/storage/categories/01KRWWBB8N9GMH24YDPNC7H7WW.png', NULL, 1, 20)
ON DUPLICATE KEY UPDATE
  `name_ar`        = VALUES(`name_ar`),
  `name_en`        = VALUES(`name_en`),
  `name_ru`        = VALUES(`name_ru`),
  `slug`           = VALUES(`slug`),
  `description_ar` = VALUES(`description_ar`),
  `description_en` = VALUES(`description_en`),
  `description_ru` = VALUES(`description_ru`),
  `image`          = VALUES(`image`),
  `icon`           = VALUES(`icon`),
  `active`         = VALUES(`active`),
  `sort_order`     = VALUES(`sort_order`);

-- ── Recount, so the restored rows carry the truth ────────────────────────────
-- Cold path: runs once here and thereafter on a schedule, never on a page
-- render (doctrine §5 — products_count is denormalized precisely so the
-- homepage never counts live).
UPDATE `categories` c
SET c.`products_count` = (
  SELECT COUNT(*) FROM `products` p
  WHERE p.`category_id` = c.`id` AND p.`availability` = 1
);

ALTER TABLE `categories` AUTO_INCREMENT = 21;
