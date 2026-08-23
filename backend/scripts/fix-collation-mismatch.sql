-- ============================================================================
--  FIX THE COLLATION MISMATCH  —  4 statements, run once
-- ============================================================================
--  Error this removes:
--    #1267 Illegal mix of collations
--          (utf8mb4_unicode_ci,IMPLICIT) and (utf8mb4_0900_ai_ci,IMPLICIT)
--
--  EVERY table name below is FULLY QUALIFIED on purpose. There is no `USE`
--  statement, so it does not matter which database phpMyAdmin has selected —
--  these always hit `clickshare_new` and can never touch the legacy database
--  by accident.
--
--  Nothing here reads `information_schema` (your user is denied on it —
--  #1044). The checks use SHOW FULL COLUMNS, which needs no special grant.
--
--  >>> IF YOUR NEW DATABASE IS NOT NAMED `clickshare_new`, find-and-replace
--  >>> clickshare_new  everywhere below BEFORE running. There are 8 places.
-- ============================================================================


-- ┌──────────────────────────────────────────────────────────────────────────┐
-- │ BEFORE — look at what you have. Run these 4 lines, read the Collation.   │
-- └──────────────────────────────────────────────────────────────────────────┘
SHOW FULL COLUMNS FROM `clickshare_new`.`products`     LIKE 'code';
SHOW FULL COLUMNS FROM `clickshare_new`.`products`     LIKE 'slug';
SHOW FULL COLUMNS FROM `clickshare_new`.`product_skus` LIKE 'code';
SHOW FULL COLUMNS FROM `clickshare_new`.`countries`    LIKE 'code';


-- ┌──────────────────────────────────────────────────────────────────────────┐
-- │ FIX — only run these if the Collation above says utf8mb4_0900_ai_ci      │
-- └──────────────────────────────────────────────────────────────────────────┘
--
-- The type and the NULL/NOT NULL on each line are copied from the live schema.
-- MODIFY COLUMN rewrites the WHOLE definition, so those must be repeated
-- exactly — dropping a NOT NULL here would be a silent data-integrity bug.
--
-- Indexes rebuild automatically. uq_products_slug and uq_sku_code_scope
-- survive; no duplicate can appear because both collations are
-- case-insensitive and these values are ASCII.

ALTER TABLE `clickshare_new`.`products`
    MODIFY COLUMN `code` VARCHAR(255)
    CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL;

ALTER TABLE `clickshare_new`.`products`
    MODIFY COLUMN `slug` VARCHAR(255)
    CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL;

ALTER TABLE `clickshare_new`.`product_skus`
    MODIFY COLUMN `code` VARCHAR(64)
    CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL;

ALTER TABLE `clickshare_new`.`countries`
    MODIFY COLUMN `code` CHAR(2)
    CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL;


-- ┌──────────────────────────────────────────────────────────────────────────┐
-- │ AFTER — all four must now read utf8mb4_unicode_ci                        │
-- └──────────────────────────────────────────────────────────────────────────┘
SHOW FULL COLUMNS FROM `clickshare_new`.`products`     LIKE 'code';
SHOW FULL COLUMNS FROM `clickshare_new`.`products`     LIKE 'slug';
SHOW FULL COLUMNS FROM `clickshare_new`.`product_skus` LIKE 'code';
SHOW FULL COLUMNS FROM `clickshare_new`.`countries`    LIKE 'code';


-- ============================================================================
--  Why this direction (new DB -> utf8mb4_unicode_ci, not legacy -> 0900):
--    utf8mb4_unicode_ci exists on MySQL 5.7, MySQL 8 AND MariaDB.
--    utf8mb4_0900_ai_ci is MySQL-8-only — your localhost is MariaDB and can
--    never hold it. Converting the other way would permanently split dev from
--    production, which is the exact failure this is meant to end.
--
--  PRISMA: a later `prisma migrate` may recreate these columns with the server
--  default and bring the mismatch back. If that happens, pin the collation in
--  the Prisma schema instead of re-running this by hand.
-- ============================================================================
