-- 135_store_per_country.sql — one store per merchant PER COUNTRY.
--
--   `country_id` is set when a store is created and never changes. NULL = legacy
--   store: no products yet, or an extra store a merchant already had for the same
--   country. It keeps working as before; nothing is deleted.
--   Existing stores take the country with most of their products; every OTHER
--   country they sell in gets a copy of the store at `<slug>-<cc>` (no domain).
--   Store billing stays per merchant. Run BEFORE deploying the new backend.
--   Safe to re-run: MySQL DDL auto-commits, so every step checks first.

SET @ddl = IF((SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'merchant_stores' AND column_name = 'country_id') = 0,
  'ALTER TABLE merchant_stores ADD COLUMN country_id INT UNSIGNED NULL AFTER merchant_id', 'DO 0');
PREPARE st FROM @ddl; EXECUTE st; DEALLOCATE PREPARE st;

-- Only a merchant's OLDEST store takes a country automatically.
UPDATE `merchant_stores` s
JOIN (SELECT merchant_id, MIN(id) AS id FROM `merchant_stores` GROUP BY merchant_id) f ON f.id = s.id
JOIN (
  SELECT merchant_id, country_id,
         ROW_NUMBER() OVER (PARTITION BY merchant_id ORDER BY COUNT(*) DESC, country_id) AS rn
  FROM `landing_pages` WHERE deleted_at IS NULL
  GROUP BY merchant_id, country_id
) c ON c.merchant_id = s.merchant_id AND c.rn = 1
SET s.country_id = c.country_id, s.updated_at = s.updated_at
WHERE s.country_id IS NULL;

UPDATE `merchant_stores` s
JOIN (SELECT merchant_id, country_id, MIN(id) AS keep_id FROM `merchant_stores`
      WHERE country_id IS NOT NULL GROUP BY merchant_id, country_id HAVING COUNT(*) > 1) d
  ON d.merchant_id = s.merchant_id AND d.country_id = s.country_id AND s.id <> d.keep_id
SET s.country_id = NULL, s.updated_at = s.updated_at;

SET @ddl = IF((SELECT COUNT(*) FROM information_schema.statistics
  WHERE table_schema = DATABASE() AND table_name = 'merchant_stores' AND index_name = 'uq_store_merchant_country') = 0,
  'ALTER TABLE merchant_stores ADD UNIQUE KEY uq_store_merchant_country (merchant_id, country_id)', 'DO 0');
PREPARE st FROM @ddl; EXECUTE st; DEALLOCATE PREPARE st;

SET @ddl = IF((SELECT COUNT(*) FROM information_schema.statistics
  WHERE table_schema = DATABASE() AND table_name = 'merchant_stores' AND index_name = 'uq_store_merchant') > 0,
  'ALTER TABLE merchant_stores DROP INDEX uq_store_merchant', 'DO 0');
PREPARE st FROM @ddl; EXECUTE st; DEALLOCATE PREPARE st;

INSERT INTO `merchant_stores`
  (merchant_id, country_id, slug, name, mark, tagline, about, logo_url, banner_url, brand_color,
   theme, locale, whatsapp, layout, pixels, category_prefs, active, trusted, allowed_countries,
   landing_mode, created_at, updated_at)
SELECT s.merchant_id, c.country_id, CONCAT(LEFT(s.slug, 54), '-', LOWER(co.code)),
       s.name, s.mark, s.tagline, s.about, s.logo_url, s.banner_url, s.brand_color,
       s.theme, s.locale, s.whatsapp, s.layout, s.pixels, s.category_prefs, s.active, s.trusted,
       s.allowed_countries, s.landing_mode, NOW(), NOW()
FROM `merchant_stores` s
JOIN (SELECT merchant_id, MIN(id) AS id FROM `merchant_stores` GROUP BY merchant_id) f ON f.id = s.id
JOIN (SELECT DISTINCT merchant_id, country_id FROM `landing_pages` WHERE deleted_at IS NULL) c
  ON c.merchant_id = s.merchant_id
JOIN `countries` co ON co.id = c.country_id
WHERE s.country_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM (SELECT merchant_id, country_id FROM `merchant_stores`) x
                  WHERE x.merchant_id = c.merchant_id AND x.country_id = c.country_id);
