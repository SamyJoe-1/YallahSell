-- ============================================================================
--  IMPORT LEGACY PRODUCTS  ·  clickshare  ──►  clickshare_new
-- ============================================================================
--  Copies selected products + their SKUs from the old Laravel database into
--  the new catalog schema.
--
--  PRICE RULE:  new cost = old `product_skus.clickshare_price` * @MULTIPLIER
--               (clickshare_price ONLY — never trader_price / total_price /
--               recommended_price, which also exist on the source row.)
--
--  SKU RULE:    `product_skus.sku` is copied VERBATIM into `product_skus.code`.
--               Nothing is prefixed, suffixed or reformatted.
--
--  RE-RUNNABLE: running this twice with the same input UPDATES the existing
--               rows (price + stock + titles). It never errors, never
--               duplicates, never deletes.
--
--  Both databases live on the same MySQL instance, so these are plain
--  cross-database joins. Run as a user with rights on both.
-- ============================================================================


-- ┌──────────────────────────────────────────────────────────────────────────┐
-- │ 0.  CONNECTION — must run first                                          │
-- └──────────────────────────────────────────────────────────────────────────┘
--
-- A user variable (@SKUS, @IMG_BASE_URL, ...) inherits the CLIENT's collation,
-- while a column carries its own. Compare the two and the server refuses with
-- "Illegal mix of collations" — errno 1267 on FIND_IN_SET/'=', 1270 on
-- CONCAT/REPLACE. Which one you hit depends on how your client connected, so
-- without this the script works in one tool and fails in another.
SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;

-- ⚠️ SET NAMES IS NOT ENOUGH ON ITS OWN. It governs literals and variables —
--    it does NOT touch column-to-column comparison. Where the two databases
--    have different DEFAULT collations, every cross-database join is a
--    column-vs-column compare in which both sides are IMPLICIT, so neither
--    wins and the server errors:
--
--      #1267 Illegal mix of collations
--            (utf8mb4_unicode_ci,IMPLICIT) and (utf8mb4_0900_ai_ci,IMPLICIT)
--
--    That is the normal state on MySQL 8: `utf8mb4_0900_ai_ci` is its default,
--    while a database created by older Laravel is `utf8mb4_unicode_ci`. It does
--    NOT reproduce on MariaDB, which has no 0900_ai_ci at all — so this script
--    ran clean on a MariaDB localhost and failed on a MySQL 8 production box.
--
--    Fix: every comparison that crosses the two databases carries an explicit
--    `COLLATE utf8mb4_unicode_ci` on ONE side. An explicit collation has
--    coercibility 0 and outranks both IMPLICIT sides, which settles the
--    comparison. utf8mb4_unicode_ci is the deliberate choice because it exists
--    on MySQL 5.7, MySQL 8 AND MariaDB — utf8mb4_0900_ai_ci is MySQL-8-only.
--    For ASCII SKU/slug/ISO-code values the two collations sort identically,
--    so this changes which rows match not at all.


-- ┌──────────────────────────────────────────────────────────────────────────┐
-- │ 1.  VARIABLES — edit these, nothing else                                 │
-- └──────────────────────────────────────────────────────────────────────────┘

-- Pick products EITHER by SKU list OR by legacy product-id list (or both).
-- Comma separated. Spaces are tolerated. Leave '' to disable that filter.
SET @SKUS        = 'SA-17-1D-961,SA-17-WP-962,SA-17-GH-963,SA-17-GC-964,SA-17-BC-965,SA-17-PH-966,SA-17-WP-967,SA-17-SM-968,SA-17-GC-969,SA-17-NE-970,SA-17-T2-971,SA-17-CC-972,SA-17-PD-973,SA-17-GS-974,SA-17-CC-975,SA-17-BT-976,SA-17-HT-977,SA-17-GC-978,SA-17-AC-979,SA-17-MH-980,SA-17-SC-981,SA-17-OO-982,SA-17-1D-983,SA-17-EU-984,SA-17-WT-985,SA-17-GC-986,SA-17-CZ-987,SA-17-MH-988,SA-17-PP-989,SA-17-UN-990,SA-17-WL-991,SA-17-VP-992,SA-17-TH-993,SA-17-LE-994,SA-17-KC-995,SA-17-RS-996,SA-17-WL-997,SA-17-HH-998,SA-17-LD-999,SA-17-SG-1000,SA-17-PB-1001,SA-17-WM-1002,SA-17-DF-1003,SA-17-TP-1004,SA-17-KN-1021,SA-17-TS-1022,SA-17-TH-1023,SA-17-TM-1024,SA-17-PH-1025,SA-17-LS-1026,SA-17-SG-1027,SA-17-BG-1028,SA-17-NC-1029,SA-17-BS-1030,SA-17-OM-1031,SA-17-MR-1032,SA-17-NP-1033,SA-17-OI-1034,SA-17-FK-1035,SA-17-CH-1037,SA-17-EP-1038,SA-17-IS-1040,SA-17-MR-1043,SA-17-LG-1044';
SET @PRODUCT_IDS = '';

-- clickshare_price multiplier.
SET @MULTIPLIER  = 3.75;

-- Status every imported product lands in.
-- One of: moderator_approval | rejected_moderator | callcenter_approval
--         rejected_callcenter | admin_approval | rejected_admin | accepted_admin
SET @STATUS      = 'accepted_admin';

-- 1 = also write the computed cost into `products.price`.
-- Your existing 1089 rows do this (price == skus.trader_price), and a product
-- with a NULL price does not render in the storefront. Set 0 to write the cost
-- to the SKU only.
SET @SET_PRODUCT_PRICE = 1;

-- Which country the goods ship FROM. `product_country_offers` requires it
-- (NOT NULL) and the source has no equivalent. NULL = ship from the selling
-- country itself, which is what every existing row does.
SET @SHIPS_FROM_COUNTRY_ID = NULL;

-- Domain used to turn a stored PATH into a URL. Rows that already hold a URL
-- are passed through untouched. Trailing slash optional.
-- Used below as (@IMG_BASE_URL COLLATE utf8mb4_unicode_ci): a user variable
-- carries the CONNECTION's collation (utf8mb4_general_ci) while the source
-- column is utf8mb4_unicode_ci, and concatenating the two raises
-- "Illegal mix of collations" (errno 1270). The explicit COLLATE pins it.
SET @IMG_BASE_URL = 'https://clickshare.store';

-- The gallery is built with GROUP_CONCAT (MariaDB 10.4 has no JSON_ARRAYAGG).
-- The default 1024-byte cap would silently TRUNCATE a product with several
-- long image paths into invalid JSON, so raise it before building anything.
SET SESSION group_concat_max_len = 1000000;

-- Normalise the lists so 'a, b' and 'a,b' behave identically.
SET @SKUS        = REPLACE(@SKUS, ' ', '');
SET @PRODUCT_IDS = REPLACE(@PRODUCT_IDS, ' ', '');


-- ┌──────────────────────────────────────────────────────────────────────────┐
-- │ 1b. CATEGORY MAP — READ THIS, IT CONTAINS JUDGEMENT CALLS                │
-- └──────────────────────────────────────────────────────────────────────────┘
--
-- The two category tables do NOT share names, so an automatic name join is
-- useless on its own: of 44 source categories exactly 4 match a target
-- name_en, which would leave ~418 of 422 products with no category. Examples:
--
--      SOURCE                        TARGET
--      Electronics & Technology  ->  Electronics
--      Fashion & Apparel         ->  Fashion
--      Sports & Fitness          ->  Sports & Outdoors
--      Health                    ->  Health & Wellness
--      Automotive & Industrial   ->  Automotive
--      Pet                       ->  Pet Supplies
--
-- A further 22 source categories have Arabic names destroyed at write time and
-- stored as literal '?' (same corruption as the image filenames). Those cannot
-- be matched by any means — the name is simply gone.
--
-- So the mapping is EXPLICIT and listed below for you to check. Every line is
-- (source_category_id -> target_category_id). Edit any row you disagree with;
-- delete a row to leave those products uncategorised.
--
-- ⚠️ TWO ROWS ARE GENUINELY AMBIGUOUS — decide them yourself:
--      src 25 'Toys & Kids'        -> 5 'Baby & Kids'   (or 17 'Games'?)
--      src 28 'Toys.kids.and baby' -> 5 'Baby & Kids'   (or 17 'Games'?)
--    Arabic 'ألعاب' on target 17 covers both toys and games, so either is
--    defensible. I chose Baby & Kids because both source names lead with kids.

DROP TEMPORARY TABLE IF EXISTS _catmap;
CREATE TEMPORARY TABLE _catmap (
    src_category_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
    dst_category_id INT    UNSIGNED NOT NULL
);

-- (A) Explicit mapping. Covers every category actually used by real products.
--     The trailing comment is the source name -> target name, for review.
INSERT INTO _catmap (src_category_id, dst_category_id) VALUES
    (19,  3),   -- Home & Kitchen            -> Home & Kitchen
    (22,  4),   -- Beauty & Personal Care    -> Beauty & Personal Care
    (20,  1),   -- Electronics & Technology  -> Electronics
    (24,  6),   -- Sports & Fitness          -> Sports & Outdoors
    (27,  9),   -- Health                    -> Health & Wellness
    (25,  5),   -- Toys & Kids               -> Baby & Kids        (ambiguous)
    (21,  8),   -- Automotive & Industrial   -> Automotive
    (23,  2),   -- Fashion & Apparel         -> Fashion
    (28,  5),   -- Toys.kids.and baby        -> Baby & Kids        (ambiguous)
    (26, 10),   -- Pet                       -> Pet Supplies
    (33, 19),   -- Travel bags               -> Bags and shoes
    (57,  2),   -- Clothes                   -> Fashion
    (29,  7),   -- Office supplies           -> Office Supplies
    (36, 11),   -- Perfumes                  -> Perfumes
    (32,  4),   -- Makeup                    -> Beauty & Personal Care
    (35,  3),   -- Houseware                 -> Home & Kitchen
    (37, 14),   -- phone accessories         -> Phones and Accessories.
    (58,  2)    -- Uniform                   -> Fashion
;

-- (B) Safety net: auto-add any source category NOT listed above whose name
--     matches a target name_en exactly. INSERT IGNORE means the explicit
--     rows above always win — this only fills gaps, never overrides you.
INSERT IGNORE INTO _catmap (src_category_id, dst_category_id)
SELECT sc.id, tc.id
FROM        clickshare.categories  sc
JOIN        `clickshare_new`.categories tc
         ON LOWER(TRIM(tc.name_en)) = LOWER(TRIM(sc.name)) COLLATE utf8mb4_unicode_ci
WHERE       tc.deleted_at IS NULL;


-- ┌──────────────────────────────────────────────────────────────────────────┐
-- │ 2.  STAGING — resolve everything once, then read it three times          │
-- └──────────────────────────────────────────────────────────────────────────┘
--
-- The country join is BY ISO CODE, never by id: the source uses a full ISO
-- country table (Saudi Arabia = 150) while the target only carries the 9 live
-- countries (Saudi Arabia = 1). Joining on id would silently write products
-- into the wrong country.

DROP TEMPORARY TABLE IF EXISTS _imp;

CREATE TEMPORARY TABLE _imp AS
SELECT
    p.id                                     AS src_product_id,
    s.sku                                    AS sku,
    tc.id                                    AS dst_country_id,
    -- Resolved via _catmap (section 1b). LEFT JOINed, so an unmapped or
    -- NULL source category yields NULL here and the product still imports —
    -- a missing category must never block the product itself.
    cm.dst_category_id                       AS dst_category_id,
    ROUND(s.clickshare_price * @MULTIPLIER, 2) AS cost,   -- swapped from trader_price
    GREATEST(s.quantity, 0)                  AS stock,
    TRIM(p.title_en)                         AS title_en,
    TRIM(p.title_ar)                         AS title_ar,
    NULLIF(TRIM(p.description), '')          AS description_en,
    NULLIF(TRIM(p.description_ar), '')       AS description_ar,
    LEFT(NULLIF(TRIM(p.keywords), ''), 500)  AS keywords,
    -- URL slug from the English title. Falls back to the legacy id when the
    -- title has no latin characters at all (pure-Arabic titles slugify to '').
    COALESCE(
        NULLIF(
            TRIM(BOTH '-' FROM
                LOWER(REGEXP_REPLACE(TRIM(p.title_en), '[^a-zA-Z0-9]+', '-'))
            ), ''),
        CONCAT('product-', p.id)
    )                                        AS base_slug,

    -- ── THUMBNAIL ────────────────────────────────────────────────────────
    -- `products.thumbnail` is an FK into the legacy `images` table; the target
    -- stores a URL string. The source `fullpath` comes in four shapes:
    --     2621  /storage/...                 absolute path  -> prefix domain
    --      201  https://v4.clickshare...     already a URL  -> keep verbatim
    --       11  http://...                   already a URL  -> keep verbatim
    --       37  storage/...                  relative path  -> prefix domain
    -- Spaces are percent-encoded either way: a raw space is never a valid URL.
    -- `?` is deliberately NOT encoded — it is a legitimate query delimiter on
    -- the URL rows, and encoding it would corrupt them. See NOTES.
    (SELECT CASE
        WHEN im.fullpath IS NULL OR TRIM(im.fullpath) = '' THEN NULL
        WHEN TRIM(im.fullpath) LIKE 'http://%'
          OR TRIM(im.fullpath) LIKE 'https://%'
            THEN REPLACE(TRIM(im.fullpath), ' ', '%20')
        WHEN TRIM(im.fullpath) LIKE '//%'
            THEN REPLACE(CONCAT('https:', TRIM(im.fullpath)), ' ', '%20')
        ELSE REPLACE(
               CONCAT(TRIM(TRAILING '/' FROM (@IMG_BASE_URL COLLATE utf8mb4_unicode_ci)), '/',
                      TRIM(LEADING '/' FROM TRIM(im.fullpath))),
               ' ', '%20')
     END
     FROM clickshare.images im
     WHERE im.id = p.thumbnail)             AS thumbnail_url,

    -- ── GALLERY ──────────────────────────────────────────────────────────
    -- Same normalisation, aggregated into the JSON array the target expects.
    -- `product_images` is the gallery (1311 rows); `product_media` holds 3
    -- rows and is not the image relation.
    -- Empty gallery yields '[]', matching every existing row — never NULL.
    -- Flat, single-level correlation on purpose: MariaDB 10.4 has no LATERAL,
    -- so a derived table nested in here cannot see `p.id` (errno 1054). The
    -- NULL/empty rows are therefore filtered in WHERE, not around a subselect.
    COALESCE((
        SELECT CONCAT('[', GROUP_CONCAT(
                   CONCAT('"',
                     REPLACE(REPLACE(
                       CASE
                         WHEN TRIM(im2.fullpath) LIKE 'http://%'
                           OR TRIM(im2.fullpath) LIKE 'https://%'
                             THEN REPLACE(TRIM(im2.fullpath), ' ', '%20')
                         WHEN TRIM(im2.fullpath) LIKE '//%'
                             THEN REPLACE(CONCAT('https:', TRIM(im2.fullpath)), ' ', '%20')
                         ELSE REPLACE(
                                CONCAT(TRIM(TRAILING '/' FROM (@IMG_BASE_URL COLLATE utf8mb4_unicode_ci)), '/',
                                       TRIM(LEADING '/' FROM TRIM(im2.fullpath))),
                                ' ', '%20')
                       END,
                     '\\', '\\\\'), '"', '\\"'),
                   '"')
                   ORDER BY pi.id SEPARATOR ','), ']')
        FROM clickshare.product_images pi
        JOIN clickshare.images         im2 ON im2.id = pi.image_id
        WHERE pi.product_id = p.id
          AND im2.fullpath IS NOT NULL
          AND TRIM(im2.fullpath) <> ''
    ), '[]')                                 AS images_json
FROM        clickshare.product_skus  s
JOIN        clickshare.products      p  ON p.id  = s.product_id
                                           AND p.deleted_at IS NULL
JOIN        clickshare.countries     sc ON sc.id = s.country_id
JOIN        `clickshare_new`.countries    tc ON tc.code = sc.code COLLATE utf8mb4_unicode_ci
LEFT JOIN   _catmap                      cm ON cm.src_category_id = p.category_id
WHERE (@SKUS        <> '' AND FIND_IN_SET(s.sku,        @SKUS))
   OR (@PRODUCT_IDS <> '' AND FIND_IN_SET(s.product_id, @PRODUCT_IDS));

-- base_slug values that occur on MORE THAN ONE row of this batch. 4b consults
-- this to force those rows onto a suffixed slug. It lives in its own table
-- because MySQL/MariaDB forbid referencing a TEMPORARY table twice in one
-- statement (ERROR 1137 "Can't reopen table"), so 4b cannot self-join _imp.
DROP TEMPORARY TABLE IF EXISTS _slugdupe;
CREATE TEMPORARY TABLE _slugdupe AS
SELECT base_slug FROM _imp GROUP BY base_slug HAVING COUNT(*) > 1;


-- ┌──────────────────────────────────────────────────────────────────────────┐
-- │ 3.  PREFLIGHT — run this alone first and read it before continuing       │
-- └──────────────────────────────────────────────────────────────────────────┘

-- 3a. Exactly what is about to be written.
SELECT  src_product_id, sku, dst_country_id, cost, stock, title_en, base_slug,
        thumbnail_url,
        images_json,
        -- sanity: every URL must start with a scheme and contain no raw space
        (thumbnail_url IS NULL
          OR (thumbnail_url REGEXP '^https?://' AND thumbnail_url NOT LIKE '% %'))
                                            AS thumb_url_valid,
        (images_json NOT LIKE '% %')        AS gallery_urls_valid
FROM    _imp
ORDER BY src_product_id;

-- 3b. Anything you asked for that this script CANNOT import, and why.
--     An empty result here means every requested SKU resolved.
SELECT  s.sku,
        s.product_id                       AS src_product_id,
        sc.code                            AS src_country,
        CASE
          WHEN p.id IS NULL              THEN 'product row missing'
          WHEN p.deleted_at IS NOT NULL  THEN 'product soft-deleted in source'
          WHEN tc.id IS NULL             THEN 'country not present in clickshare_new'
          ELSE 'unknown'
        END                                AS reason
FROM        clickshare.product_skus  s
LEFT JOIN   clickshare.products      p  ON p.id  = s.product_id
LEFT JOIN   clickshare.countries     sc ON sc.id = s.country_id
LEFT JOIN   `clickshare_new`.countries    tc ON tc.code = sc.code COLLATE utf8mb4_unicode_ci
WHERE ((@SKUS        <> '' AND FIND_IN_SET(s.sku,        @SKUS))
    OR (@PRODUCT_IDS <> '' AND FIND_IN_SET(s.product_id, @PRODUCT_IDS)))
  AND (p.id IS NULL OR p.deleted_at IS NOT NULL OR tc.id IS NULL);

-- 3c. Requested SKUs that do not exist in the source at all (typos).
--
--     PORTABLE ON PURPOSE. This used to read from `seq_1_to_100`, which is a
--     virtual table supplied by MariaDB's SEQUENCE storage engine — it does
--     NOT exist on MySQL, and fails there with
--         #1146 Table '<db>.seq_1_to_100' doesn't exist
--     The digit cross-join below generates 1..100 using nothing but SELECT,
--     so it runs identically on MySQL 5.7, MySQL 8 and any MariaDB.
--     Raise it to 1..1000 by adding a third `CROSS JOIN ... d3` and
--     `+ d3.d * 100` if you ever paste more than 100 SKUs at once.
SELECT  x.sku AS requested_sku_not_found_in_source
FROM   (SELECT SUBSTRING_INDEX(SUBSTRING_INDEX(@SKUS, ',', n.seq), ',', -1) AS sku
        FROM   (SELECT d1.d + d2.d * 10 + 1 AS seq
                FROM (SELECT 0 AS d UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3
                      UNION ALL SELECT 4 UNION ALL SELECT 5 UNION ALL SELECT 6
                      UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9) d1
                CROSS JOIN
                     (SELECT 0 AS d UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3
                      UNION ALL SELECT 4 UNION ALL SELECT 5 UNION ALL SELECT 6
                      UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9) d2) n
        WHERE  @SKUS <> ''
          AND  n.seq <= 1 + LENGTH(@SKUS) - LENGTH(REPLACE(@SKUS, ',', ''))) x
LEFT JOIN clickshare.product_skus s ON s.sku = x.sku COLLATE utf8mb4_unicode_ci
WHERE  s.id IS NULL;


-- 3d. CATEGORY REVIEW — the name on each side, side by side, for the products
--     actually being imported. Read this before writing: a wrong row here
--     files real products under the wrong category on the storefront.
--     `resolution` = MAPPED, or why it could not be resolved.
SELECT      i.dst_category_id,
            sc.name                 AS source_category,
            tc.name_en              AS target_category,
            COUNT(*)                AS products,
            CASE
              WHEN i.dst_category_id IS NOT NULL      THEN 'MAPPED'
              WHEN p.category_id IS NULL              THEN 'source has no category'
              WHEN sc.name LIKE '%?%'                 THEN 'source name corrupted (????) — unmappable'
              ELSE 'NOT IN _catmap — add it to section 1b'
            END                     AS resolution
FROM        _imp                          i
JOIN        clickshare.products       p  ON p.id = i.src_product_id
LEFT JOIN   clickshare.categories     sc ON sc.id = p.category_id
LEFT JOIN   `clickshare_new`.categories    tc ON tc.id = i.dst_category_id
GROUP BY    i.dst_category_id, sc.name, tc.name_en, p.category_id
ORDER BY    products DESC;


-- ┌──────────────────────────────────────────────────────────────────────────┐
-- │ 4.  WRITE                                                                │
-- └──────────────────────────────────────────────────────────────────────────┘

START TRANSACTION;

-- 4a. UPDATE products that were already imported.
--     Identity is `products.code` = the legacy SKU. That is stable (the source
--     has zero duplicate SKU strings and exactly one SKU per product) and it
--     survives a title change, which a slug-based match would not.
UPDATE      `clickshare_new`.products  t
JOIN        _imp                      i ON i.sku COLLATE utf8mb4_unicode_ci = t.code
SET t.title_en        = i.title_en,
    t.title_ar        = i.title_ar,
    t.title_ru        = i.title_en,   -- no Russian in the source
    t.description_en  = i.description_en,
    t.description_ar  = i.description_ar,
    t.keywords        = i.keywords,
    -- Keep whatever the target already has if the source has no image, rather
    -- than blanking a good thumbnail with a NULL.
    -- COALESCE, not a blind assignment: if this run cannot resolve a category
    -- (unmapped, or NULL in the source) keep the one the row already has
    -- rather than wiping a category someone set by hand in the dashboard.
    t.category_id     = COALESCE(i.dst_category_id, t.category_id),
    t.thumbnail       = COALESCE(i.thumbnail_url, t.thumbnail),
    t.images          = IF(i.images_json = '[]', t.images, i.images_json),
    t.price           = IF(@SET_PRODUCT_PRICE = 1, i.cost, t.price),
    t.updated_at      = CURRENT_TIMESTAMP;

-- 4b. INSERT products that are new.
INSERT INTO `clickshare_new`.products
    (title_ar, title_en, title_ru, slug, description_ar, description_en,
     keywords, thumbnail, images, code, price, status, availability,
     category_id, created_at, updated_at)
SELECT
    i.title_ar,
    i.title_en,
    i.title_en,                                    -- title_ru is NOT NULL
    -- Keep the clean slug, but fall back to a per-row unique one when it is not
    -- safe as-is. TWO cases, both raise #1062 on uq_products_slug:
    --   (a) another product ALREADY owns this slug in the target;
    --   (b) two rows IN THIS BATCH slugify to the same base_slug — both are new,
    --       both pass (a), and the INSERT collides with itself. This is the one
    --       the id-only guard missed.
    -- Suffix is the SKU (unique per _imp row), slugified — deterministic across
    -- re-runs and can never collide with a bare base_slug.
    IF(i.base_slug IN (SELECT base_slug FROM _slugdupe)
       OR EXISTS (SELECT 1 FROM `clickshare_new`.products c
                   WHERE c.slug = i.base_slug COLLATE utf8mb4_unicode_ci
                     AND c.code <> i.sku      COLLATE utf8mb4_unicode_ci),
       CONCAT(i.base_slug, '-',
              LOWER(REGEXP_REPLACE(i.sku, '[^a-zA-Z0-9]+', '-'))),
       i.base_slug),
    i.description_ar,
    i.description_en,
    i.keywords,
    i.thumbnail_url,
    i.images_json,
    i.sku,                                         -- product code == legacy SKU
    IF(@SET_PRODUCT_PRICE = 1, i.cost, NULL),
    @STATUS,
    1,
    i.dst_category_id,                             -- resolved in section 1b
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM _imp i
WHERE NOT EXISTS (
    SELECT 1 FROM `clickshare_new`.products t
     WHERE t.code = i.sku COLLATE utf8mb4_unicode_ci
);

-- 4c. UPSERT the per-country OFFER.
--     MANDATORY and it must come before the SKUs: product_skus carries
--       FK fk_sku_offer (product_id, country_id) -> product_country_offers
--     so inserting a SKU without its offer row fails with errno 1452.
--     This row is also where the catalog reads a product's country pricing
--     from, so it carries the same computed cost.
INSERT INTO `clickshare_new`.product_country_offers
    (product_id, country_id, ships_from_country_id,
     default_trader_price, min_trader_price, max_trader_price,
     sku_count, available_units, active, created_at, updated_at)
SELECT
    t.id,
    i.dst_country_id,
    COALESCE(@SHIPS_FROM_COUNTRY_ID, i.dst_country_id),
    i.cost, i.cost, i.cost,
    1,                                             -- one SKU per product/country
    i.stock,
    1,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM        _imp                      i
JOIN        `clickshare_new`.products  t ON t.code = i.sku COLLATE utf8mb4_unicode_ci
ON DUPLICATE KEY UPDATE
    default_trader_price = VALUES(default_trader_price),
    min_trader_price     = VALUES(min_trader_price),
    max_trader_price     = VALUES(max_trader_price),
    available_units      = VALUES(available_units),
    active               = 1,
    deleted_at           = NULL,
    deleted_by           = NULL,
    deleted_batch        = NULL,
    updated_at           = CURRENT_TIMESTAMP;

-- 4d. UPSERT the SKUs.
--     uq_sku_code_scope = (code, sale_type, merchant_key). We always write
--     sale_type='dropshipping' and merchant_key=0, so re-importing the same
--     SKU lands on that key and UPDATEs instead of erroring.
--     variety_key='' / owner_key=0 are safe: the source carries exactly one
--     SKU per product, so uq_sku_combo cannot collide.
INSERT INTO `clickshare_new`.product_skus
    (product_id, country_id, code, variety_key, sale_type,
     merchant_key, owner_key, trader_price, stock, on_request, active,
     created_at, updated_at)
SELECT
    t.id,
    i.dst_country_id,
    i.sku,                                         -- VERBATIM
    '',
    'dropshipping',
    0,
    0,
    i.cost,
    i.stock,
    -- We ARE writing a real stock figure from the source, so this SKU is not
    -- "On Request". Left at its default (1) every imported SKU would render
    -- "On Request" on the storefront instead of its count. See ProductSku.onRequest.
    0,
    1,
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM        _imp                      i
JOIN        `clickshare_new`.products  t ON t.code = i.sku COLLATE utf8mb4_unicode_ci
ON DUPLICATE KEY UPDATE
    trader_price = VALUES(trader_price),
    stock        = VALUES(stock),
    on_request   = 0,
    country_id   = VALUES(country_id),
    active       = 1,
    deleted_at   = NULL,                           -- revive a soft-deleted SKU
    deleted_by   = NULL,
    deleted_batch= NULL,
    updated_at   = CURRENT_TIMESTAMP;

COMMIT;


-- ┌──────────────────────────────────────────────────────────────────────────┐
-- │ 5.  VERIFY — the source value and the written value, side by side        │
-- └──────────────────────────────────────────────────────────────────────────┘

SELECT  t.id                AS new_product_id,
        t.code              AS product_code,
        k.code              AS sku,
        t.slug,
        t.title_en,
        src.clickshare_price AS src_clickshare_price,
        @MULTIPLIER         AS multiplier,
        k.trader_price      AS new_cost,
        t.price             AS product_price,
        k.stock,
        k.country_id,
        t.thumbnail,
        t.images
FROM        _imp                          i
JOIN        `clickshare_new`.products      t   ON t.code = i.sku COLLATE utf8mb4_unicode_ci
JOIN        `clickshare_new`.product_skus  k   ON k.product_id = t.id
                                             AND k.code = i.sku COLLATE utf8mb4_unicode_ci
JOIN        clickshare.product_skus   src ON src.sku = i.sku COLLATE utf8mb4_unicode_ci
ORDER BY t.id;

DROP TEMPORARY TABLE IF EXISTS _imp;
DROP TEMPORARY TABLE IF EXISTS _slugdupe;


-- ============================================================================
--  NOTES — things this script deliberately does NOT guess
-- ============================================================================
--  category_id : RESOLVED via the explicit _catmap in section 1b, because the
--                two tables genuinely do not share names — only 4 of 44 match
--                by name_en, and 22 source names are corrupted to '????'.
--                Review section 3d before writing; edit section 1b to change
--                any decision. Unmapped products import with a NULL category
--                rather than being skipped.
--
--  images      : a URL is kept verbatim; a path is prefixed with
--                @IMG_BASE_URL. Spaces become %20 in both cases.
--
--                DATA-QUALITY WARNING, not fixable here: 111 rows in the
--                legacy `images` table have filenames whose Arabic characters
--                were destroyed at write time and stored literally as '?'
--                (verified by HEX() — the bytes really are 0x3F, it is not a
--                charset artefact of reading them). Example:
--                  .../products/18-Mini Juicer ???????? ??????????/x.png
--                Those URLs will 404 no matter how they are encoded, because
--                the DB no longer knows the real filename. They must be
--                re-uploaded or renamed on the old server. Find them with:
--                  SELECT id, fullpath FROM clickshare.images
--                  WHERE fullpath LIKE '%?%';
--
--                '?' is therefore left UNENCODED: on the 212 genuine-URL rows
--                it may be a real query string, and encoding it would break
--                those to "fix" rows that are unfixable anyway.
--
--  status      : the source enum is '0'..'8' with no documented meaning in the
--                new schema's vocabulary, so every imported row takes @STATUS
--                rather than a guessed per-row translation.
--
--  Redis       : after importing, bump the catalog cache or the storefront
--                keeps serving the pre-import page:
--                    npm run cache:flush -- catalog
-- ============================================================================
