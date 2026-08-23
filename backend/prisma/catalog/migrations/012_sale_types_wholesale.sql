-- 012_sale_types_wholesale.sql — a product is sold DROP-SHIPPING, WHOLESALE, or
-- both; and a wholesale SKU belongs to a merchant.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- THE RULE THIS MIGRATION EXISTS TO MAKE STRUCTURAL
-- ═════════════════════════════════════════════════════════════════════════════
--
--     The marketplace is 100% drop-shipping. A product that is wholesale ONLY
--     is not "hidden by a filter" — it is not a marketplace product at all.
--
-- Public visibility is therefore now TWO facts, both required:
--
--     status = 'accepted_admin'   (the approval workflow — 009)
--   AND is_dropshipping = 1       (this migration)
--
-- `availability` still means "in stock" and still hides nothing.
--
-- ─────────────────────────────────────────────────────────────────────────────
-- WHY TWO BOOLEANS AND NOT ONE ENUM('dropshipping','wholesale','both')
-- ─────────────────────────────────────────────────────────────────────────────
-- The storefront's hot queries are `WHERE <equality predicates> ORDER BY
-- <column>`, and they are index-ordered — no filesort, at any table size. With
-- an enum the gate becomes `sale_type IN ('dropshipping','both')`, which is a
-- RANGE, and a range in the middle of a composite index stops every column
-- after it from serving the ORDER BY. The listing would fall back to sorting
-- 30k rows in memory on every uncached page.
--
-- `is_dropshipping = 1` is a pure equality, so it slots into the composites
-- below beside `status` and the ORDER BY keeps riding the index. Two TINYINTs
-- also express "both" without a third value that means "the other two".
--
-- ─────────────────────────────────────────────────────────────────────────────
-- WHY `supply_model` IS REMOVED RATHER THAN KEPT ALONGSIDE
-- ─────────────────────────────────────────────────────────────────────────────
-- It answered a question the business does not ask ('dropshipping' /
-- 'shared_stock' / 'seller_owned'), while ALSO being consulted as a visibility
-- gate on the public read path. Keeping it beside the new flags would leave two
-- columns able to disagree about whether a product is public — and the first
-- symptom of that disagreement is a product visible on one screen and absent
-- from another. One gate, one column pair.
--
-- Safe to drop here: every one of the 1091 rows is 'dropshipping' (verified
-- before writing this file), so the mapping is total and loses nothing.
-- `products.owner_seller_id` is deliberately LEFT IN PLACE — it records
-- whole-product ownership and is not part of the visibility decision.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- 1. products — the two type flags
-- ═════════════════════════════════════════════════════════════════════════════
-- Defaults encode "a product is drop-shipping unless someone says otherwise",
-- which is both the business default and what makes the backfill a no-op.
ALTER TABLE `products`
  ADD COLUMN IF NOT EXISTS `is_dropshipping` TINYINT(1) NOT NULL DEFAULT 1
    AFTER `status`,
  ADD COLUMN IF NOT EXISTS `is_wholesale` TINYINT(1) NOT NULL DEFAULT 0
    AFTER `is_dropshipping`;

-- Every existing row is 'dropshipping'; state the backfill anyway so re-running
-- this file on a partially-migrated database converges on the same result.
UPDATE `products` SET `is_dropshipping` = 1, `is_wholesale` = 0
 WHERE `is_dropshipping` = 0 AND `is_wholesale` = 0;

-- A type is MANDATORY: an untyped product has no place on the marketplace and
-- no place in wholesale, so it must not be storable. This is the database's
-- copy of the rule — the form enforces it too, and the form is not what keeps
-- a bad row out under a concurrent write or a manual SQL edit.
ALTER TABLE `products`
  ADD CONSTRAINT IF NOT EXISTS `ck_products_sale_type` CHECK (
    `is_dropshipping` = 1 OR `is_wholesale` = 1
  );

-- ═════════════════════════════════════════════════════════════════════════════
-- 2. products — the composite indexes learn the new gate
-- ═════════════════════════════════════════════════════════════════════════════
-- Same reasoning as 009's leading-column swap, one position further in: these
-- four indexes serve the storefront, the storefront's WHERE now carries
-- `is_dropshipping = 1`, and an equality column that is NOT in the index means
-- MySQL reads rows only to throw them away.
--
-- It is placed SECOND, after `status`: both are equalities, so their order does
-- not change what the optimizer can do, and keeping `status` first leaves the
-- admin queues (which filter status alone) served by the same prefixes.
--
-- REPLACED, not supplemented — a duplicate index taxes every product write to
-- answer a predicate nothing sends any more.
--
-- `idx_products_status_queue` (status, updated_at) is deliberately untouched:
-- it serves the APPROVAL QUEUES, which are about products of every type.
-- Dropped and re-added as SEPARATE statements: a single ALTER that both drops
-- and adds the same index name is accepted by some server versions and
-- rejected as a duplicate key name by others. Two statements behave the same
-- everywhere, and `IF EXISTS` makes a re-run converge instead of erroring.
ALTER TABLE `products` DROP INDEX IF EXISTS `idx_products_status_cat_sort`;
ALTER TABLE `products` ADD INDEX IF NOT EXISTS `idx_products_status_cat_sort`
  (`status`, `is_dropshipping`, `category_id`, `sort_order`);

ALTER TABLE `products` DROP INDEX IF EXISTS `idx_products_status_badge_sort`;
ALTER TABLE `products` ADD INDEX IF NOT EXISTS `idx_products_status_badge_sort`
  (`status`, `is_dropshipping`, `badge`, `sort_order`);

ALTER TABLE `products` DROP INDEX IF EXISTS `idx_products_status_price`;
ALTER TABLE `products` ADD INDEX IF NOT EXISTS `idx_products_status_price`
  (`status`, `is_dropshipping`, `price`);

ALTER TABLE `products` DROP INDEX IF EXISTS `idx_products_status_created`;
ALTER TABLE `products` ADD INDEX IF NOT EXISTS `idx_products_status_created`
  (`status`, `is_dropshipping`, `created_at`);

-- ═════════════════════════════════════════════════════════════════════════════
-- 3. product_skus — the type, and the merchant who owns a wholesale row
-- ═════════════════════════════════════════════════════════════════════════════
--
-- WHAT A WHOLESALE ROW IS: a merchant's OWN stock, isolated. It is not an
-- allocation of ours and it is not linked to any other merchant's row. Two
-- merchants stocking the same combination are two rows with two stock numbers,
-- and neither can be decremented by the other's order.
--
-- WHY A NEW COLUMN AND NOT `owner_seller_id`: that column already means "a
-- seller's private share OF OUR drop-shipping stock" (005 §3). Overloading it
-- would make `owner_seller_id IS NOT NULL` ambiguous — is this our stock he
-- holds a share of, or his own goods? — and every stock query would have to
-- guess. Two meanings, two columns.
ALTER TABLE `product_skus`
  ADD COLUMN IF NOT EXISTS `sale_type`
    ENUM('dropshipping', 'wholesale') NOT NULL DEFAULT 'dropshipping'
    AFTER `variety_json`,
  -- SIGNED BIGINT, to match `users`.`id` EXACTLY. The rule stated here was
  -- always right — a signed/unsigned mismatch makes fk_sku_merchant
  -- uncreatable (errno 150) — but the fact was backwards: `users`.`id` is
  -- `bigint(20)` signed, not unsigned. `owner_seller_id`, the user reference
  -- sitting two columns above this one, is signed for the same reason.
  ADD COLUMN IF NOT EXISTS `merchant_id` BIGINT NULL
    AFTER `sale_type`,
  -- The same NULL-collapsing trick as `owner_key`, and for the same reason:
  -- MySQL treats NULLs as DISTINCT in a UNIQUE index, so `merchant_id` alone in
  -- a unique key would allow unlimited duplicate drop-shipping rows — the exact
  -- case the key exists to prevent. 0 = "no merchant" = a drop-shipping row.
  -- Signed, mirroring `merchant_id` and matching `owner_key` beside it.
  ADD COLUMN IF NOT EXISTS `merchant_key` BIGINT NOT NULL DEFAULT 0
    AFTER `merchant_id`;

-- ─────────────────────────────────────────────────────────────────────────────
-- REPAIR: force the signedness on a database where these columns ALREADY EXIST
-- ─────────────────────────────────────────────────────────────────────────────
-- `ADD COLUMN IF NOT EXISTS` is a no-op when the column is present, which means
-- it cannot correct one that is present and WRONG. This migration was once run
-- by hand against a database while the declarations above still read BIGINT
-- UNSIGNED; every statement in it succeeded except the last one, and
-- `fk_sku_merchant` was never created. The failure was invisible because
-- nothing downstream reads that constraint — the column kept working, just
-- with no referential integrity behind it.
--
-- These two MODIFYs are what make the file idempotent AND corrective. They are
-- safe on any amount of data: `merchant_id` is NULL and `merchant_key` is 0 on
-- every drop-shipping row (which is all of them until the first wholesale SKU
-- exists), and no value a user id can take is unrepresentable in a signed
-- BIGINT.
ALTER TABLE `product_skus`
  MODIFY COLUMN `merchant_id`  BIGINT NULL             AFTER `sale_type`,
  MODIFY COLUMN `merchant_key` BIGINT NOT NULL DEFAULT 0 AFTER `merchant_id`;

-- Existing rows are all drop-shipping platform/seller rows: type is the column
-- default and there is no merchant. Stated explicitly for re-runnability.
UPDATE `product_skus`
   SET `sale_type` = 'dropshipping', `merchant_id` = NULL, `merchant_key` = 0
 WHERE `sale_type` IS NULL OR (`merchant_id` IS NOT NULL AND `merchant_key` = 0);

-- ─────────────────────────────────────────────────────────────────────────────
-- 3a. Uniqueness — the whole point of the feature
-- ─────────────────────────────────────────────────────────────────────────────
-- The owner's rule, exactly: the same SKU code may exist ONCE as drop-shipping
-- and ONCE per merchant as wholesale. Reusing it a second time within the same
-- (type, merchant) is the error.
--
-- So `code` alone can no longer be UNIQUE. The replacement is scoped to
-- (code, sale_type, merchant_key) — still catalog-wide within a scope, so a
-- code continues to identify one item, which is what makes it printable on a
-- picking list.
ALTER TABLE `product_skus` DROP INDEX IF EXISTS `uq_sku_code`;
ALTER TABLE `product_skus`
  ADD UNIQUE KEY IF NOT EXISTS `uq_sku_code_scope`
    (`code`, `sale_type`, `merchant_key`);

-- One SKU per (product, country, combination, owner) — now also per (type,
-- merchant). Without the two new columns here, a merchant's wholesale row for
-- a combination would collide with the platform's drop-shipping row for the
-- same combination, and the feature would be unstorable.
ALTER TABLE `product_skus` DROP INDEX IF EXISTS `uq_sku_combo`;
ALTER TABLE `product_skus`
  ADD UNIQUE KEY IF NOT EXISTS `uq_sku_combo`
    (`product_id`, `country_id`, `variety_key`, `owner_key`, `sale_type`, `merchant_key`);

-- ─────────────────────────────────────────────────────────────────────────────
-- 3b. The invariants, in the database
-- ─────────────────────────────────────────────────────────────────────────────
-- A wholesale row without a merchant is unattributable stock; a drop-shipping
-- row WITH a merchant is a wholesale row in the wrong tab. Both are refused.
ALTER TABLE `product_skus`
  ADD CONSTRAINT IF NOT EXISTS `ck_sku_merchant` CHECK (
    (`sale_type` = 'wholesale'    AND `merchant_id` IS NOT NULL) OR
    (`sale_type` = 'dropshipping' AND `merchant_id` IS NULL)
  ),
  -- Keeps the NULL-collapsed mirror honest, exactly as ck_sku_owner_key does.
  ADD CONSTRAINT IF NOT EXISTS `ck_sku_merchant_key` CHECK (
    `merchant_key` = IFNULL(`merchant_id`, 0)
  );

-- PRICE: required on a drop-shipping platform row, OPTIONAL on a wholesale one.
--
-- The old ck_sku_price ("owner_seller_id IS NOT NULL OR trader_price IS NOT
-- NULL") predates wholesale and would reject every unpriced wholesale row. A
-- wholesale price is a number negotiated with one merchant and is frequently
-- not settled at the moment the stock is recorded — which is why it is
-- optional, and why "optional" must be expressed here rather than only in the
-- form.
ALTER TABLE `product_skus` DROP CONSTRAINT IF EXISTS `ck_sku_price`;
ALTER TABLE `product_skus`
  ADD CONSTRAINT IF NOT EXISTS `ck_sku_price` CHECK (
    `sale_type` = 'wholesale'
    OR `owner_seller_id` IS NOT NULL
    OR `trader_price` IS NOT NULL
  );

-- ─────────────────────────────────────────────────────────────────────────────
-- 3c. Index for the two screens this feature adds
-- ─────────────────────────────────────────────────────────────────────────────
-- Both "filter the Products page by merchant" and the "Products" tab of a
-- merchant's profile ask the same question: WHICH PRODUCTS DOES THIS MERCHANT
-- HAVE WHOLESALE SKUs ON. That compiles to a semi-join
--
--     EXISTS (SELECT 1 FROM product_skus s
--              WHERE s.product_id = p.id AND s.merchant_id = ? AND s.active = 1)
--
-- and this index answers it from the index alone — no table lookup, no scan of
-- the merchant's rows to find distinct products.
--
-- Same shape as `idx_sku_owner`, which serves the identical question for
-- private shares. Sparse: only wholesale rows carry a merchant_id at all, so on
-- a 30k-product / 90k-SKU catalog this index holds only the wholesale subset —
-- it costs writes on wholesale rows only, and nothing on the drop-shipping
-- rows that make up the marketplace's hot path.
ALTER TABLE `product_skus`
  ADD INDEX IF NOT EXISTS `idx_sku_merchant` (`merchant_id`, `active`, `product_id`);

-- The form reads every SKU of one product and splits them into the two tabs in
-- memory (≤ a few hundred rows for a product with many merchants), so
-- `idx_sku_product_country` still serves it unchanged and no per-type index is
-- added — an index nothing filters on is pure write tax.

-- A merchant cannot be deleted out from under stock that is attributed to him;
-- RESTRICT surfaces that as a refusal instead of orphaning the rows. Same
-- policy as the existing users FK on owner_seller_id.
ALTER TABLE `product_skus`
  -- MariaDB puts `IF NOT EXISTS` after FOREIGN KEY, not after CONSTRAINT.
  ADD CONSTRAINT `fk_sku_merchant` FOREIGN KEY IF NOT EXISTS (`merchant_id`)
    REFERENCES `users` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- ═════════════════════════════════════════════════════════════════════════════
-- 4. supply_model — removed last, once nothing reads it
-- ═════════════════════════════════════════════════════════════════════════════
-- Dropped AFTER the flags exist and are backfilled, so at no point is there a
-- window where neither column can answer "is this product public?".
ALTER TABLE `products` DROP COLUMN IF EXISTS `supply_model`;
