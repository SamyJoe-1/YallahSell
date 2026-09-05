-- 041_landing_pages.sql — Stores → Landing Pages.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHAT THIS IS
-- ═════════════════════════════════════════════════════════════════════════════
-- A seller takes a product out of the catalogue and builds his OWN public
-- selling page for it: his slug, his copy, his price, his ad pixels, his
-- template. He sends paid traffic at it; a guest fills the COD form; an order
-- lands in this system attributed to that page.
--
-- The customer-facing renderer already exists (`products-frontend/src/app/lp`,
-- three templates: card / flyer / editorial). What did not exist is the row
-- behind it — `fetchLandingPage` has been reading `LANDING_FIXTURES` behind an
-- env flag, with a note saying the schema was the one decision still open.
-- This is that decision.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- ONE PAGE = ONE PRODUCT × ONE COUNTRY × ONE MARKET × ONE SELLER
-- ═════════════════════════════════════════════════════════════════════════════
-- Every one of those four is load-bearing and none of them can be deferred to
-- render time:
--
--   PRODUCT   the page's content is seeded from it and stays editable after.
--   COUNTRY   decides the currency, the city list, the dial code and the
--             delivery promise. A page serving "whatever country the visitor
--             is in" would have to re-price itself per request — and the price
--             is the one thing on the page that must be a fact.
--   MARKET    `dropshipping` = platform stock, `wholesale` = the seller's own.
--             Same vocabulary as `product_skus.sale_type` and
--             `integrations.market`, reused rather than re-declared.
--   SELLER    two sellers routinely build a page for the SAME product, and
--             each one's pixels, price and slug are his alone. That is the
--             whole reason `pixels` lives here and not on the product.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHY `pixels` IS A JSON COLUMN AND NOT A TABLE
-- ═════════════════════════════════════════════════════════════════════════════
-- Owner's explicit call, and it holds up: the array is READ WHOLE, WITH THE
-- PAGE, on every public render, and it is never queried BY its contents — no
-- screen asks "which pages use this Meta pixel". A child table would buy a
-- second round trip on the hot path in exchange for a uniqueness rule that the
-- service enforces anyway (one id per platform per page).
--
-- Shape, validated in `landing.pixels.ts` before it is ever written:
--   [{ "platform": "meta", "id": "1234567890" },
--    { "platform": "google_ads", "id": "AW-123456789", "label": "abcDEF" }]
-- `label` is populated for google_ads only (the conversion label); every other
-- platform carries an id alone.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- STATUS IS A REVIEW GATE, NOT A DRAFT STATE
-- ═════════════════════════════════════════════════════════════════════════════
-- pending → approved → (edited, or sent back) → pending. `rejected` is terminal
-- until the seller edits. There is deliberately NO `draft`: the wizard requires
-- each step to be complete before the next, so a row exists only once there is
-- a whole page to look at. A half-filled row would be a second, weaker
-- definition of "a landing page" that every read would then have to exclude.
--
-- PUBLIC ⇔ status = 'approved' AND deleted_at IS NULL. One predicate, served by
-- `uq_lp_slug` and re-checked in the resolver; there is no second way to be
-- live.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHAT IS NOT STORED HERE, ON PURPOSE
-- ═════════════════════════════════════════════════════════════════════════════
-- `cities`, `phoneCodes` and `defaultPhoneCode` are in the public payload but
-- not in this table. They are FUNCTIONS of `country_id` (`cities`,
-- `countries.phone_code`) and copying them onto every page would mean a new
-- city never appears on a page built before it existed. Derived per render from
-- the reference-tier cache, which is a Redis GET, not a query.
--
-- Nor is the seller's account name: `merchant_name` and `merchant_mark` ARE
-- stored, because they are page CONTENT the seller edits (he sells under a
-- brand, not under his account name), not a mirror of `users.name`.

-- ═════════════════════════════════════════════════════════════════════════════
-- 1. THE PAGE
-- ═════════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS `landing_pages` (
  -- Seven digits, minted like `integrations.id` (random, retried on collision).
  -- Short because it is carried in the public order payload and read back in
  -- support chat; NOT sequential, because a sequential id on a public page
  -- publishes how many pages the platform has and invites walking the
  -- neighbours.
  `id`                CHAR(7)         NOT NULL,

  -- ── Ownership and scope ───────────────────────────────────────────────────

  -- WHOSE PAGE THIS IS. Soft reference to `users(id)` — no FK, same reasoning
  -- as `product_skus.owner_seller_id`: the two Prisma clients keep separate
  -- pools and users are resolved by the batched DataLoader in the resolver.
  -- On an admin-built page this is still the MERCHANT, never the admin.
  `merchant_id`       BIGINT UNSIGNED NOT NULL,

  -- The stock pool the page's orders may draw from, mirroring
  -- `orders.merchant_key` and `product_skus.merchant_key`: 0 = platform stock,
  -- otherwise this merchant's own wholesale rows. DERIVED from `market`, never
  -- accepted from a caller, and `ck_lp_merchant_key` re-derives it here so a
  -- service bug is a rejected INSERT rather than a page that sells another
  -- merchant's goods.
  `merchant_key`      BIGINT          NOT NULL,

  -- Who actually built it — the admin on an admin-built page. Audit only.
  `created_by`        BIGINT UNSIGNED NOT NULL,

  `market`            ENUM('dropshipping','wholesale') NOT NULL DEFAULT 'dropshipping',
  `product_id`        INT UNSIGNED    NOT NULL,
  `country_id`        INT UNSIGNED    NOT NULL,

  -- Required on `wholesale`, refused on `dropshipping` — exactly the rule
  -- `orderShape()` applies when the page's order is created. Pinned at build
  -- time rather than resolved at submit time so a profile change tomorrow
  -- cannot silently re-price a page that is already running ads.
  `fee_profile_id`    INT UNSIGNED    NULL,

  -- ── Identity on the public web ────────────────────────────────────────────

  -- The whole URL: `/lp/<slug>`. GLOBALLY unique among live rows (see
  -- `uq_lp_slug`), because the URL space is global — scoping it per merchant
  -- would make the route ambiguous and there is no second segment to
  -- disambiguate with.
  `slug`              VARCHAR(160)    NOT NULL,

  -- Which React tree renders it. NOT a palette swap of one layout — see
  -- `LandingTemplate` in products-frontend/src/lib/landing.ts.
  `template`          ENUM('card','flyer','editorial') NOT NULL DEFAULT 'card',

  -- The language of the OFFER, not of the visitor: the ad was written in it and
  -- the confirmation call will be conducted in it. There is no `/ar/lp/...`
  -- mirror and there must not be one.
  `locale`            ENUM('ar','en') NOT NULL DEFAULT 'ar',

  `status`            ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',

  -- ── Content ───────────────────────────────────────────────────────────────
  -- Seeded from the product, editable after, and NONE of it is read back into
  -- the catalogue. A seller rewriting his own headline must not touch the
  -- product 400 other sellers are also selling.

  `title`             VARCHAR(200)    NOT NULL,
  `badge`             VARCHAR(60)     NULL,
  `merchant_name`     VARCHAR(120)    NOT NULL,
  -- One or two characters for the mark. Never an uploaded logo: this renders in
  -- the LCP region and a second image request there costs more than it earns.
  `merchant_mark`     VARCHAR(4)      NOT NULL,

  -- Ten resolved colours (five roles × light/dark). BOTH schemes are stored
  -- rather than derived, because a brand hue picked against white is routinely
  -- unreadable on a dark ground and the page renders in the VISITOR's scheme.
  `theme`             JSON            NOT NULL,

  -- Ordered. Index 0 is the LCP image. Each entry carries intrinsic width and
  -- height so the gallery never reflows on load.
  `images`            JSON            NOT NULL,

  `trust`             JSON            NOT NULL,
  `payments`          JSON            NOT NULL,
  `details`           JSON            NOT NULL,
  `reviews`           JSON            NULL,
  -- Read only when `template` = 'editorial'; NULL for the other two.
  `editorial`         JSON            NULL,

  -- Which optional blocks render, and in what order. Note what a seller CANNOT
  -- switch off: the form, the price and the payment method have no flag here,
  -- deliberately. A block a merchant can delete is a block that will eventually
  -- be deleted by accident on a page we are serving traffic to.
  `flags`             JSON            NOT NULL,

  -- Sparse overrides for otherwise-translated chrome ("Order now"). NULL is the
  -- normal case: the seller writes content, we translate the furniture.
  `copy_overrides`    JSON            NULL,

  `footer_html`       VARCHAR(2000)   NOT NULL DEFAULT '',

  -- NULL = no countdown, whatever `flags.urgency` says. A countdown with no end
  -- is the classic landing-page lie and this column is how it stays impossible.
  `offer_ends_at`     TIMESTAMP       NULL DEFAULT NULL,
  `free_shipping`     TINYINT(1)      NOT NULL DEFAULT 1,

  -- The seller's own ad-platform ids. See the header for the shape.
  `pixels`            JSON            NOT NULL,

  -- ── Review workflow ───────────────────────────────────────────────────────

  `submitted_at`      TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `reviewed_by`       BIGINT UNSIGNED NULL,
  `reviewed_at`       TIMESTAMP       NULL DEFAULT NULL,
  -- Shown to the seller. A rejection with no reason is a support ticket, so
  -- `ck_lp_rejected` makes one impossible to store.
  `rejection_reason`  VARCHAR(500)    NULL,
  -- First time it went live. Kept across a send-back so "has this ever been
  -- public?" survives a re-review — which is what decides whether the slug has
  -- already been indexed and spent ad money.
  `published_at`      TIMESTAMP       NULL DEFAULT NULL,

  -- ── Denormalized counters ─────────────────────────────────────────────────
  -- "Has this page ever sold anything?" is the first question asked of it, and
  -- it must not become a COUNT over `orders` once that table is large. Moved
  -- with `increment`, never read-then-write.
  `orders_count`      INT UNSIGNED    NOT NULL DEFAULT 0,
  `last_order_at`     TIMESTAMP       NULL DEFAULT NULL,

  `created_at`        TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`        TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  -- ── Soft delete (008) ─────────────────────────────────────────────────────
  `deleted_at`        TIMESTAMP       NULL DEFAULT NULL,
  `deleted_by`        BIGINT          NULL,
  `deleted_batch`     CHAR(36)        NULL,
  -- '' while live, the row's own id once deleted — the same trick as
  -- `integrations.deleted_key`, and here it is what lets an archived page
  -- release its slug. Without it, archiving `/lp/summer-offer` would keep that
  -- URL reserved forever, and a restore of a since-recreated slug would
  -- silently duplicate instead of failing loudly.
  `deleted_key`       VARCHAR(7) GENERATED ALWAYS AS
                        (if(`deleted_at` is null, '', `id`)) STORED,

  PRIMARY KEY (`id`),

  -- THE PUBLIC LOOKUP, and the reason it is a UNIQUE and not a plain index:
  -- `/lp/<slug>` must resolve to exactly one row, and two live pages on one
  -- slug is a race between two sellers' ad campaigns.
  UNIQUE KEY `uq_lp_slug` (`slug`, `deleted_key`),

  -- The seller's own list, newest first: equality on owner, the live filter,
  -- then the sort — so the common page load never sorts a result set.
  KEY `idx_lp_owner` (`merchant_id`, `deleted_at`, `created_at`),
  -- The review queue. Same shape, keyed on what an admin actually filters by.
  KEY `idx_lp_status` (`status`, `deleted_at`, `created_at`),
  KEY `idx_lp_product` (`product_id`, `deleted_at`),
  KEY `idx_lp_country` (`country_id`, `deleted_at`),
  KEY `idx_lp_profile` (`fee_profile_id`),
  KEY `idx_lp_deleted` (`deleted_at`),
  KEY `idx_lp_batch` (`deleted_batch`),

  CONSTRAINT `fk_lp_product`  FOREIGN KEY (`product_id`) REFERENCES `products` (`id`)
    ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `fk_lp_country`  FOREIGN KEY (`country_id`) REFERENCES `countries` (`id`)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  -- SET NULL, matching `fk_int_profile`: losing the price list must not delete
  -- the seller's page. The service refuses to APPROVE a wholesale page whose
  -- profile has gone, which is where that failure belongs.
  CONSTRAINT `fk_lp_profile`  FOREIGN KEY (`fee_profile_id`) REFERENCES `profile_fees` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE,

  -- The pool is derived, and the database says so too. Mirrors
  -- `ck_orders_merchant_key`.
  CONSTRAINT `ck_lp_merchant_key` CHECK (
    (`market` = 'dropshipping' AND `merchant_key` = 0) OR
    (`market` = 'wholesale'    AND `merchant_key` = `merchant_id`)
  ),
  -- A drop-shipping order is billed by us and cannot carry a fee profile
  -- (`ck_orders_dropship`). A page that pinned one would build an order the
  -- intake layer then refuses.
  --
  -- NOT a CHECK constraint: MySQL (errno 3823) refuses to let a column that
  -- participates in a CHECK also be the target of a FK referential action
  -- (`fk_lp_profile` is ON DELETE SET NULL / ON UPDATE CASCADE) — a purely
  -- syntactic rule, enforced even though SET NULL can only ever fire here on a
  -- `wholesale` row (a `dropshipping` row never has `fee_profile_id` set in
  -- the first place) and so could never actually violate this rule. MariaDB
  -- does not enforce it, which is why this passed on localhost and broke on
  -- production's real MySQL. Enforced instead in `LandingService` — see
  -- `resolveFeeProfile()` in `backend/src/landing/landing.service.ts`.
  --
  -- The slug is a URL segment, and this column is concatenated into a public
  -- URL — so the characters that would break routing are refused by the
  -- database, not only by the DTO.
  --
  -- WHY NOT `REGEXP_LIKE`: MySQL refuses it in a CHECK clause (error 1901) —
  -- CHECK admits only deterministic, built-in-safe expressions, and the regex
  -- engine is not on that list. `LIKE` is, so the pattern
  -- `^[a-z0-9][a-z0-9-]*[a-z0-9]$` is expressed as its component rules below.
  -- The full regex still runs in `landing.slug.ts` before any write; this is
  -- the floor under it, which is exactly the role a CHECK plays everywhere else
  -- in this schema.
  --
  -- `\%` and `\_` are LIKE's own wildcards escaped to their literal selves —
  -- without the backslashes those two clauses would read "contains anything",
  -- which is never false, and the constraint would silently pass everything.
  CONSTRAINT `ck_lp_slug` CHECK (
    CHAR_LENGTH(`slug`) BETWEEN 1 AND 160
    AND `slug` = LOWER(`slug`)
    AND LEFT(`slug`, 1) <> '-'
    AND RIGHT(`slug`, 1) <> '-'
    AND `slug` NOT LIKE '%/%'
    AND `slug` NOT LIKE '%\%%'
    AND `slug` NOT LIKE '%\_%'
    AND `slug` NOT LIKE '% %'
    AND `slug` NOT LIKE '%?%'
    AND `slug` NOT LIKE '%#%'
    AND `slug` NOT LIKE '%&%'
    AND `slug` NOT LIKE '%=%'
    AND `slug` NOT LIKE '%+%'
    AND `slug` NOT LIKE '%.%'
    AND `slug` NOT LIKE '%:%'
    AND `slug` NOT LIKE '%@%'
    AND `slug` NOT LIKE '%<%'
    AND `slug` NOT LIKE '%>%'
    AND `slug` NOT LIKE '%"%'
    AND `slug` NOT LIKE '%''%'
  ),
  CONSTRAINT `ck_lp_rejected` CHECK (
    `status` <> 'rejected' OR `rejection_reason` IS NOT NULL
  ),
  CONSTRAINT `ck_lp_mark` CHECK (CHAR_LENGTH(`merchant_mark`) BETWEEN 1 AND 2)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ═════════════════════════════════════════════════════════════════════════════
-- 2. WHAT THE PAGE SELLS, AND FOR HOW MUCH
-- ═════════════════════════════════════════════════════════════════════════════
--
-- One row per buyable SKU on the page, WITH THE SELLING PRICE ON THE ROW.
--
-- WHY THE PRICE IS HERE AND NOT IN `product_sell_prices`
-- ------------------------------------------------------
-- `product_sell_prices` (035) answers "what does this merchant sell this SKU
-- for", one row per (merchant, sku). A landing page needs a DIFFERENT answer:
-- the same merchant routinely runs two pages on one SKU at two prices — a
-- cold-traffic page at 249 and a retargeting page at 199 — and that is the
-- normal case, not an edge one. Pointing both at one shared price would make
-- editing either page silently re-price the other, mid-campaign.
--
-- It also makes the public read a single index range on this table rather than
-- a join into a merchant-scoped price list that a guest has no business being
-- near.
--
-- THE TWO COMPOSITE FKs ARE THE WHOLE SAFETY MODEL
-- ------------------------------------------------
-- `merchant_key` and `country_id` are denormalized from the SKU for one reason:
-- they let the pair of composite FKs below make two rules STRUCTURAL rather
-- than merely validated —
--
--   SAME POOL     `fk_lpsku_pool` rides `uq_sku_id_merchant`. A drop-shipping
--                 page (merchant_key 0) physically cannot list a merchant's
--                 private wholesale SKU, and a wholesale page cannot list
--                 another merchant's.
--   SAME COUNTRY  `fk_lpsku_country` rides `uq_sku_id_country`. A page selling
--                 into SA cannot carry an AE SKU, so the price the visitor sees
--                 and the currency it is quoted in can never disagree.
--
-- Both are copied from the SKU at write time and both are immutable on the SKU
-- (country is half of `uq_sku_combo`; the pool is half of `uq_sku_code_scope`),
-- so neither copy has an update path to drift through. Same construction as
-- `sku_cross_sell` (036).
--
-- NO SURROGATE ID: the pair (page, sku) IS the identity, and an autoincrement
-- would buy a second unique index over the same two columns, paid for on every
-- write.

CREATE TABLE IF NOT EXISTS `landing_page_skus` (
  `landing_page_id`  CHAR(7)         NOT NULL,
  `sku_id`           BIGINT UNSIGNED NOT NULL,

  -- Denormalized from the SKU. See the header — these are not convenience
  -- copies, they are the two composite FKs' left-hand sides.
  `merchant_key`     BIGINT          NOT NULL,
  `country_id`       INT UNSIGNED    NOT NULL,

  -- WHAT THE CUSTOMER PAYS, in the country's currency. NOT NULL: a landing page
  -- SKU with no price is not a cheaper offer, it is the absence of a row. The
  -- seller sets it in step 4 of the wizard — seeded from the suggested band
  -- where one exists, typed by hand where it does not (services, where the
  -- platform publishes no price at all).
  `price`            DECIMAL(12,2)   NOT NULL,

  -- The struck-through "was" price. Must be ABOVE `price` or absent —
  -- `ck_lpsku_compare` — because a compare-at below the price renders as a
  -- discount in the wrong direction and is the single most common way a
  -- landing page publishes a lie.
  `compare_at_price` DECIMAL(12,2)   NULL,

  -- Which gallery image this variety switches to. An index into
  -- `landing_pages.images`, not a URL: the images are ordered content the
  -- seller reorders, and a URL copy here would go stale the first time he did.
  `image_index`      SMALLINT UNSIGNED NULL,

  `sort_order`       SMALLINT        NOT NULL DEFAULT 0,
  `created_at`       TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,

  PRIMARY KEY (`landing_page_id`, `sku_id`),

  -- "Which pages sell this SKU" — read when a SKU is deactivated, to tell the
  -- sellers running ads at it.
  KEY `idx_lpsku_sku` (`sku_id`),
  KEY `idx_lpsku_pool` (`sku_id`, `merchant_key`),
  KEY `idx_lpsku_country` (`sku_id`, `country_id`),

  CONSTRAINT `fk_lpsku_page` FOREIGN KEY (`landing_page_id`)
    REFERENCES `landing_pages` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `fk_lpsku_pool` FOREIGN KEY (`sku_id`, `merchant_key`)
    REFERENCES `product_skus` (`id`, `merchant_key`) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `fk_lpsku_country` FOREIGN KEY (`sku_id`, `country_id`)
    REFERENCES `product_skus` (`id`, `country_id`) ON DELETE CASCADE ON UPDATE RESTRICT,

  CONSTRAINT `ck_lpsku_price` CHECK (`price` > 0),
  CONSTRAINT `ck_lpsku_compare` CHECK (
    `compare_at_price` IS NULL OR `compare_at_price` > `price`
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ═════════════════════════════════════════════════════════════════════════════
-- 3. IDEMPOTENCY FOR THE PUBLIC ORDER FORM
-- ═════════════════════════════════════════════════════════════════════════════
--
-- The submitter is a stranger on a phone, on a flaky connection, tapping a
-- button whose response they cannot see. Without a key held stable across
-- retries, one buyer produces three orders and a call-centre agent phones them
-- three times.
--
-- WHY A TABLE AND NOT REDIS
-- -------------------------
-- Doctrine §5.1's hard limit: the cache is never the source of truth for a
-- MUTATION decision. "Have I already created this order?" is exactly that
-- decision, and answering it from a key that may have been evicted, or that a
-- Redis restart dropped, creates the duplicate the mechanism exists to prevent.
-- Redis is not in this path at all.
--
-- HOW IT WORKS
-- ------------
-- The key is CLAIMED first, in its own tiny transaction: INSERT with
-- `order_id` NULL. A duplicate submit hits `PRIMARY` and gets a 1062, which is
-- the answer — either the claim already carries an order (return it, marked
-- `duplicate`) or the first request is still in flight (retry briefly, then
-- fail rather than double-book). Once the order commits, the claim is stamped
-- with its id. A claim whose order never committed is swept: it is 60 bytes
-- and it means "this submission failed", so a genuine retry SHOULD be allowed
-- through.
--
-- `idx_lpkey_created` is the sweep's index, and the only reason to have one.

CREATE TABLE IF NOT EXISTS `landing_order_keys` (
  -- Client-generated, minted once per form instance — never per submit.
  `idempotency_key`  CHAR(36)        NOT NULL,
  `landing_page_id`  CHAR(7)         NOT NULL,
  -- NULL while the order is still being written. See the header.
  `order_id`         BIGINT UNSIGNED NULL,
  `order_reference`  VARCHAR(20)     NULL,
  `created_at`       TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,

  PRIMARY KEY (`idempotency_key`),
  KEY `idx_lpkey_created` (`created_at`),
  KEY `idx_lpkey_page` (`landing_page_id`, `created_at`),

  CONSTRAINT `fk_lpkey_page` FOREIGN KEY (`landing_page_id`)
    REFERENCES `landing_pages` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ═════════════════════════════════════════════════════════════════════════════
-- 4. ATTRIBUTION ON THE ORDER
-- ═════════════════════════════════════════════════════════════════════════════
--
-- `orders.integration_id` already answers "which external storefront delivered
-- this lead". A landing page is a THIRD door (form, importer, webhook — now
-- four), and reusing `integration_id` for it would make that column mean two
-- different kinds of thing and break every join that reads it.
--
-- Nullable, indexed, SET NULL on delete: an archived page must not take its
-- sold orders with it, and "which orders came from this page" is the question
-- the seller's own reporting is built on.
--
-- IF THIS RE-RUNS: MySQL has no ADD COLUMN IF NOT EXISTS, so the migration
-- runner's checksum tracking is what makes this safe to have exactly once.

ALTER TABLE `orders`
  ADD COLUMN `landing_page_id` CHAR(7) NULL DEFAULT NULL AFTER `integration_id`,
  ADD KEY `idx_orders_landing` (`landing_page_id`, `created_at`),
  ADD CONSTRAINT `fk_orders_landing` FOREIGN KEY (`landing_page_id`)
    REFERENCES `landing_pages` (`id`) ON DELETE SET NULL ON UPDATE RESTRICT;
