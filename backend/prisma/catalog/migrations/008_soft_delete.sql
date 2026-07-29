-- 008_soft_delete.sql — catalog database (e_global_trading)
--
-- Soft delete for every catalog entity, with RESTORE FIDELITY as the design
-- constraint. The requirement that shapes this file:
--
--   "delete a country and try to restore it — if it doesn't restore the
--    information below it, or the data is still there with a null country_id,
--    that's the big problem"
--
-- Two failure modes are being designed out, and they pull in opposite
-- directions:
--
--   1. ORPHANS. A hard DELETE (or a nulled FK) severs children from their
--      parent, and no restore can ever put them back — the link is the thing
--      that was destroyed. Solved by never physically deleting: every row
--      stays, every FK stays valid, only `deleted_at` moves. This is also why
--      no ON DELETE SET NULL is introduced anywhere below.
--
--   2. OVER-RESTORE. If restore means "un-delete every child pointing at this
--      parent", then restoring a country also resurrects a product that was
--      deliberately deleted three weeks earlier for unrelated reasons. The
--      cascade would run backwards and undo decisions nobody asked to undo.
--
-- `deleted_batch` resolves (2). One cascade = one batch id, stamped on every
-- row that cascade took down. Restore replays EXACTLY ONE BATCH, so a row
-- deleted by an earlier, different operation carries a different batch id and
-- is left exactly where it is. The batch registry lives in the auth database
-- (see 20260729000000_soft_delete_registry) because the actor does; these
-- columns carry the id only, since a FK cannot cross databases.
--
-- INDEX STRATEGY — deliberately two indexes per table, no more:
--
--   idx_*_deleted (deleted_at)   serves the Archive screens, which ask
--     `deleted_at IS NOT NULL` — a highly selective predicate the index
--     answers directly.
--
--   idx_*_batch (deleted_batch)  serves restore, which asks
--     `deleted_batch = ?`. Equality on CHAR(36): the entire restore path is one
--     index lookup per table, never a scan, no matter how large the table gets.
--
--   Normal reads ask the OPPOSITE of the first one — `deleted_at IS NULL` —
--   which matches ~100% of rows. An index is worthless for that, and leading a
--   composite with it would be actively harmful. So the existing hot-path
--   composites (idx_products_avail_cat_sort and its seven siblings) are left
--   untouched and carry `deleted_at IS NULL` as a cheap residual filter applied
--   to rows the composite has already narrowed. Widening the catalog's hottest
--   indexes to buy nothing is the mistake this paragraph exists to prevent.
--
-- MariaDB 10.4: `IF NOT EXISTS` on ADD COLUMN / CREATE INDEX makes every
-- statement idempotent, so re-running this file is a no-op. Nothing here
-- rewrites an existing value — the 1089 products and 1100 SKUs already in this
-- database are only widened, never touched.

-- ─────────────────────────────────────────────────────────────────────────────
-- countries — the root of the cascade in the scenario above.
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE `countries`
  ADD COLUMN IF NOT EXISTS `deleted_at`    TIMESTAMP       NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `deleted_by`    BIGINT          NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `deleted_batch` CHAR(36)        NULL DEFAULT NULL;
CREATE INDEX IF NOT EXISTS `idx_countries_deleted` ON `countries` (`deleted_at`);
CREATE INDEX IF NOT EXISTS `idx_countries_batch`   ON `countries` (`deleted_batch`);

-- ─────────────────────────────────────────────────────────────────────────────
-- categories
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE `categories`
  ADD COLUMN IF NOT EXISTS `deleted_at`    TIMESTAMP       NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `deleted_by`    BIGINT          NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `deleted_batch` CHAR(36)        NULL DEFAULT NULL;
CREATE INDEX IF NOT EXISTS `idx_categories_deleted` ON `categories` (`deleted_at`);
CREATE INDEX IF NOT EXISTS `idx_categories_batch`   ON `categories` (`deleted_batch`);

-- ─────────────────────────────────────────────────────────────────────────────
-- products
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE `products`
  ADD COLUMN IF NOT EXISTS `deleted_at`    TIMESTAMP       NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `deleted_by`    BIGINT          NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `deleted_batch` CHAR(36)        NULL DEFAULT NULL;
CREATE INDEX IF NOT EXISTS `idx_products_deleted` ON `products` (`deleted_at`);
CREATE INDEX IF NOT EXISTS `idx_products_batch`   ON `products` (`deleted_batch`);

-- ─────────────────────────────────────────────────────────────────────────────
-- product_country_offers
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE `product_country_offers`
  ADD COLUMN IF NOT EXISTS `deleted_at`    TIMESTAMP       NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `deleted_by`    BIGINT          NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `deleted_batch` CHAR(36)        NULL DEFAULT NULL;
CREATE INDEX IF NOT EXISTS `idx_pco_deleted` ON `product_country_offers` (`deleted_at`);
CREATE INDEX IF NOT EXISTS `idx_pco_batch`   ON `product_country_offers` (`deleted_batch`);

-- ─────────────────────────────────────────────────────────────────────────────
-- product_skus — the largest table in the cascade, and the reason restore is
-- an indexed batch lookup rather than a recursive walk back down the tree.
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE `product_skus`
  ADD COLUMN IF NOT EXISTS `deleted_at`    TIMESTAMP       NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `deleted_by`    BIGINT          NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `deleted_batch` CHAR(36)        NULL DEFAULT NULL;
CREATE INDEX IF NOT EXISTS `idx_sku_deleted` ON `product_skus` (`deleted_at`);
CREATE INDEX IF NOT EXISTS `idx_sku_batch`   ON `product_skus` (`deleted_batch`);

-- ─────────────────────────────────────────────────────────────────────────────
-- collections
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE `collections`
  ADD COLUMN IF NOT EXISTS `deleted_at`    TIMESTAMP       NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `deleted_by`    BIGINT          NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `deleted_batch` CHAR(36)        NULL DEFAULT NULL;
CREATE INDEX IF NOT EXISTS `idx_collections_deleted` ON `collections` (`deleted_at`);
CREATE INDEX IF NOT EXISTS `idx_collections_batch`   ON `collections` (`deleted_batch`);

-- ─────────────────────────────────────────────────────────────────────────────
-- banners
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE `banners`
  ADD COLUMN IF NOT EXISTS `deleted_at`    TIMESTAMP       NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `deleted_by`    BIGINT          NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `deleted_batch` CHAR(36)        NULL DEFAULT NULL;
CREATE INDEX IF NOT EXISTS `idx_banners_deleted` ON `banners` (`deleted_at`);
CREATE INDEX IF NOT EXISTS `idx_banners_batch`   ON `banners` (`deleted_batch`);

-- ─────────────────────────────────────────────────────────────────────────────
-- shipping_lanes
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE `shipping_lanes`
  ADD COLUMN IF NOT EXISTS `deleted_at`    TIMESTAMP       NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `deleted_by`    BIGINT          NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `deleted_batch` CHAR(36)        NULL DEFAULT NULL;
CREATE INDEX IF NOT EXISTS `idx_lanes_deleted` ON `shipping_lanes` (`deleted_at`);
CREATE INDEX IF NOT EXISTS `idx_lanes_batch`   ON `shipping_lanes` (`deleted_batch`);

-- ─────────────────────────────────────────────────────────────────────────────
-- country_fees — PK is country_id, so it is one-to-one with its country and
-- always travels with it. It still gets its own tombstone rather than being
-- inferred from the country's, because a fee row can be retired on its own
-- (a market that stays open but stops being fulfilled by us).
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE `country_fees`
  ADD COLUMN IF NOT EXISTS `deleted_at`    TIMESTAMP       NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `deleted_by`    BIGINT          NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `deleted_batch` CHAR(36)        NULL DEFAULT NULL;
CREATE INDEX IF NOT EXISTS `idx_cfees_deleted` ON `country_fees` (`deleted_at`);
CREATE INDEX IF NOT EXISTS `idx_cfees_batch`   ON `country_fees` (`deleted_batch`);

-- ─────────────────────────────────────────────────────────────────────────────
-- service_requests — inbound leads. Archived, never destroyed: a lead is
-- evidence of a person who asked for something.
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE `service_requests`
  ADD COLUMN IF NOT EXISTS `deleted_at`    TIMESTAMP       NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `deleted_by`    BIGINT          NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `deleted_batch` CHAR(36)        NULL DEFAULT NULL;
CREATE INDEX IF NOT EXISTS `idx_sr_deleted` ON `service_requests` (`deleted_at`);
CREATE INDEX IF NOT EXISTS `idx_sr_batch`   ON `service_requests` (`deleted_batch`);

-- ─────────────────────────────────────────────────────────────────────────────
-- Deliberately NOT soft-deletable:
--
--   collection_products    A pivot is an edge, not an entity with a lifecycle.
--                          It follows its endpoints; giving it an independent
--                          tombstone would create states where an edge is
--                          "alive" between two archived nodes.
--   country_fee_history    Append-only audit. Archiving a history row defeats
--                          the only reason the table exists.
--   cache / jobs / sessions and the other legacy Laravel tables
--                          Operational scratch, not admin-managed content.
-- ─────────────────────────────────────────────────────────────────────────────
