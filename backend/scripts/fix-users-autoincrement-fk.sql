-- ============================================================================
--  RESTORE AUTO_INCREMENT ON clickshare_new.users.id
--  (blocked by cross-database foreign keys — #1833)
-- ============================================================================
--  Blocker:
--    #1833 Cannot change column 'id': used in a foreign key constraint
--          'fk_products_owner_seller' of table 'e_global_sourcing_new.products'
--
--  `SET FOREIGN_KEY_CHECKS = 0` is NOT reliable here: it is a SESSION variable,
--  so it only works if the SET and the ALTER run on the same connection in the
--  same submission — and phpMyAdmin does not guarantee that. This script does
--  not depend on it. It drops the constraints, alters, and puts them back.
--
--  RUN THE WHOLE FILE TOP TO BOTTOM IN ONE GO. Do not run STEP 3 alone: between
--  STEP 2 and STEP 4 those foreign keys do not exist, and nothing is enforcing
--  that owner_seller_id points at a real user.
--
--  Nothing here changes the column TYPE. `id` stays BIGINT signed NOT NULL —
--  identical on both sides of every FK. The only change is adding
--  AUTO_INCREMENT back.
-- ============================================================================


-- ┌──────────────────────────────────────────────────────────────────────────┐
-- │ STEP 1 — FIND EVERY FK POINTING AT clickshare_new.users                  │
-- └──────────────────────────────────────────────────────────────────────────┘
--  MySQL reports only the FIRST blocker, so fixing them one error at a time is
--  whack-a-mole. This lists all of them at once, across every database.
--
--  If this returns #1044 (no information_schema access), skip it and use the
--  two known constraints in STEP 2 — then re-run STEP 3 and let MySQL name any
--  remaining blocker in its error.

SELECT  k.CONSTRAINT_SCHEMA          AS fk_database,
        k.TABLE_NAME                 AS fk_table,
        k.CONSTRAINT_NAME            AS fk_name,
        k.COLUMN_NAME                AS fk_column,
        r.DELETE_RULE,
        r.UPDATE_RULE
FROM        information_schema.KEY_COLUMN_USAGE k
JOIN        information_schema.REFERENTIAL_CONSTRAINTS r
         ON r.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA
        AND r.CONSTRAINT_NAME   = k.CONSTRAINT_NAME
WHERE       k.REFERENCED_TABLE_SCHEMA = 'clickshare_new'
  AND       k.REFERENCED_TABLE_NAME   = 'users';

--  Fallback if the above is denied — read the CONSTRAINT lines by eye:
--      SHOW CREATE TABLE `e_global_sourcing_new`.`products`;
--      SHOW CREATE TABLE `e_global_sourcing_new`.`product_skus`;


-- ┌──────────────────────────────────────────────────────────────────────────┐
-- │ STEP 2 — DROP the blocking constraints                                   │
-- └──────────────────────────────────────────────────────────────────────────┘
--  These two are the ones the reference schema defines against users(id).
--  If STEP 1 listed MORE than these, add a DROP line for each before
--  continuing, and a matching ADD in STEP 4 using the rules STEP 1 printed.
--
--  If one of these errors with "check that column/key exists", that constraint
--  simply is not present on this server — delete that line and its STEP 4
--  partner, then carry on.

ALTER TABLE `e_global_sourcing_new`.`products`
    DROP FOREIGN KEY `fk_products_owner_seller`;

ALTER TABLE `e_global_sourcing_new`.`product_skus`
    DROP FOREIGN KEY `fk_sku_owner_seller`;


-- ┌──────────────────────────────────────────────────────────────────────────┐
-- │ STEP 3 — THE ACTUAL FIX                                                  │
-- └──────────────────────────────────────────────────────────────────────────┘
--  BIGINT, signed, NOT NULL — byte-identical to what is there now. Only
--  AUTO_INCREMENT is added. Do NOT write `unsigned`: users.id is signed and
--  the owner_seller_id columns referencing it are signed bigint too.

ALTER TABLE `clickshare_new`.`users`
    MODIFY COLUMN `id` BIGINT NOT NULL AUTO_INCREMENT;


-- ┌──────────────────────────────────────────────────────────────────────────┐
-- │ STEP 4 — PUT THE CONSTRAINTS BACK. Do not skip this.                     │
-- └──────────────────────────────────────────────────────────────────────────┘
--  Rules copied verbatim from the reference schema:
--    fk_products_owner_seller : ON DELETE SET NULL ON UPDATE CASCADE
--    fk_sku_owner_seller      : ON UPDATE CASCADE        (no delete rule)
--  If STEP 1 printed different DELETE_RULE/UPDATE_RULE values for this server,
--  use THOSE instead — the live definition wins over my reference copy.

ALTER TABLE `e_global_sourcing_new`.`products`
    ADD CONSTRAINT `fk_products_owner_seller`
    FOREIGN KEY (`owner_seller_id`)
    REFERENCES `clickshare_new`.`users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `e_global_sourcing_new`.`product_skus`
    ADD CONSTRAINT `fk_sku_owner_seller`
    FOREIGN KEY (`owner_seller_id`)
    REFERENCES `clickshare_new`.`users` (`id`)
    ON UPDATE CASCADE;


-- ┌──────────────────────────────────────────────────────────────────────────┐
-- │ STEP 5 — VERIFY. `Extra` must read auto_increment.                       │
-- └──────────────────────────────────────────────────────────────────────────┘

SHOW COLUMNS FROM `clickshare_new`.`users` LIKE 'id';

--  And confirm both constraints came back:
SHOW CREATE TABLE `e_global_sourcing_new`.`products`;
SHOW CREATE TABLE `e_global_sourcing_new`.`product_skus`;


-- ============================================================================
--  HOW THIS HAPPENED — so it does not happen again
-- ============================================================================
--  Every other table on this server still has AUTO_INCREMENT; only `users`
--  lost it. That points at a hand-run statement on this one table, because
--  MODIFY COLUMN REWRITES THE ENTIRE COLUMN DEFINITION. Running
--
--      ALTER TABLE users MODIFY COLUMN id BIGINT NOT NULL;
--
--  does not "change nothing" — it silently DROPS AUTO_INCREMENT, because the
--  new definition does not mention it. Same trap applies to NOT NULL, DEFAULT,
--  and COMMENT. Whenever you MODIFY a column, restate the FULL definition.
--
--  Reads kept working because the defect only bites on INSERT, which is why it
--  stayed invisible until the first registration on this box.
-- ============================================================================
