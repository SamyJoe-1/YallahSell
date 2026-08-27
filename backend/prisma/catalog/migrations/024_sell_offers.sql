-- 024_sell_offers.sql — up-sell and cross-sell become TWO different businesses.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- THE RULE THIS MIGRATION EXISTS TO MAKE STRUCTURAL
-- ═════════════════════════════════════════════════════════════════════════════
--
--   DROP-SHIPPING — we own the stock, so we own the numbers. There is NO
--   configured up-sell or cross-sell price and there never will be:
--
--       unit price = trader_price + 40%
--
--   for BOTH kinds, every product, every country. Nothing to set, nothing to
--   forget to set, nothing that can be NULL — which is why the up-sell button
--   is never hidden on a drop-shipping order. The cross-sell LIST is still the
--   product's own `product_links` list, and that one can legitimately be empty.
--
--   WHOLESALE — the merchant owns the stock. He owns the cross-sell list AND
--   both prices, per account, set by hand. Nothing is derived, nothing falls
--   back. A missing price is not "use the default", it is "this merchant does
--   not offer that", and the button must not be rendered at all.
--
-- That asymmetry is the whole migration. Three changes carry it:
--
--   1. `product_links` learns a merchant scope, so two merchants can hold two
--      different cross-sell lists for the same product.
--   2. `product_sell_prices` — the manual per-account prices. WHOLESALE ONLY,
--      enforced by a CHECK, because a drop-shipping row here would be a second
--      answer to a question that already has exactly one.
--   3. `product_sell_price_requests` — the merchant proposes, an admin
--      approves. Admins may also write (1) and (2) directly.
--
-- Plus one honesty repair on `order_items` (section 4).


-- ═════════════════════════════════════════════════════════════════════════════
-- 1. product_links — the cross-sell list gains an owner
-- ═════════════════════════════════════════════════════════════════════════════
--
-- Until now the unique key was `(source_key, target_product_id, type)`: ONE
-- global list per product, shared by the platform and every merchant alive.
-- There was no way to express "merchant 412's cross-sells of product X" — not
-- a filter that was missing, a column that was missing.
--
-- `merchant_key` is the same NULL-collapsed mirror trick as
-- `product_skus.merchant_key` (012) and for the identical reason: MySQL treats
-- NULLs as DISTINCT inside a UNIQUE index, so `merchant_id` alone in the key
-- would allow unlimited duplicate PLATFORM edges — the exact case most worth
-- preventing. `ck_plinks_merchant` keeps the two columns from ever disagreeing.
--
-- ▲ THE BACKFILL IS A NO-OP BY CONSTRUCTION. Every existing row lands on
--   `merchant_key = 0`, which is the platform / drop-shipping list, which is
--   what every existing row already meant. Drop-shipping behaviour after this
--   migration is byte-identical to before it.
ALTER TABLE `product_links`
  ADD COLUMN `merchant_id`  BIGINT NULL     DEFAULT NULL AFTER `source_key`,
  ADD COLUMN `merchant_key` BIGINT NOT NULL DEFAULT 0    AFTER `merchant_id`;

-- Stated even though the DEFAULT already did it, so re-running this file on a
-- partially-migrated database converges on the same result.
UPDATE `product_links` SET `merchant_key` = 0, `merchant_id` = NULL
 WHERE `merchant_id` IS NULL AND `merchant_key` <> 0;

-- The key and the picker's index both grow the new leading column. It leads
-- because it is the most selective equality in every query that reads this
-- table: one order is one stock pool, and the picker asks for exactly one
-- merchant's list.
ALTER TABLE `product_links`
  DROP INDEX `uq_plinks_edge`,
  ADD UNIQUE KEY `uq_plinks_edge`
    (`merchant_key`, `source_key`, `target_product_id`, `type`),
  DROP INDEX `idx_plinks_source`,
  ADD KEY `idx_plinks_source`
    (`merchant_key`, `source_key`, `type`, `active`, `sort_order`);

ALTER TABLE `product_links`
  -- Same shape as ck_sku_merchant: the mirror can never drift from the column
  -- it mirrors, whatever the application does.
  ADD CONSTRAINT `ck_plinks_merchant` CHECK (
    `merchant_key` = COALESCE(`merchant_id`, 0)
  ),
  -- Free gifts stay GLOBAL. A gift is drawn from one pool that we fund and we
  -- curate; a per-merchant gift list would be a merchant deciding what the
  -- platform gives away. If that ever becomes a real requirement it is a
  -- constraint drop, not a redesign.
  ADD CONSTRAINT `ck_plinks_gift_global` CHECK (
    `type` <> 'free_gift' OR `merchant_key` = 0
  ),
  ADD CONSTRAINT `fk_plinks_merchant` FOREIGN KEY (`merchant_id`)
    REFERENCES `users` (`id`) ON DELETE CASCADE;


-- ═════════════════════════════════════════════════════════════════════════════
-- 2. product_sell_prices — the manual wholesale prices
-- ═════════════════════════════════════════════════════════════════════════════
--
-- ▲ WHOLESALE ONLY. `ck_sellprice_merchant` refuses `merchant_key = 0`, so a
--   drop-shipping override is not "discouraged", it is unstorable. That is
--   deliberate and it is the point: drop-shipping pricing is trader_price+40%
--   and a row here would be a second, silently-winning answer. One question,
--   one place it can be answered.
--
-- Priced per SKU, not per product: a merchant holding four sizes of one shirt
-- prices them apart the moment two of them cost him different money, and a
-- product-level price would force the cheapest and the dearest to agree.
--
-- Both price columns are NULLABLE and that nullability IS the feature —
-- `up_sell_price IS NULL` is exactly what hides the Up-sell button on that
-- merchant's orders. `ck_sellprice_any` refuses a row where both are NULL,
-- because that row says nothing and would only be a slower way to have no row.
--
-- Cache policy (§5.1): read through SellPriceService at the product tier (7d),
-- keyed `sell:price:{merchantKey}:{skuId}`, `del`-invalidated on every write
-- here and on approval of a request in section 3. It is configuration read on
-- every picker open and written a few times a week — the archetype for that
-- tier.
CREATE TABLE `product_sell_prices` (
  `id`               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  -- Both, for the same reason product_skus carries both: the FK needs the
  -- signed id, the composite scope FK needs the collapsed mirror.
  `merchant_id`      BIGINT          NOT NULL,
  `merchant_key`     BIGINT          NOT NULL,
  `sku_id`           BIGINT UNSIGNED NOT NULL,
  -- Denormalized from the SKU so "does this merchant price ANY variant of
  -- product X?" — the question that decides whether the Cross-sell button
  -- renders — is one index range, not a join through product_skus.
  `product_id`       INT UNSIGNED    NOT NULL,
  `up_sell_price`    DECIMAL(12,2)   DEFAULT NULL,
  `cross_sell_price` DECIMAL(12,2)   DEFAULT NULL,
  `active`           TINYINT(1)      NOT NULL DEFAULT 1,
  `created_at`       TIMESTAMP       NOT NULL DEFAULT current_timestamp(),
  `updated_at`       TIMESTAMP       NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `deleted_at`       TIMESTAMP       NULL DEFAULT NULL,
  `deleted_by`       BIGINT          DEFAULT NULL,
  `deleted_batch`    CHAR(36)        DEFAULT NULL,
  PRIMARY KEY (`id`),
  -- One price row per (merchant, SKU). A second one would be a second price.
  UNIQUE KEY `uq_sellprice_scope` (`merchant_key`, `sku_id`),
  KEY `idx_sellprice_product` (`merchant_key`, `product_id`, `active`),
  KEY `idx_sellprice_deleted` (`deleted_at`),
  KEY `idx_sellprice_batch` (`deleted_batch`),
  -- The composite scope FK, riding `uq_sku_id_merchant` (012). A merchant
  -- physically cannot price a SKU that is not his own stock — the same brace
  -- `order_items` uses, for the same reason.
  CONSTRAINT `fk_sellprice_sku` FOREIGN KEY (`sku_id`, `merchant_key`)
    REFERENCES `product_skus` (`id`, `merchant_key`) ON DELETE CASCADE,
  CONSTRAINT `fk_sellprice_merchant` FOREIGN KEY (`merchant_id`)
    REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `ck_sellprice_merchant` CHECK (
    `merchant_key` = `merchant_id` AND `merchant_key` <> 0
  ),
  CONSTRAINT `ck_sellprice_positive` CHECK (
    (`up_sell_price`    IS NULL OR `up_sell_price`    >= 0) AND
    (`cross_sell_price` IS NULL OR `cross_sell_price` >= 0)
  ),
  CONSTRAINT `ck_sellprice_any` CHECK (
    `up_sell_price` IS NOT NULL OR `cross_sell_price` IS NOT NULL
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ═════════════════════════════════════════════════════════════════════════════
-- 3. product_sell_price_requests — merchant proposes, admin approves
-- ═════════════════════════════════════════════════════════════════════════════
--
-- The merchant owns the stock but not the switch. He submits, an admin
-- approves, and approval writes sections 1 and 2 in ONE transaction — a
-- half-applied request (prices in, list out) would leave priced cross-sells
-- that no picker offers.
--
-- COLD PATH, and shaped like one: no cache, no rollups, no denormalization
-- beyond what the review screen prints. It is read by a queue an admin opens a
-- few times a day.
--
-- `proposed_cross_sell_target_ids` is a JSON array of product ids and that is
-- CORRECT HERE, unlike in the old app's `product_company_profile_cross_sells`
-- where the live list itself lived in a blob. This column is never filtered by
-- its contents and never joined — it is a proposal, read once, applied into
-- `product_links` rows, and thereafter historical. Same reasoning as
-- `orders.extra_json`.
--
-- NULL means "not part of this request": a merchant changing only his price
-- leaves the list alone, and a merchant changing only his list leaves the
-- prices alone. `ck_sellreq_any` refuses a request that proposes nothing.
CREATE TABLE `product_sell_price_requests` (
  `id`                             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `merchant_id`                    BIGINT          NOT NULL,
  `merchant_key`                   BIGINT          NOT NULL,
  `product_id`                     INT UNSIGNED    NOT NULL,
  -- NULL = the request concerns the cross-sell LIST only, which is a
  -- product-level fact and has no SKU to attach to.
  `sku_id`                         BIGINT UNSIGNED DEFAULT NULL,
  `proposed_up_sell_price`         DECIMAL(12,2)   DEFAULT NULL,
  `proposed_cross_sell_price`      DECIMAL(12,2)   DEFAULT NULL,
  `proposed_cross_sell_target_ids` JSON            DEFAULT NULL,
  `note`                           VARCHAR(1000)   DEFAULT NULL,
  `status`         ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  `requested_by`                   BIGINT          NOT NULL,
  `reviewed_by`                    BIGINT          DEFAULT NULL,
  `reviewed_at`                    TIMESTAMP       NULL DEFAULT NULL,
  `review_note`                    VARCHAR(1000)   DEFAULT NULL,
  -- Distinct from reviewed_at: a request can be approved and then fail to
  -- apply (a target product deleted between submission and review). Two
  -- timestamps make that visible instead of silent.
  `applied_at`                     TIMESTAMP       NULL DEFAULT NULL,
  `created_at`                     TIMESTAMP       NOT NULL DEFAULT current_timestamp(),
  `updated_at`                     TIMESTAMP       NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `deleted_at`                     TIMESTAMP       NULL DEFAULT NULL,
  `deleted_by`                     BIGINT          DEFAULT NULL,
  `deleted_batch`                  CHAR(36)        DEFAULT NULL,
  PRIMARY KEY (`id`),
  -- The admin queue's only read: pending first, newest first.
  KEY `idx_sellreq_queue` (`status`, `created_at`),
  KEY `idx_sellreq_merchant` (`merchant_key`, `status`, `created_at`),
  KEY `idx_sellreq_product` (`product_id`),
  KEY `idx_sellreq_deleted` (`deleted_at`),
  KEY `idx_sellreq_batch` (`deleted_batch`),
  CONSTRAINT `fk_sellreq_product` FOREIGN KEY (`product_id`)
    REFERENCES `products` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_sellreq_merchant` FOREIGN KEY (`merchant_id`)
    REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `ck_sellreq_merchant` CHECK (
    `merchant_key` = `merchant_id` AND `merchant_key` <> 0
  ),
  CONSTRAINT `ck_sellreq_any` CHECK (
    `proposed_up_sell_price`         IS NOT NULL OR
    `proposed_cross_sell_price`      IS NOT NULL OR
    `proposed_cross_sell_target_ids` IS NOT NULL
  ),
  -- A price proposal must name the SKU it prices. A list-only proposal must
  -- not, because the list is not per-SKU.
  CONSTRAINT `ck_sellreq_sku` CHECK (
    (`proposed_up_sell_price` IS NULL AND `proposed_cross_sell_price` IS NULL)
    OR `sku_id` IS NOT NULL
  ),
  -- A decided request carries who decided it; a pending one cannot.
  CONSTRAINT `ck_sellreq_review` CHECK (
    (`status` = 'pending'  AND `reviewed_by` IS NULL AND `reviewed_at` IS NULL)
    OR (`status` <> 'pending' AND `reviewed_by` IS NOT NULL AND `reviewed_at` IS NOT NULL)
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ═════════════════════════════════════════════════════════════════════════════
-- 4. order_items.discount_bp → rate_bp — the column stops lying
-- ═════════════════════════════════════════════════════════════════════════════
--
-- 016 created it to snapshot "40% OFF trader price". As of this migration
-- drop-shipping marks UP by 40% instead, and wholesale sets an absolute price
-- with no rate at all. A column named `discount_bp` holding a markup is the
-- exact class of thing that costs somebody a day three months from now, and
-- the CHECK had to be touched anyway (see below), so it is renamed rather than
-- quietly redefined.
--
--   rate_bp = 4000  →  unit_price was derived as trader_price × 1.4000
--   rate_bp = 0     →  unit_price was set outright (wholesale, and every
--                      operator override on either side)
--
-- Historical rows keep their number and change meaning, which is honest: every
-- one of them was written by the old 40%-off tier and there is no in-place
-- edit that makes a discount into a markup. They are re-stamped to 0 —
-- "not derived by the current rule" — rather than left to be misread as a
-- markup they never were.
-- `DROP CONSTRAINT`, not `DROP CHECK`. The dev database is MariaDB 10.4 and
-- production is MySQL 8; `DROP CHECK` is MySQL-only spelling, while
-- `DROP CONSTRAINT` is understood by MariaDB 10.2+ AND MySQL 8.0.19+. This file
-- has to run unchanged on both.
ALTER TABLE `order_items`
  DROP CONSTRAINT `ck_items_discount_bp`;

ALTER TABLE `order_items`
  CHANGE COLUMN `discount_bp` `rate_bp` INT UNSIGNED NOT NULL DEFAULT 0;

UPDATE `order_items` SET `rate_bp` = 0 WHERE `rate_bp` <> 0;

-- The old bound was `<= 10000`, correct for a discount (nothing is more than
-- 100% off) and wrong for a markup the moment anyone wants +150%. Widened to a
-- sanity ceiling rather than a business one: +1000% is not a policy, it is a
-- typo guard.
ALTER TABLE `order_items`
  ADD CONSTRAINT `ck_items_rate_bp` CHECK (`rate_bp` <= 100000);
