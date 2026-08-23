-- ============================================================================
--  WHY 0 PRODUCTS IMPORTED  —  the country join found nothing
-- ============================================================================
--  Preflight 3b reported all 44 SKUs as "country not present in clickshare_new".
--  Every source SKU is Saudi Arabia (code 'SA'), and staging requires:
--
--      JOIN `clickshare_new`.countries tc ON tc.code = sc.code
--
--  No match -> _imp is empty -> nothing to insert. Run the 4 queries below and
--  read the answers; each one rules a cause in or out.
--
--  No `USE`, no `information_schema`. Fully qualified throughout.
-- ============================================================================


-- ── Q1. Does the target countries table have ANY rows? ──────────────────────
--  0        -> the table was never seeded. This is the likely answer.
--  9-ish    -> seeded; go to Q2.
SELECT COUNT(*) AS target_country_rows FROM `clickshare_new`.`countries`;


-- ── Q2. What is actually in it? ─────────────────────────────────────────────
--  Look for a row whose code is exactly 'SA'.
SELECT `id`, `code`, HEX(`code`) AS code_hex, LENGTH(`code`) AS len
FROM   `clickshare_new`.`countries`
ORDER  BY `id`;
--  code_hex for a clean 'SA' is 5341. Anything longer (e.g. 534120, 5341C2A0)
--  means padding or a non-breaking space is glued to the value.


-- ── Q3. What is the SOURCE side sending? ────────────────────────────────────
--  Confirms the legacy value really is 'SA' and is not padded either.
SELECT DISTINCT
       sc.`id`                AS src_country_id,
       sc.`code`              AS src_code,
       HEX(sc.`code`)         AS src_code_hex,
       LENGTH(sc.`code`)      AS len,
       COUNT(*)               AS skus
FROM       `clickshare`.`product_skus` s
JOIN       `clickshare`.`countries`    sc ON sc.`id` = s.`country_id`
GROUP BY   sc.`id`, sc.`code`
ORDER BY   skus DESC;


-- ── Q4. Does the join match if whitespace is stripped from both sides? ──────
--  rows > 0 here while Q1 was non-zero  -> the values differ only by padding,
--                                          and TRIM fixes it.
--  rows = 0 and Q1 = 0                  -> the table is simply empty (seed it).
SELECT tc.`id` AS target_country_id, tc.`code` AS target_code,
       sc.`id` AS src_country_id,    sc.`code` AS src_code
FROM       `clickshare`.`countries`      sc
JOIN       `clickshare_new`.`countries`  tc
        ON TRIM(tc.`code`) = TRIM(sc.`code`)
WHERE      sc.`code` = 'SA';


-- ============================================================================
--  IF Q1 RETURNS 0 — the target countries table is empty. Seed just Saudi
--  Arabia so the import can proceed. Check your column names first with
--      SHOW FULL COLUMNS FROM `clickshare_new`.`countries`;
--  because this table carries name_en/name_ar/currency columns that are
--  NOT NULL in some builds, and the INSERT below only fills the basics.
--
--      INSERT INTO `clickshare_new`.`countries` (`code`, `name_en`, `name_ar`)
--      VALUES ('SA', 'Saudi Arabia', 'السعودية');
--
--  DO NOT invent an `id`. Let AUTO_INCREMENT assign it — the import resolves
--  the id by code, so the number does not matter.
--
--  This is a schema/seed gap, not an import bug: the catalog tables on this
--  server may be behind the same way the local database was stuck at catalog
--  migration 010. Worth checking what else never got seeded before you import
--  1000+ products on top of it.
-- ============================================================================
