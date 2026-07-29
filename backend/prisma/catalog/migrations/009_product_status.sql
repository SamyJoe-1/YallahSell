-- 009_product_status.sql — the three-stage product approval workflow.
--
--   Moderator Approval → Call Center Approval → Admin Approval → Accepted Admin
--
-- with a Rejected_* state beside each stage. Three gates, three permissions,
-- and a product only ever sits in ONE of them.
--
-- ─────────────────────────────────────────────────────────────────────────────
-- WHAT `availability` DOES AND DOES NOT MEAN — read this before touching either
-- ─────────────────────────────────────────────────────────────────────────────
-- Until now `availability` doubled as the marketplace gate: the public catalog
-- filtered on it through eight composite indexes. That is being CORRECTED here,
-- to the owner's rule:
--
--     marketplace visibility = status = 'accepted_admin'
--     availability           = in stock / orderable — an UNAVAILABLE product is
--                              still VISIBLE on the marketplace
--
-- The two are now independent facts, and conflating them is what this migration
-- undoes. `availability` keeps its column and its meaning as "orderable"; it no
-- longer decides whether anyone can see the product.
--
-- CONSEQUENCE FOR seller_owned PRODUCTS:
--   They were excluded from the public catalog by carrying availability = false.
--   With availability no longer gating, that exclusion would silently break and
--   private seller goods would appear on the marketplace. It is replaced by a
--   rule the workflow enforces: a seller_owned product can never be moved to
--   `accepted_admin` (see ProductStatusService). Belt and braces — the public
--   read path also filters supply_model.
--
-- ─────────────────────────────────────────────────────────────────────────────
-- INDEXES: a leading-column swap, not new indexes
-- ─────────────────────────────────────────────────────────────────────────────
-- Five composites lead with `availability` purely because it used to be the
-- gate. The storefront's queries now filter `status` in that position, so those
-- indexes would stop serving them — a full scan on the catalog's hottest table.
--
-- Each is REPLACED, not supplemented: keeping both doubles the write cost of
-- every product update to serve a predicate nothing asks for any more. The
-- trailing columns are unchanged, so each index answers exactly the screen it
-- always answered.
--
-- Leading with a low-cardinality equality column is correct here and is the
-- same shape as before: `status = 'accepted_admin'` narrows to the public set,
-- and the remaining columns do the ordering and range work. It is NOT the same
-- mistake as leading with `deleted_at` (see 008) — that column is asked about
-- with IS NULL, matching ~100% of rows, which an index cannot help with.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. The column.
-- ─────────────────────────────────────────────────────────────────────────────
-- ENUM rather than a lookup table: the seven states are a closed set defined by
-- code (each maps to a permission and a set of legal transitions), so a joinable
-- table would add a query to every read to recover a value the application
-- already hardcodes. Adding a state is a migration either way.
ALTER TABLE `products`
  ADD COLUMN IF NOT EXISTS `status` ENUM(
    'moderator_approval',
    'rejected_moderator',
    'callcenter_approval',
    'rejected_callcenter',
    'admin_approval',
    'rejected_admin',
    'accepted_admin'
  ) NOT NULL DEFAULT 'moderator_approval'
  AFTER `availability`;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Backfill.
-- ─────────────────────────────────────────────────────────────────────────────
-- EVERY existing product becomes `accepted_admin`, per the owner's instruction.
-- This is the only safe backfill: the 1089 rows already in this table are live
-- on the storefront, and defaulting them to `moderator_approval` would empty the
-- public catalog the moment the new gate goes in.
--
-- The DEFAULT above ('moderator_approval') applies to rows inserted AFTER this
-- migration — new products walk the full flow, existing ones are grandfathered.
-- Guarded so a re-run cannot re-approve something later rejected by hand.
UPDATE `products`
   SET `status` = 'accepted_admin'
 WHERE `status` = 'moderator_approval'
   AND `created_at` < NOW();

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Index swap: availability → status as the leading column.
-- ─────────────────────────────────────────────────────────────────────────────
-- Order matters: create the replacement BEFORE dropping the old one, so no
-- query is ever left without a usable index mid-migration.

CREATE INDEX IF NOT EXISTS `idx_products_status_cat_sort`
  ON `products` (`status`, `category_id`, `sort_order`);
DROP INDEX IF EXISTS `idx_products_avail_cat_sort` ON `products`;

CREATE INDEX IF NOT EXISTS `idx_products_status_badge_sort`
  ON `products` (`status`, `badge`, `sort_order`);
DROP INDEX IF EXISTS `idx_products_avail_badge_sort` ON `products`;

CREATE INDEX IF NOT EXISTS `idx_products_status_created`
  ON `products` (`status`, `created_at`);
DROP INDEX IF EXISTS `idx_products_avail_created` ON `products`;

CREATE INDEX IF NOT EXISTS `idx_products_status_price`
  ON `products` (`status`, `price`);
DROP INDEX IF EXISTS `idx_products_avail_price` ON `products`;

-- The bare single-column index follows the same reasoning.
CREATE INDEX IF NOT EXISTS `idx_products_status` ON `products` (`status`);
DROP INDEX IF EXISTS `idx_products_availability` ON `products`;

-- `idx_products_owner` (owner_seller_id, availability) is deliberately LEFT
-- ALONE. It answers "this seller's own goods", which is a question about
-- ownership and stock, not about marketplace approval — availability is still
-- exactly the right second column there.

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. The moderation queue index.
-- ─────────────────────────────────────────────────────────────────────────────
-- The dashboard's new hot query is "everything waiting on MY gate, oldest
-- first" — a moderator opening their queue. `status` alone would be a poor
-- match: `accepted_admin` will be the overwhelming majority of rows, so a
-- reviewer's page would scan a huge index range to find a handful of pending
-- rows. Pairing it with `updated_at` makes the queue an ordered range scan that
-- stops after LIMIT rows.
CREATE INDEX IF NOT EXISTS `idx_products_status_queue`
  ON `products` (`status`, `updated_at`);
