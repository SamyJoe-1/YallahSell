-- 083_landing_marketer_kit.sql — what a seller moving off Shopify / Salla /
-- EasyOrders expects to find on day one, and the merchant STORE that turns his
-- landing pages into a shop.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- 1. QUANTITY OFFERS, CONTACT, THANK-YOU, STORE LISTING  (landing_pages)
-- ═════════════════════════════════════════════════════════════════════════════
-- `offers` — the "1 for 199 · 2 for 349 · 3 for 449" ladder that every COD
-- form app (EasySell, Releasit, EasyOrders) puts above the submit button. It is
-- the single biggest average-order-value lever in COD and the page had none.
--   [{ "qty": 2, "total": "349.00", "label": "Most popular" }, …]
-- `total` is the WHOLE bundle price, because that is the number the seller
-- writes in his ad. That only has one meaning when every variety on the page
-- costs the same, so `LandingService` refuses offers on a page whose SKUs are
-- priced differently — rather than inventing a per-variety scaling rule the
-- seller never agreed to. Read whole with the page, never queried by contents:
-- JSON for the same reason as `pixels` (041).
--
-- `whatsapp` — digits only, international, no '+'. A floating "chat with us"
-- button and the thank-you page's contact line. COD buyers in the region ask
-- before they buy; a page with no way to ask loses them.
--
-- `thank_you_message` — shown on `/lp/<slug>/thanks` after an accepted order.
-- NULL = the translated default.
--
-- `store_visible` / `store_sort` — whether, and where, this page appears on its
-- seller's store (section 4). Default visible: a seller who opens a store
-- expects his live pages on it without a second chore.
ALTER TABLE `landing_pages`
  ADD COLUMN `offers`            JSON          NULL AFTER `free_shipping`,
  ADD COLUMN `whatsapp`          VARCHAR(20)   NULL AFTER `offers`,
  ADD COLUMN `thank_you_message` VARCHAR(500)  NULL AFTER `whatsapp`,
  ADD COLUMN `store_visible`     TINYINT(1)    NOT NULL DEFAULT 1 AFTER `thank_you_message`,
  ADD COLUMN `store_sort`        SMALLINT      NOT NULL DEFAULT 0 AFTER `store_visible`,
  -- The store's grid: "this seller's live, listed pages, in his order". Equality
  -- on owner + the live predicate, then the sort — never a filesort.
  ADD KEY `idx_lp_store` (`merchant_id`, `status`, `deleted_at`, `store_visible`, `store_sort`);

-- ═════════════════════════════════════════════════════════════════════════════
-- 2. ABANDONED CHECKOUTS  (landing_leads)
-- ═════════════════════════════════════════════════════════════════════════════
-- A visitor who typed a valid phone number and left without pressing the
-- button. Shopify calls it an abandoned checkout, the COD apps call it an
-- abandoned order; either way it is the cheapest lead a seller will ever get —
-- he already paid for the click — and today it vanishes.
--
-- KEYED BY THE FORM'S IDEMPOTENCY KEY (`session_key`). The order form already
-- mints one UUID per form instance; reusing it as the lead's identity means:
--   • re-typing the address upserts ONE row, never one per keystroke;
--   • when the same form then places the order, the lead is found by that key
--     and flipped to `converted` in the same request — no fuzzy phone matching,
--     no "abandoned" lead for a customer who actually bought.
--
-- NOT the order table: a lead is not an order. It has no status machine, no
-- money, no stock — and writing half-orders into `orders` would put junk in
-- every report and every call-center queue in the system.
CREATE TABLE IF NOT EXISTS `landing_leads` (
  `id`               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `session_key`      CHAR(36)        NOT NULL,
  `landing_page_id`  CHAR(7)         NOT NULL,
  -- Denormalized from the page: the seller's lead list is THE read, and it must
  -- not join through landing_pages to find out whose a lead is.
  `merchant_id`      BIGINT UNSIGNED NOT NULL,
  `full_name`        VARCHAR(120)    NULL,
  `phone_code`       VARCHAR(6)      NOT NULL,
  `phone`            VARCHAR(32)     NOT NULL,
  `city`             VARCHAR(120)    NULL,
  `address`          VARCHAR(500)    NULL,
  `sku_id`           BIGINT UNSIGNED NULL,
  `quantity`         SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  `utm`              JSON            NULL,
  `status`           ENUM('open','converted','dismissed') NOT NULL DEFAULT 'open',
  `order_id`         BIGINT UNSIGNED NULL,
  `created_at`       TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`       TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_lead_session` (`session_key`),
  -- The seller's list: his, by status, newest first.
  KEY `idx_lead_owner` (`merchant_id`, `status`, `created_at`),
  -- Staff's cross-seller list.
  KEY `idx_lead_status` (`status`, `created_at`),
  KEY `idx_lead_page` (`landing_page_id`, `created_at`),
  CONSTRAINT `fk_lead_page` FOREIGN KEY (`landing_page_id`)
    REFERENCES `landing_pages` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `ck_lead_converted` CHECK (`status` <> 'converted' OR `order_id` IS NOT NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ═════════════════════════════════════════════════════════════════════════════
-- 3. PER-PAGE DAILY FUNNEL  (landing_page_stats)
-- ═════════════════════════════════════════════════════════════════════════════
-- Views → leads → orders → revenue, per page per UTC day. The number a seller
-- moving off Shopify asks for first is "what is this page converting at", and
-- `orders_count` alone cannot answer it.
--
-- One row per (page, day), written ONLY by additive upserts
-- (`INSERT … ON DUPLICATE KEY UPDATE views = views + VALUES(views)`), which
-- commute: N API instances flush concurrently with no lock and no lost update.
-- Views are aggregated in process and flushed every few seconds (same pipeline
-- as the blog's first-party analytics) — a 100k-visit ad day is a few hundred
-- upserts, not 100k.
CREATE TABLE IF NOT EXISTS `landing_page_stats` (
  `landing_page_id`  CHAR(7)         NOT NULL,
  `day`              DATE            NOT NULL,
  `views`            INT UNSIGNED    NOT NULL DEFAULT 0,
  `leads`            INT UNSIGNED    NOT NULL DEFAULT 0,
  `orders`           INT UNSIGNED    NOT NULL DEFAULT 0,
  `revenue`          DECIMAL(14,2)   NOT NULL DEFAULT 0,
  PRIMARY KEY (`landing_page_id`, `day`),
  KEY `idx_lps_day` (`day`),
  CONSTRAINT `fk_lps_page` FOREIGN KEY (`landing_page_id`)
    REFERENCES `landing_pages` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ═════════════════════════════════════════════════════════════════════════════
-- 4. THE MERCHANT STORE  (merchant_stores)
-- ═════════════════════════════════════════════════════════════════════════════
-- One storefront per seller at `/s/<slug>`: his brand, a hero, and every one of
-- his live landing pages as a product card. Each card opens that landing page —
-- the landing page IS the product page, with its own price, offers and form, so
-- there is no second checkout to drift out of sync with the first.
--
-- ONE PER MERCHANT (`uq_store_merchant`): a seller with two brands builds two
-- sets of landing pages, not two stores — that can be lifted later by dropping
-- one unique key, nothing else here depends on it.
--
-- The slug is GLOBAL (one URL space under /s/). No soft delete: a store is
-- switched off (`active` = 0), never archived — its slug stays reserved so a
-- link a customer bookmarked never starts pointing at somebody else's shop.
--
-- NO REVIEW QUEUE, deliberately: a store holds no offer of its own — only a
-- name, a tagline and the seller's already-APPROVED pages. Staff still hold a
-- kill switch (`active`).
CREATE TABLE IF NOT EXISTS `merchant_stores` (
  `id`               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `merchant_id`      BIGINT UNSIGNED NOT NULL,
  `slug`             VARCHAR(60)     NOT NULL,
  `name`             VARCHAR(120)    NOT NULL,
  `mark`             VARCHAR(4)      NOT NULL,
  `tagline`          VARCHAR(200)    NULL,
  `about`            VARCHAR(2000)   NULL,
  `logo_url`         VARCHAR(500)    NULL,
  `banner_url`       VARCHAR(500)    NULL,
  `brand_color`      CHAR(7)         NOT NULL DEFAULT '#0f766e',
  `locale`           ENUM('ar','en') NOT NULL DEFAULT 'ar',
  `whatsapp`         VARCHAR(20)     NULL,
  `active`           TINYINT(1)      NOT NULL DEFAULT 1,
  `created_at`       TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`       TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_store_slug` (`slug`),
  UNIQUE KEY `uq_store_merchant` (`merchant_id`),
  CONSTRAINT `ck_store_slug` CHECK (
    CHAR_LENGTH(`slug`) BETWEEN 3 AND 60
    AND `slug` = LOWER(`slug`)
    AND LEFT(`slug`, 1) <> '-'
    AND RIGHT(`slug`, 1) <> '-'
    AND `slug` NOT LIKE '%/%'
    AND `slug` NOT LIKE '% %'
    AND `slug` NOT LIKE '%.%'
    AND `slug` NOT LIKE '%?%'
    AND `slug` NOT LIKE '%#%'
  ),
  CONSTRAINT `ck_store_mark` CHECK (CHAR_LENGTH(`mark`) BETWEEN 1 AND 2)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
