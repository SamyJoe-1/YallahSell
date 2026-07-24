-- ─────────────────────────────────────────────────────────────────────────────
-- 005 — SKUs, per-country offers, service fees, shipping lanes
-- database: e_global_trading
--
-- This migration is NOT purely additive. It DROPS `products.country_id`
-- (owner decision: "entirely delete it, it's totally wrong — product is a
-- product only; SKUs and countries relate in separate tables").
--
-- Because of that drop, the order of statements below is load-bearing:
--     backfill offers FROM country_id  →  backfill SKUs  →  THEN drop it.
-- Running the blocks out of order loses the data.
--
-- Run once (take a dump first — this one drops a column):
--     mysqldump -u <user> -p e_global_trading > pre-005.sql
--     mysql     -u <user> -p e_global_trading < 005_skus_offers_fees.sql
--
-- Governing question for every index here is CLAUDE.md §5: "what if this table
-- has 10 million rows?" Reasoning is inline, per index.
-- ─────────────────────────────────────────────────────────────────────────────

SET NAMES utf8mb4;
SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";

-- ═════════════════════════════════════════════════════════════════════════════
-- 1. products — new columns
-- ═════════════════════════════════════════════════════════════════════════════
--
-- `varieties`: the OPTION DEFINITION (what the picker renders), JSON in a
-- LongText column — identical treatment to `details`: not a native JSON column,
-- so MySQL never validates it and Prisma never coerces it. Parsed and
-- schema-checked in the service layer, where a malformed row degrades to
-- "no varieties" instead of throwing the whole product page.
--
--   [ { "key":"color", "type":"swatch",
--       "label": {"en":"Color","ar":"اللون","ru":"Цвет"},
--       "values":[ {"v":"black","hex":"#111111","label":{"en":"Black"}} ] },
--     { "key":"size",  "type":"chip",
--       "label": {"en":"Size"},
--       "values":[ {"v":"m","label":{"en":"M"}} ] } ]
--
-- `type` is EXPLICIT (swatch | chip | image) and each swatch carries its own
-- `hex`. A colour name cannot be turned into a hex value by code — "Navy Marl",
-- "Off White" and "Rose Gold" have no computable colour — so guessing from the
-- key name is a fallback for un-typed legacy rows only, never the renderer's
-- input.
--
-- IMPORTANT: this column defines options at the PRODUCT level only. It is
-- never the authority on what can actually be bought — that is `product_skus`,
-- which carries a canonical, uniquely-constrained `variety_key`. A product can
-- advertise 4 colours × 5 sizes and stock only 6 of the 20 combinations.
--
-- `supply_model`: the platform's commercial relationship to the product.
--   dropshipping  — our stock, listed publicly, any seller can sell it
--   shared_stock  — same, but sellers may hold private shares (see §3, owner_seller_id)
--   seller_owned  — the seller's own goods in his own warehouse; we sell him a
--                   service (confirmation call). NEVER on the public market.
--
-- Deliberately NOT INDEXED: three values over ~25k rows, MySQL would ignore it.
-- Public-listing exclusion is achieved instead by setting `availability = 0` on
-- seller_owned products, which rides the eight EXISTING idx_products_avail_*
-- indexes unchanged — zero new index, zero query rewrite. `availability` is
-- hereby defined as "listed on the public marketplace", which is what every
-- existing query already assumed it meant.
--
-- `owner_seller_id`: whole-product ownership (the seller_owned case). Per-SKU
-- ownership — a seller taking a share of OUR stock — lives on product_skus
-- instead, because that is where it actually varies.
--
ALTER TABLE `products`
  ADD COLUMN `varieties`       LONGTEXT NULL AFTER `details`,
  ADD COLUMN `supply_model`    ENUM('dropshipping','shared_stock','seller_owned')
                               NOT NULL DEFAULT 'dropshipping' AFTER `availability`,
  ADD COLUMN `owner_seller_id` BIGINT NULL AFTER `supply_model`;

-- Sparse index: NULL for every company product (the ~25k), populated only for
-- seller_owned rows. Answers the seller dashboard's "my products" in one range
-- scan and costs almost nothing on the public write path.
ALTER TABLE `products`
  ADD INDEX `idx_products_owner` (`owner_seller_id`, `availability`);


-- ═════════════════════════════════════════════════════════════════════════════
-- 2. product_country_offers — one row per (product × SELLING country)
-- ═════════════════════════════════════════════════════════════════════════════
--
-- THE most important table in this migration. It exists so that the two
-- questions the product page asks on every single view —
--     "which country chips do I render?"   and   "what does this cost here?"
-- — are answered by ONE index range scan returning ≤6 rows, which already
-- carries the price and the fee overrides. Switching the country tab therefore
-- costs ZERO additional queries.
--
-- The alternative — deriving countries with
--     SELECT DISTINCT country_id FROM product_skus WHERE product_id = ?
-- — is a scan over a half-million-row table on every product page view. At
-- 10k–100k requests/day that is the difference between a page and an outage.
--
-- PRICE MODEL (owner decision): every SKU carries its own REQUIRED trader
-- price, and SKUs are added one by one per country — a product is not
-- obliged to exist in every country. So this row holds:
--   `default_trader_price`  — admin-form template, pre-fills each new SKU so a
--                             20-SKU product is priced once, not twenty times.
--                             Never read on the public path.
--   `min/max_trader_price`  — DENORMALIZED from the child SKUs, maintained in
--                             the same transaction as any SKU price write.
--                             This is what listing cards read ("from PKR 799").
--                             NEVER computed with a live MIN() on a page render.
--
-- PRIMARY country: deliberately NO `is_primary` column. Primary is defined as
-- "the active offer with the lowest sort_order, tie-broken by lowest
-- country_id" — deterministic, already covered by idx_pco_product_active, and
-- it needs no constraint to keep it single. A boolean flag here would have
-- required either a partial unique index (MySQL has none) or a generated
-- column (which Prisma cannot round-trip safely).
--
CREATE TABLE IF NOT EXISTS `product_country_offers` (
  `id`                      INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `product_id`              INT UNSIGNED NOT NULL,
  -- Destination: the country the seller sells INTO. Drives currency, fees and
  -- the whole cost breakdown.
  `country_id`              INT UNSIGNED NOT NULL,
  -- Source: where the goods physically leave from. Informational only — it
  -- selects a row in `shipping_lanes` for the Ships From / Dispatch / Delivery
  -- labels. It has NO effect on price (see §5).
  `ships_from_country_id`   INT UNSIGNED NOT NULL,

  `default_trader_price`    DECIMAL(12,2) NULL,
  `min_trader_price`        DECIMAL(12,2) NULL,
  `max_trader_price`        DECIMAL(12,2) NULL,
  `compare_at_price`        DECIMAL(12,2) NULL,

  -- NULL = inherit `country_fees`. Populated only for the rare product that
  -- negotiated its own rate; ~100% NULL in practice, so this costs nothing and
  -- removes the temptation to duplicate a fee table per product.
  `delivery_fee_override`   DECIMAL(12,2) NULL,
  `callcenter_fee_override` DECIMAL(12,2) NULL,

  -- Suggested-selling-price band, in basis points of the landed cost, held as
  -- a MULTIPLIER of that cost — not as the uplift.
  --   22000 bp = 220% of landed = "+120%"   (1019 -> 2241.80)
  --   27000 bp = 270% of landed = "+170%"   (1019 -> 2751.30)
  -- Storing the multiplier rather than the uplift removes the +1 that every
  -- consumer would otherwise have to remember to add, and getting that wrong
  -- silently prices a product at a fifth of what it should be.
  -- Integers, not floats: a percentage in binary floating point eventually
  -- renders "+119.99999%".
  `markup_min_bp`           SMALLINT UNSIGNED NULL,
  `markup_max_bp`           SMALLINT UNSIGNED NULL,

  -- Denormalized rollups, maintained transactionally on every SKU write.
  -- `available_units` counts PLATFORM stock only (owner_key = 0) — a seller's
  -- private share is not public availability.
  `sku_count`               SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  `available_units`         INT UNSIGNED NOT NULL DEFAULT 0,

  `active`                  TINYINT(1) NOT NULL DEFAULT 1,
  `sort_order`              SMALLINT NOT NULL DEFAULT 0,
  `created_at`              TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`              TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
                              ON UPDATE CURRENT_TIMESTAMP,

  PRIMARY KEY (`id`),

  -- One offer per product per country. This is the constraint that makes
  -- "the country tab" a well-defined thing instead of a GROUP BY.
  UNIQUE KEY `uq_pco_product_country` (`product_id`, `country_id`),

  -- The product page: all countries for one product, in display order.
  -- Also resolves "primary country" without a second query.
  KEY `idx_pco_product_active` (`product_id`, `active`, `sort_order`),

  -- The /country/<code> listing, which used to ride products.country_id.
  -- product_id is trailing so the join back to products is index-only.
  KEY `idx_pco_country_active` (`country_id`, `active`, `sort_order`, `product_id`),

  -- NOT INDEXED on purpose: min/max_trader_price, available_units, sku_count.
  -- They are rewritten on every stock movement and never appear in a WHERE.
  -- Indexing them would be a pure write tax (CLAUDE.md §5: index a column when
  -- it is filtered far more than it is written — these are the inverse).

  CONSTRAINT `fk_pco_product`  FOREIGN KEY (`product_id`)
    REFERENCES `products` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_pco_country` FOREIGN KEY (`country_id`)
    REFERENCES `countries` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `fk_pco_ships_from` FOREIGN KEY (`ships_from_country_id`)
    REFERENCES `countries` (`id`) ON UPDATE CASCADE,

  CONSTRAINT `ck_pco_markup` CHECK (
    `markup_min_bp` IS NULL OR `markup_max_bp` IS NULL
    OR `markup_max_bp` >= `markup_min_bp`
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ═════════════════════════════════════════════════════════════════════════════
-- 3. product_skus — the buyable unit
-- ═════════════════════════════════════════════════════════════════════════════
--
-- VARIETY KEY. `variety_key` is the canonical, lowercased, key-sorted encoding
-- of the option combination:  'color:black|size:m'.  Products with no options
-- use the empty string, so they take the exact same code path — no special case
-- anywhere in the service or the UI.
--
-- The UNIQUE on it is the whole point. Without a canonical key, two admins
-- create "Black" and "black" and you have two SKUs for one combination, no
-- constraint catches it, and the picker cannot map a selection to a SKU without
-- a scan. With it, "does this combination exist?" is an O(1) map lookup over
-- rows already in memory.
--
-- OWNERSHIP / SHARED STOCK (owner decision). A seller taking a share of our
-- stock does NOT get an allocation row pointing at our SKU — he gets his own
-- SKU row for the same combination, with `owner_seller_id` set. Consequences:
--   • public availability  = rows WHERE owner_key = 0        (dropshippers see 40)
--   • that seller's stock  = rows WHERE owner_seller_id = :id (he sees 80)
--   • uneven shares are free: 30 of black-M and 10 of white-L is two rows, no
--     schema pressure at all.
--   • `trader_price` is NULL on those rows — they are proof of stock held, not
--     an offer to anyone. Enforced by ck_sku_price below.
--
-- `owner_key` exists because MySQL treats NULLs as DISTINCT in a UNIQUE index:
-- with `owner_seller_id` alone in the key, unlimited duplicate PLATFORM rows
-- for one combination would be allowed — exactly the case we most need to
-- prevent. `owner_key` is the NULL-collapsed mirror (0 = platform), written by
-- the application and held honest by ck_sku_owner_key. It is a plain column
-- rather than a GENERATED one so Prisma can round-trip the table.
--
-- STOCK. Three numbers, three jobs:
--   `stock`         — real physical units. Admin truth. The order transaction
--                     decrements THIS, with an atomic conditional UPDATE.
--   `virtual_stock` — the number shown publicly. May be deliberately lower or
--                     rounded. Display only — NEVER the basis of a mutation
--                     decision (CLAUDE.md §5.1 hard limit).
--   moving stock to a seller's share is a two-row transfer inside ONE
--   transaction, guarded so it cannot go negative:
--       UPDATE product_skus SET stock = stock - :n
--        WHERE id = :platform_sku AND stock >= :n;   -- affected_rows = 0 → abort
--       UPDATE product_skus SET stock = stock + :n WHERE id = :seller_sku;
--   Two big sellers grabbing the last 10 units in the same millisecond: one
--   wins, one gets zero rows and a clean rejection. No SELECT-then-write, no
--   row lock held across a round trip, no negative stock.
--
CREATE TABLE IF NOT EXISTS `product_skus` (
  `id`                    BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `product_id`            INT UNSIGNED NOT NULL,
  -- Selling country. Always matches an existing product_country_offers row —
  -- enforced by fk_sku_offer against that table's unique key.
  `country_id`            INT UNSIGNED NOT NULL,

  `code`                  VARCHAR(64) NOT NULL,
  `variety_key`           VARCHAR(191) NOT NULL DEFAULT '',
  -- Display snapshot of the resolved labels/hex for this combination, so the
  -- SKU list renders without re-reading and re-parsing products.varieties.
  -- Never queried, never indexed.
  `variety_json`          VARCHAR(512) NULL,

  `owner_seller_id`       BIGINT NULL,
  `owner_key`             BIGINT NOT NULL DEFAULT 0,

  -- REQUIRED for platform rows, NULL for seller-owned rows. See ck_sku_price.
  `trader_price`          DECIMAL(12,2) NULL,
  -- NULL = inherit the offer's ships_from_country_id. Set only when one
  -- variant genuinely ships from somewhere else.
  `ships_from_country_id` INT UNSIGNED NULL,

  `stock`                 INT UNSIGNED NOT NULL DEFAULT 0,
  `virtual_stock`         INT UNSIGNED NOT NULL DEFAULT 0,

  `active`                TINYINT(1) NOT NULL DEFAULT 1,
  `created_at`            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
                            ON UPDATE CURRENT_TIMESTAMP,

  PRIMARY KEY (`id`),

  UNIQUE KEY `uq_sku_code` (`code`),
  -- One SKU per (product, country, combination, owner).
  UNIQUE KEY `uq_sku_combo` (`product_id`, `country_id`, `variety_key`, `owner_key`),

  -- THE hot read: every SKU for one product in one country, platform rows
  -- first. Returns ≤40 rows; the picker's entire combination graph is then
  -- computed IN MEMORY from them. Zero per-combination queries, ever.
  KEY `idx_sku_product_country` (`product_id`, `country_id`, `owner_key`, `active`),

  -- Seller dashboard: "my stock". Sparse — only shared/owned rows.
  KEY `idx_sku_owner` (`owner_seller_id`, `active`, `product_id`),

  -- Needed for the offer FK and for country-wide stock reporting.
  KEY `idx_sku_offer` (`country_id`, `product_id`),

  -- NOT INDEXED on purpose: stock, virtual_stock, trader_price, variety_json.
  -- Written constantly, never filtered on.

  CONSTRAINT `fk_sku_product` FOREIGN KEY (`product_id`)
    REFERENCES `products` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_sku_country` FOREIGN KEY (`country_id`)
    REFERENCES `countries` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `fk_sku_ships_from` FOREIGN KEY (`ships_from_country_id`)
    REFERENCES `countries` (`id`) ON UPDATE CASCADE,
  -- A SKU cannot exist for a (product, country) pair that has no offer. This is
  -- what guarantees the country chips and the SKU list can never disagree.
  CONSTRAINT `fk_sku_offer` FOREIGN KEY (`product_id`, `country_id`)
    REFERENCES `product_country_offers` (`product_id`, `country_id`)
    ON DELETE CASCADE ON UPDATE CASCADE,

  -- A platform SKU MUST be priced; a seller-owned SKU need not be.
  CONSTRAINT `ck_sku_price` CHECK (
    `owner_seller_id` IS NOT NULL OR `trader_price` IS NOT NULL
  ),
  -- Keeps the NULL-collapsed mirror honest so uq_sku_combo cannot be defeated.
  CONSTRAINT `ck_sku_owner_key` CHECK (
    `owner_key` = IFNULL(`owner_seller_id`, 0)
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ═════════════════════════════════════════════════════════════════════════════
-- 4. country_fees — the fee, keyed on DESTINATION only
-- ═════════════════════════════════════════════════════════════════════════════
--
-- This table is the answer to "delivery is fixed per destination country even
-- when the goods ship from a different country — without repeating the same
-- record for every product".
--
-- UAE→KSA and KWT→KSA both pay the KSA fee. One row per country. Six rows
-- today, permanently cache-resident, ZERO repetition per product and zero
-- repetition per lane.
--
-- The two components stay SEPARATE here because internal margin accounting
-- needs them apart. The public API returns only their SUM, as a single number,
-- under one label ("Fulfillment Fee"). The split never leaves the backend —
-- not in the payload, not in a tooltip.
--
-- The markup band lives here too, so "+120% … +170%" is an admin edit per
-- country, not a constant compiled into a React component.
--
CREATE TABLE IF NOT EXISTS `country_fees` (
  `country_id`     INT UNSIGNED NOT NULL,
  `delivery_fee`   DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `callcenter_fee` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  -- Multiplier of landed cost in basis points: 22000 = 220% = "+120%".
  `markup_min_bp`  SMALLINT UNSIGNED NOT NULL DEFAULT 22000,
  `markup_max_bp`  SMALLINT UNSIGNED NOT NULL DEFAULT 27000,
  `active`         TINYINT(1) NOT NULL DEFAULT 1,
  `updated_at`     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
                     ON UPDATE CURRENT_TIMESTAMP,

  PRIMARY KEY (`country_id`),
  -- No secondary index. The table is read whole, once, into cache.
  CONSTRAINT `fk_cfees_country` FOREIGN KEY (`country_id`)
    REFERENCES `countries` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `ck_cfees_markup` CHECK (`markup_max_bp` >= `markup_min_bp`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Append-only audit. Never read on any request path — it exists for the day
-- someone asks "why was this order priced at 22 AED last March".
CREATE TABLE IF NOT EXISTS `country_fee_history` (
  `id`             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `country_id`     INT UNSIGNED NOT NULL,
  `delivery_fee`   DECIMAL(12,2) NOT NULL,
  `callcenter_fee` DECIMAL(12,2) NOT NULL,
  `markup_min_bp`  SMALLINT UNSIGNED NOT NULL,
  `markup_max_bp`  SMALLINT UNSIGNED NOT NULL,
  `changed_by`     BIGINT NULL,
  `changed_at`     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_cfh_country_time` (`country_id`, `changed_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ═════════════════════════════════════════════════════════════════════════════
-- 5. shipping_lanes — Ships From / Dispatch Time / Delivery Time
-- ═════════════════════════════════════════════════════════════════════════════
--
-- These three are properties of the LANE, not of the product. Six countries
-- gives at most 36 rows, loaded once and cached indefinitely. No product row
-- ever stores a duration — this is the whole point.
--
-- Durations are stored as day RANGES (min/max) because that is what the UI
-- shows ("1–3 days"). A single number would force the frontend to invent the
-- range, and every screen would invent it differently.
--
-- "Ships From" needs no column anywhere: it is the name of `from_country_id`.
--
CREATE TABLE IF NOT EXISTS `shipping_lanes` (
  `from_country_id`   INT UNSIGNED NOT NULL,
  `to_country_id`     INT UNSIGNED NOT NULL,
  `dispatch_min_days` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `dispatch_max_days` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `delivery_min_days` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `delivery_max_days` TINYINT UNSIGNED NOT NULL DEFAULT 3,
  `active`            TINYINT(1) NOT NULL DEFAULT 1,
  `updated_at`        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
                        ON UPDATE CURRENT_TIMESTAMP,

  PRIMARY KEY (`from_country_id`, `to_country_id`),
  KEY `idx_lanes_to` (`to_country_id`),
  CONSTRAINT `fk_lane_from` FOREIGN KEY (`from_country_id`)
    REFERENCES `countries` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_lane_to` FOREIGN KEY (`to_country_id`)
    REFERENCES `countries` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `ck_lane_dispatch` CHECK (`dispatch_max_days` >= `dispatch_min_days`),
  CONSTRAINT `ck_lane_delivery` CHECK (`delivery_max_days` >= `delivery_min_days`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ═════════════════════════════════════════════════════════════════════════════
-- 6. BACKFILL — must run BEFORE products.country_id is dropped
-- ═════════════════════════════════════════════════════════════════════════════

-- 6a. One offer per existing product, from its current sourcing country.
--     Destination = source for now: today every product is sold where it is
--     sourced, which is precisely the assumption the old single-column model
--     baked in. Additional destinations are added per product from admin.
INSERT INTO `product_country_offers`
  (`product_id`, `country_id`, `ships_from_country_id`,
   `default_trader_price`, `min_trader_price`, `max_trader_price`,
   `compare_at_price`, `sku_count`, `active`, `sort_order`)
SELECT
  p.`id`, p.`country_id`, p.`country_id`,
  p.`price`, p.`price`, p.`price`,
  p.`compare_at_price`, 1, 1, 0
FROM `products` p
WHERE p.`country_id` IS NOT NULL
ON DUPLICATE KEY UPDATE `product_id` = `product_id`;   -- re-runnable, no-op on retry

-- 6b. One platform SKU per product, with no varieties (variety_key = '').
--     Code is suffixed with the product id so the UNIQUE can never collide on
--     legacy `products.code` values, which are neither unique nor length-bound.
--     `trader_price` falls back to 0.00 rather than NULL because ck_sku_price
--     requires a price on platform rows; a zero here is visibly wrong in admin,
--     which is the correct failure mode for a product that had no price.
INSERT INTO `product_skus`
  (`product_id`, `country_id`, `code`, `variety_key`,
   `owner_seller_id`, `owner_key`, `trader_price`, `stock`, `virtual_stock`, `active`)
SELECT
  p.`id`, p.`country_id`,
  CONCAT(COALESCE(NULLIF(LEFT(p.`code`, 48), ''), 'SKU'), '-', p.`id`),
  '', NULL, 0, COALESCE(p.`price`, 0.00), 0, 0, 1
FROM `products` p
WHERE p.`country_id` IS NOT NULL
ON DUPLICATE KEY UPDATE `product_id` = `product_id`;

-- 6c. A fee row for every country, at zero. Zero is the honest starting value:
--     it makes an unconfigured country obvious in admin instead of silently
--     inheriting somebody else's rate.
INSERT INTO `country_fees` (`country_id`, `delivery_fee`, `callcenter_fee`)
SELECT c.`id`, 0.00, 0.00 FROM `countries` c
ON DUPLICATE KEY UPDATE `country_id` = `country_id`;

-- 6d. Identity lanes (domestic: ships from the country it sells in) for every
--     active country. Cross-border lanes are configured in admin as they open.
INSERT INTO `shipping_lanes`
  (`from_country_id`, `to_country_id`,
   `dispatch_min_days`, `dispatch_max_days`, `delivery_min_days`, `delivery_max_days`)
SELECT c.`id`, c.`id`, 0, 1, 1, 3 FROM `countries` c
ON DUPLICATE KEY UPDATE `from_country_id` = `from_country_id`;


-- ═════════════════════════════════════════════════════════════════════════════
-- 7. DROP products.country_id  ← destructive; backfill above must have run
-- ═════════════════════════════════════════════════════════════════════════════
--
-- Owner decision. A product is a product; where it can be SOLD is a
-- many-to-many fact and now lives in product_country_offers, where it belongs.
--
-- Two dependent indexes go with it. `idx_products_avail_country_sort` served
-- the /country/<code> listing; that query is re-pointed at
-- idx_pco_country_active, which is strictly better because it also carries the
-- price and does not need to touch `products` to filter.
--
-- `countries.products_count` is recomputed in §8 from the offers table.
--
ALTER TABLE `products` DROP FOREIGN KEY `fk_products_country`;
ALTER TABLE `products` DROP INDEX `idx_products_country_id`;
ALTER TABLE `products` DROP INDEX `idx_products_avail_country_sort`;
ALTER TABLE `products` DROP COLUMN `country_id`;


-- ═════════════════════════════════════════════════════════════════════════════
-- 8. Recompute countries.products_count off the new source of truth
-- ═════════════════════════════════════════════════════════════════════════════
UPDATE `countries` co
   SET co.`products_count` = (
         SELECT COUNT(*)
           FROM `product_country_offers` o
           JOIN `products` p ON p.`id` = o.`product_id`
          WHERE o.`country_id` = co.`id`
            AND o.`active` = 1
            AND p.`availability` = 1
       );


-- ═════════════════════════════════════════════════════════════════════════════
-- 9. OPTIONAL — cross-database foreign keys to clickshare_v2.users
-- ═════════════════════════════════════════════════════════════════════════════
--
-- Requested explicitly by the owner: "seller should be a foreign key pointing
-- to table users from database clickshare_v2".
--
-- This IS legal MySQL — InnoDB supports a FK whose parent lives in another
-- schema on the SAME server instance. Two consequences you are buying:
--
--   1. PERMANENT DEPLOYMENT CONSTRAINT. e_global_trading and clickshare_v2 can
--      never be moved to separate database servers while these exist. Today
--      .env points both at one host, so this is free; the day it is not, these
--      two statements must be dropped and the integrity re-implemented in the
--      application layer.
--   2. Prisma still cannot model it. A relation cannot cross datasources, so
--      Prisma sees a plain BIGINT either way. The join is stitched in the
--      resolver, batched via DataLoader, never per-row. The FK buys database
--      integrity, not an ORM relation.
--
-- Type is BIGINT SIGNED to match users.id exactly — InnoDB rejects a FK whose
-- column type differs, including in signedness. (Verified: bigint(20) both
-- sides.)
--
--   3. ⚠ THE SCHEMA NAME BELOW IS ENVIRONMENT-SPECIFIC. Local dev runs the auth
--      database as `clickshare-v2` (HYPHEN — hence the backticks, which are not
--      optional); .env.example ships the production DSN as `clickshare_v2`
--      (underscore). Cross-database FKs cannot be parameterised in SQL, so this
--      name MUST be checked against the target server's `SHOW DATABASES` before
--      this section is run anywhere else. Getting it wrong fails loudly with
--      errno 150 rather than silently, which is the one mercy here.
--
-- If the two schemas ever live apart, delete THIS SECTION ONLY; everything
-- above works unchanged.
--
ALTER TABLE `products`
  ADD CONSTRAINT `fk_products_owner_seller` FOREIGN KEY (`owner_seller_id`)
    REFERENCES `clickshare-v2`.`users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `product_skus`
  ADD CONSTRAINT `fk_sku_owner_seller` FOREIGN KEY (`owner_seller_id`)
    REFERENCES `clickshare-v2`.`users` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
--                                                        ^^^^^^^^
-- RESTRICT, not SET NULL: nulling the owner would silently hand a seller's
-- private stock back to the public pool. Deleting a user who still holds stock
-- must fail loudly and be resolved by transferring the stock first.
