-- ============================================================================
--  RESTORE AUTO_INCREMENT ON clickshare_new.users.id
--  + permanently DECOUPLE e_global_sourcing_new from it
-- ============================================================================
--  RUN THIS ON PRODUCTION (76.13.153.5:8081) — NOT on localhost.
--  Local database names are different and none of this applies there.
--
--  What this does:
--    1. Drops the two foreign keys in `e_global_sourcing_new` that point at
--       `clickshare_new`.`users`.`id`. Those are the ONLY reason the fix was
--       blocked with #1833.
--    2. Restores AUTO_INCREMENT on users.id, which is what registration needs.
--
--  What it deliberately does NOT do: re-create the foreign keys. You said that
--  database is not used, and a cross-database FK from an unused schema is
--  exactly what just blocked a routine column fix. Cutting the link is the
--  point.
--
--  It also does NOT drop the database. Decoupling is reversible; dropping is
--  not. See the notes at the bottom before you delete anything.
--
--  These ALTERs only touch CONSTRAINTS and one column attribute. No row of
--  data is read, written or deleted by this script.
-- ============================================================================


-- ┌──────────────────────────────────────────────────────────────────────────┐
-- │ STEP 1 — cut the two links                                               │
-- └──────────────────────────────────────────────────────────────────────────┘
--  If either errors with "check that column/key exists", that constraint is
--  already gone — skip that line and continue. Any OTHER table that still
--  references users(id) will announce itself in STEP 2's error; drop that one
--  the same way and re-run.

ALTER TABLE `e_global_sourcing_new`.`products`
    DROP FOREIGN KEY `fk_products_owner_seller`;

ALTER TABLE `e_global_sourcing_new`.`product_skus`
    DROP FOREIGN KEY `fk_sku_owner_seller`;


-- ┌──────────────────────────────────────────────────────────────────────────┐
-- │ STEP 2 — the fix                                                         │
-- └──────────────────────────────────────────────────────────────────────────┘
--  BIGINT, signed, NOT NULL — byte-identical to the current definition. The
--  ONLY change is adding AUTO_INCREMENT back. Do not write `unsigned`.

ALTER TABLE `clickshare_new`.`users`
    MODIFY COLUMN `id` BIGINT NOT NULL AUTO_INCREMENT;


-- ┌──────────────────────────────────────────────────────────────────────────┐
-- │ STEP 3 — verify. `Extra` MUST read auto_increment.                       │
-- └──────────────────────────────────────────────────────────────────────────┘

SHOW COLUMNS FROM `clickshare_new`.`users` LIKE 'id';

--  Then register a user on the site. That is the real test.


-- ============================================================================
--  BEFORE YOU DROP `e_global_sourcing_new` — READ THIS
-- ============================================================================
--  Decoupling (above) is reversible. Dropping the database is not, and there
--  is one specific reason it may still be live TODAY:
--
--  The backend running in Docker on that server is an OLDER BUILD. The change
--  that removed CATALOG_DATABASE_URL from the code was made locally and has
--  NOT been deployed. If that container's environment still carries
--  CATALOG_DATABASE_URL pointing at e_global_sourcing_new, the catalog is
--  being served FROM IT right now, and dropping it takes the storefront down.
--
--  CHECK WHAT THE RUNNING CONTAINER ACTUALLY USES:
--
--      docker compose exec backend printenv | grep -i -E 'database|catalog'
--
--  - If CATALOG_DATABASE_URL is absent, or points at clickshare_new:
--        the database is genuinely unused. Safe to drop after a dump.
--  - If it points at e_global_sourcing_new:
--        it is LIVE. Deploy the updated backend first, confirm the catalog
--        still renders, and only then drop it.
--
--  ALWAYS DUMP FIRST. On the server:
--
--      mysqldump -u root -p --single-transaction --routines \
--        e_global_sourcing_new > ~/e_global_sourcing_new_$(date +%F).sql
--
--  Verify the file is non-empty and ends with "Dump completed", THEN:
--
--      DROP DATABASE `e_global_sourcing_new`;
--
--  I am not putting that DROP in this script on purpose. It should be a
--  deliberate command you type after the dump succeeds, not a line that runs
--  because you pasted a file.
-- ============================================================================
