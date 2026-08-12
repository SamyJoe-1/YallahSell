-- 015_integrations.sql — Stores → Integrations.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHAT THIS IS
-- ═════════════════════════════════════════════════════════════════════════════
--
--     A merchant connects an EXTERNAL storefront to us, and orders placed
--     there arrive here as leads. Four ways in:
--
--       shopify      — inbound webhook, HMAC-signed by Shopify
--       easy-order   — inbound webhook, secret-in-URL only
--       custom       — inbound webhook against HIS key names, not ours
--       google-sheet — OAuth2 pull; we read his sheet, nothing is pushed to us
--
-- Ported from the old Laravel app (`integrations` + `shopify` + `easy_order` +
-- `custom_platforms` + `google_sheets`), with four changes that are the whole
-- point of the rewrite. They are listed here because each one is a bug the old
-- schema could not express its way out of:
--
--   1. COUNTRY AND MARKET ARE ON THE INTEGRATION. The old webhook guessed the
--      country from whichever SKU happened to match first
--      (`$country_id = $skuData['country_id']` inside the loop, last write
--      wins) and fell back to a hardcoded `150`. A lead's country is now a
--      property of the connection, decided once, at setup.
--
--   2. THE PRODUCT SCOPE IS EXPLICIT. The old code accepted any SKU the
--      company had a profile for — so one webhook could create leads against
--      products that connection was never meant to sell. See
--      `integration_products`.
--
--   3. THE WEBHOOK URL IS NOT THE IDENTIFIER. The old `slug` was both the
--      lookup key and the credential, stored in plaintext, and a leak could
--      only be fixed by deleting the platform row. See `secret_hash`.
--
--   4. UNIQUENESS IS ENFORCED BY THE DATABASE. See `uq_int_combo`.
--
-- ─────────────────────────────────────────────────────────────────────────────
-- SHAPE: ONE-TO-MANY, NOT MANY-TO-MANY
-- ─────────────────────────────────────────────────────────────────────────────
-- An integration points at exactly ONE platform row; a platform row may back
-- MANY integrations. That is a plain FK on `integrations`, not a pivot: one
-- Shopify store selling into SA drop-shipping and into AE wholesale is one
-- `integration_shopify` row and two `integrations` rows.
--
-- A pivot table would hold exactly one row per integration forever — a join
-- bought on the webhook hot path in exchange for nothing.
--
-- The genuinely many-valued relation is the PRODUCT SCOPE, and that is the
-- table that actually exists (`integration_products`).
--
-- ─────────────────────────────────────────────────────────────────────────────
-- WHY FOUR NULLABLE FKs AND NOT A POLYMORPHIC (target_type, target_id)
-- ─────────────────────────────────────────────────────────────────────────────
-- Polymorphic pairs cannot carry a foreign key, which means nothing stops a
-- `custom` integration pointing at a deleted Shopify row. Four nullable
-- columns cost 16 bytes and buy real referential integrity plus
-- `ck_int_target`, which makes "type says shopify but shopify_id is NULL"
-- unstorable rather than merely unlikely.

-- ═════════════════════════════════════════════════════════════════════════════
-- 1. THE PLATFORM TABLES
-- ═════════════════════════════════════════════════════════════════════════════
--
-- ENCRYPTED COLUMNS ARE VARBINARY, NOT TEXT. Access tokens, refresh tokens and
-- app secrets are AES-256-GCM sealed by `SecretBox` (src/common/crypto) before
-- they reach the driver, so a dump of this database yields ciphertext. The old
-- app stored Google refresh tokens as plaintext `text` — a refresh token is a
-- permanent credential to somebody's Drive, and one leaked backup was the whole
-- exposure.

CREATE TABLE IF NOT EXISTS `integration_shopify` (
  `id`              int unsigned NOT NULL AUTO_INCREMENT,

  -- The merchant this store belongs to. Soft reference to `users(id)`: real FK
  -- deliberately omitted for the same reason as `product_skus.owner_seller_id`
  -- — the two Prisma clients keep separate pools and resolve users through the
  -- batched DataLoader in the resolver layer.
  `user_id`         bigint unsigned NOT NULL,

  -- What the merchant calls it. Free text, shown in the picker.
  `store_name`      varchar(160) NOT NULL,
  `storefront_url`  varchar(512) DEFAULT NULL,

  -- THE DEDUPLICATION KEY, and the reason Test Connection exists.
  --
  -- Captured from the platform itself, never typed by the merchant: either from
  -- `GET /admin/api/*/shop.json` (token mode) or from the `X-Shopify-Shop-Domain`
  -- header on the first inbound webhook (passive mode). Because it is
  -- platform-asserted it can be trusted as an identity, which is what makes the
  -- UNIQUE below meaningful — a merchant cannot claim a store by typing its name.
  --
  -- NULL until verified. MySQL treats NULLs as distinct in a UNIQUE index, so
  -- any number of unverified rows may coexist and exactly one may ever hold a
  -- given domain. That is precisely the rule wanted, for free.
  `shop_domain`     varchar(255) DEFAULT NULL,

  -- Shopify Admin API access token — enables the instant Test Connection.
  -- NULL in passive mode.
  `admin_token_enc` varbinary(1024) DEFAULT NULL,

  -- The app's shared secret, used to verify `X-Shopify-Hmac-Sha256`. Without
  -- it a leaked webhook URL is sufficient to forge orders; with it, forging one
  -- requires this value too.
  `api_secret_enc`  varbinary(1024) DEFAULT NULL,

  `created_at`      timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`      timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_shopify_domain` (`shop_domain`),
  KEY `idx_shopify_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- EasyOrder. Same shape minus the API credentials: it publishes no admin API
-- we can call, so verification is PASSIVE ONLY — the row stays unverified until
-- the first webhook arrives.
--
-- `shop_domain` is nullable and NOT yet populated by any code path: the old
-- controller read no store identifier out of the EasyOrder payload and there is
-- no published schema for one. The column exists so that adding the extractor
-- later is a one-line service change and not a migration; until then EasyOrder
-- has no duplicate-store detection, and that is a known gap rather than an
-- oversight.
CREATE TABLE IF NOT EXISTS `integration_easy_order` (
  `id`             int unsigned NOT NULL AUTO_INCREMENT,
  `user_id`        bigint unsigned NOT NULL,
  `store_name`     varchar(160) NOT NULL,
  `storefront_url` varchar(512) DEFAULT NULL,
  `shop_domain`    varchar(255) DEFAULT NULL,
  `created_at`     timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`     timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_easyorder_domain` (`shop_domain`),
  KEY `idx_easyorder_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ─────────────────────────────────────────────────────────────────────────────
-- CUSTOM: THE MERCHANT'S VOCABULARY, NOT OURS
-- ─────────────────────────────────────────────────────────────────────────────
-- He runs shit.com. His payload calls the product field `my_fuckin_product`.
-- We do not ask him to rename it — we store the translation and apply it on the
-- way in.
--
-- `document` is that translation: OUR canonical key → HIS parameter name.
--
--   {"Name":"customer_name","Phone":"mobile","COD Amount":"total",
--    "Products":{"SKU":"item_code","Pieces":"qty","Price":"unit_price"}}
--
-- Direction matters and is easy to get backwards. Stored ours→his because that
-- is the direction a HUMAN edits it in (the form lists our fixed keys down the
-- left and he fills his names in on the right); the webhook inverts it once at
-- request time to walk his body. The old app stored it the same way and
-- inverted it identically — see the `$reverseMap` loop in the old
-- WebhookController.
--
-- `Products` is a nested map rather than a flat key because a payload carries
-- an ARRAY of line items, each with its own sub-keys. Flattening it to
-- `Products.SKU` would work until a merchant names a top-level field
-- `Products.SKU`, which is exactly the kind of thing that only breaks in
-- production.
--
-- The canonical keys on the left are a CLOSED VOCABULARY validated in
-- `integration-keys.ts` — the same discipline `profile_fees.details` uses. A
-- JSON column with an open key set is an unqueryable swamp; with a closed one
-- it is a document.
CREATE TABLE IF NOT EXISTS `integration_custom` (
  `id`            int unsigned NOT NULL AUTO_INCREMENT,
  `user_id`       bigint unsigned NOT NULL,
  `platform_name` varchar(160) NOT NULL,
  `platform_url`  varchar(512) DEFAULT NULL,
  -- `JSON` on MariaDB is LONGTEXT plus an implicit json_valid CHECK, so the
  -- syntactic guarantee comes free. The SEMANTIC one — that the keys are drawn
  -- from our closed vocabulary — is enforced in `integration-keys.ts`, the same
  -- division of labour `profile_fees.details` uses.
  `document`      json NOT NULL,
  `created_at`    timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`    timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_custom_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ─────────────────────────────────────────────────────────────────────────────
-- GOOGLE SHEET: THE ONLY PULL INTEGRATION
-- ─────────────────────────────────────────────────────────────────────────────
-- No webhook, no secret, no inbound request. We hold an OAuth2 refresh token
-- and read his spreadsheet on a schedule.
--
-- `column_mapping` is the same idea as `integration_custom.document` and exists
-- for the same reason: his "Product" column may be headed `SKU`, or `Item`, or
-- `المنتج`. Ours→his again, so the two mapping editors are one component.
--
-- The token pair is the sensitive part. `refresh_token_enc` in particular is a
-- long-lived credential to a third party's Drive — it outlives sessions,
-- password changes and this integration's own `status` flag, so it is sealed
-- rather than stored.
CREATE TABLE IF NOT EXISTS `integration_google_sheet` (
  `id`                   int unsigned NOT NULL AUTO_INCREMENT,
  `user_id`              bigint unsigned NOT NULL,

  -- Which Google account authorized us. Shown in the UI so a merchant with
  -- three Google accounts can tell which one this is.
  `google_account_email` varchar(255) DEFAULT NULL,

  -- The spreadsheet id (the `/d/<id>/` segment) and the TAB within it. Both
  -- pasted by the merchant after connecting — a Google account may hold
  -- hundreds of sheets and picking the right tab is not something we can guess.
  `spreadsheet_id`       varchar(128) DEFAULT NULL,
  `sheet_name`           varchar(160) DEFAULT NULL,

  `column_mapping`       json NOT NULL,

  `access_token_enc`     varbinary(2048) DEFAULT NULL,
  `refresh_token_enc`    varbinary(2048) DEFAULT NULL,
  `token_expires_at`     timestamp NULL DEFAULT NULL,

  -- How far the poller has read, so a re-run does not re-import the sheet from
  -- row 1. Row-based rather than timestamp-based because a spreadsheet has no
  -- reliable per-row modified time.
  `last_row_imported`    int unsigned NOT NULL DEFAULT 0,
  `last_synced_at`       timestamp NULL DEFAULT NULL,

  `created_at`           timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`           timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  PRIMARY KEY (`id`),
  KEY `idx_gsheet_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ═════════════════════════════════════════════════════════════════════════════
-- 2. THE INTEGRATION
-- ═════════════════════════════════════════════════════════════════════════════
--
-- ─────────────────────────────────────────────────────────────────────────────
-- WHY THE PRIMARY KEY IS CHAR(7) AND WHY THAT IS SAFE *HERE ONLY*
-- ─────────────────────────────────────────────────────────────────────────────
-- Seven digits, generated randomly by the application, retried on collision.
-- The honest arithmetic, because this decision does not survive being copied:
--
--   keyspace                        10,000,000
--   rows at 100k integrations       1% collision chance per INSERT → one retry
--   rows at 1M integrations         10% per insert, and climbing
--   rows at 5M                      pathological; the retry loop is the bug
--
-- This table holds one row per merchant per country per market per platform.
-- Ten thousand merchants running four connections each is 40k rows. It will not
-- approach a million, so a retry loop is a rounding error and the operator gets
-- an id he can read down a phone line.
--
-- **DO NOT REUSE THIS SCHEME FOR ORDERS OR LEADS.** Those tables are millions
-- of rows and the same generator would spend its life colliding.
--
-- The random distribution costs nothing here either. InnoDB clusters on the
-- PK, so random insertion means page splits — a real problem on a hot,
-- high-volume table, and irrelevant on one that takes a few thousand inserts a
-- year. Seven bytes also keeps the secondary indexes small.
--
-- IT IS AN IDENTIFIER, NOT A CREDENTIAL. It appears in URLs and in the UI. The
-- webhook secret is separate, 256-bit, and hashed — see `secret_hash`.
CREATE TABLE IF NOT EXISTS `integrations` (
  `id`                 char(7) NOT NULL,

  -- Owner. Soft reference to `users(id)`, same reasoning as the platform tables.
  `user_id`            bigint unsigned NOT NULL,

  -- WHERE THE ORDERS LAND. Decided at setup, never inferred from the payload.
  -- This is change (1) at the top of the file: it is what makes the country of
  -- an incoming lead a fact instead of a guess.
  `country_id`         int unsigned NOT NULL,

  `type`               enum('google-sheet','shopify','easy-order','custom') NOT NULL,

  -- What the merchant calls this connection. Unique per merchant so a support
  -- conversation ("check My Shopify SA") resolves to one row.
  `label`              varchar(120) NOT NULL,

  -- WHICH SIDE OF THE BUSINESS, and therefore which products may be attached:
  --   dropshipping → our stock  (product_skus.sale_type='dropshipping')
  --   wholesale    → HIS stock  (sale_type='wholesale' AND merchant_id=user_id)
  -- Enforced in the service on write; see `integration_products`.
  `market`            enum('dropshipping','wholesale') NOT NULL DEFAULT 'dropshipping',

  -- LIVE OR NOT. Defaults to 0 and CANNOT be set to 1 by the create form: only
  -- a successful Test Connection flips it (see `verified_at`). Once live, the
  -- merchant may toggle it off and on again freely — that is a pause button,
  -- not a re-verification.
  `status`             tinyint(1) NOT NULL DEFAULT 0,

  -- When the platform proved it was reachable and told us who it was. NULL =
  -- never verified. The pair (`verified_at` IS NULL, `status`) is the whole
  -- lifecycle: unverified → verified+on → verified+off.
  `verified_at`        timestamp NULL DEFAULT NULL,

  -- ── The webhook credential ────────────────────────────────────────────────
  --
  -- SHA-256 of a 256-bit random token, hex. The token itself is shown ONCE, at
  -- generation, and never stored — so a dump of this table does not let anyone
  -- forge a single webhook. The old app's plaintext `slug` did.
  --
  -- SHA-256 and not bcrypt/argon2, deliberately: this is a high-entropy random
  -- token, not a password. Password hashes are slow ON PURPOSE to make guessing
  -- 8-character human strings expensive; there is nothing to guess in 256 bits
  -- of entropy, so the slowness would buy no security and would put a ~100ms
  -- KDF on the inbound path of every single webhook. Wrong tool, real cost.
  --
  -- Indexed UNIQUE because it is the LOOKUP key: the request arrives carrying
  -- the token, we hash it and probe this index. One index dive, no scan.
  --
  -- NULL for `google-sheet`, which is a pull integration and has no inbound URL
  -- at all. `ck_int_secret` makes that exact correspondence a database rule.
  `secret_hash`        char(64) DEFAULT NULL,
  `secret_rotated_at`  timestamp NULL DEFAULT NULL,

  -- ── The one-of-four target ────────────────────────────────────────────────
  `shopify_id`         int unsigned DEFAULT NULL,
  `easy_order_id`      int unsigned DEFAULT NULL,
  `custom_id`          int unsigned DEFAULT NULL,
  `google_sheet_id`    int unsigned DEFAULT NULL,

  -- ── Ingest counters, for the list screen ──────────────────────────────────
  -- Denormalized on purpose: "has this connection ever actually delivered
  -- anything?" is the first question anyone asks of an integration, and it must
  -- not be a COUNT over the leads table once that table is large.
  `orders_received`    int unsigned NOT NULL DEFAULT 0,
  `last_received_at`   timestamp NULL DEFAULT NULL,

  `created_at`         timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`         timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  -- ── Soft delete (008) ─────────────────────────────────────────────────────
  `deleted_at`         timestamp NULL DEFAULT NULL,
  `deleted_by`         bigint DEFAULT NULL,
  `deleted_batch`      char(36) DEFAULT NULL,

  -- The NULL-collapsing trick, third occurrence in this schema after
  -- `owner_key` and `public_key`.
  --
  -- A UNIQUE key over (user, country, type, market) is the rule wanted for LIVE
  -- rows. But archive a row and create its replacement and the two now collide,
  -- so the archived one could never be restored — and worse, the constraint
  -- would refuse the replacement while the merchant looks at an empty list.
  --
  -- Collapsing every live row to '' and every deleted row to its own id makes
  -- the constraint apply to live rows only. GENERATED so no code path can
  -- forget to maintain it.
  --
  -- A restore that WOULD collide (the combination was re-created in the
  -- meantime) now fails at the database with a duplicate-key error, which is
  -- the correct answer — the service turns it into a readable one.
  `deleted_key`        varchar(7) GENERATED ALWAYS AS
                         (if(`deleted_at` is null, '', `id`)) STORED,

  PRIMARY KEY (`id`),

  -- THE RULE: one connection per merchant, per country, per type, per market.
  --
  -- USER-SCOPED, and that is not a detail. Without `user_id` in the key the
  -- first merchant to create shopify/SA/dropshipping would lock that
  -- combination platform-wide and every other merchant's create would fail with
  -- a conflict on a row they cannot see.
  --
  -- Consequence worth knowing: one merchant gets ONE Shopify integration per
  -- country+market. Two Shopify stores both selling SA drop-shipping is refused.
  -- Add `shopify_id` to this key if that turns out to be a real workflow.
  UNIQUE KEY `uq_int_combo` (`user_id`, `country_id`, `type`, `market`, `deleted_key`),

  -- One name per merchant, live rows only (same collapse).
  UNIQUE KEY `uq_int_label` (`user_id`, `label`, `deleted_key`),

  -- THE WEBHOOK LOOKUP. Every inbound request is one dive into this index.
  UNIQUE KEY `uq_int_secret` (`secret_hash`),

  -- The list screen: "my integrations, newest first". Covering for the filter
  -- and the sort, so the common page load never sorts a result set.
  KEY `idx_int_user` (`user_id`, `deleted_at`, `created_at`),
  KEY `idx_int_country` (`country_id`, `deleted_at`),
  KEY `idx_int_batch` (`deleted_batch`),

  KEY `idx_int_shopify` (`shopify_id`),
  KEY `idx_int_easyorder` (`easy_order_id`),
  KEY `idx_int_custom` (`custom_id`),
  KEY `idx_int_gsheet` (`google_sheet_id`),

  CONSTRAINT `fk_int_country`   FOREIGN KEY (`country_id`)      REFERENCES `countries` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_int_shopify`   FOREIGN KEY (`shopify_id`)      REFERENCES `integration_shopify` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_int_easyorder` FOREIGN KEY (`easy_order_id`)   REFERENCES `integration_easy_order` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_int_custom`    FOREIGN KEY (`custom_id`)       REFERENCES `integration_custom` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_int_gsheet`    FOREIGN KEY (`google_sheet_id`) REFERENCES `integration_google_sheet` (`id`) ON DELETE CASCADE,

  -- EXACTLY ONE target, and it must be the one `type` names.
  --
  -- This is the constraint that makes the four-nullable-columns design honest.
  -- Without it the table permits a row typed `shopify` whose `shopify_id` is
  -- NULL and whose `custom_id` is set — which the webhook would resolve to the
  -- wrong platform, silently, for as long as it took someone to notice.
  CONSTRAINT `ck_int_target` CHECK (
    (`type` = 'shopify'      AND `shopify_id`      IS NOT NULL AND `easy_order_id` IS NULL AND `custom_id` IS NULL AND `google_sheet_id` IS NULL) OR
    (`type` = 'easy-order'   AND `easy_order_id`   IS NOT NULL AND `shopify_id`    IS NULL AND `custom_id` IS NULL AND `google_sheet_id` IS NULL) OR
    (`type` = 'custom'       AND `custom_id`       IS NOT NULL AND `shopify_id`    IS NULL AND `easy_order_id` IS NULL AND `google_sheet_id` IS NULL) OR
    (`type` = 'google-sheet' AND `google_sheet_id` IS NOT NULL AND `shopify_id`    IS NULL AND `easy_order_id` IS NULL AND `custom_id` IS NULL)
  ),

  -- A push integration HAS a secret; a pull integration has none. Both
  -- directions, so neither "a webhook nobody can call" nor "a sheet with a
  -- live inbound URL" is storable.
  CONSTRAINT `ck_int_secret` CHECK (
    (`type` = 'google-sheet' AND `secret_hash` IS NULL) OR
    (`type` <> 'google-sheet' AND `secret_hash` IS NOT NULL)
  ),

  -- Live implies verified. The UI enforces it too; this is what enforces it
  -- against anything that is not the UI.
  CONSTRAINT `ck_int_verified` CHECK (`status` = 0 OR `verified_at` IS NOT NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ═════════════════════════════════════════════════════════════════════════════
-- 3. THE PRODUCT SCOPE
-- ═════════════════════════════════════════════════════════════════════════════
--
-- ─────────────────────────────────────────────────────────────────────────────
-- WHY sku_id AND NOT product_id
-- ─────────────────────────────────────────────────────────────────────────────
-- Both would "work". SKU wins on correctness first and speed second, and it is
-- worth writing down which is which.
--
-- CORRECTNESS: `sale_type` and `merchant_id` live on `product_skus`, not on
-- `products` (012). One product can carry a drop-shipping SKU AND N merchants'
-- wholesale SKUs simultaneously. Storing `product_id` therefore cannot express
-- "this connection sells MY wholesale stock of product X" — the row would also
-- match our drop-shipping stock of the same product, and the market flag on the
-- integration would be advisory rather than enforced.
--
-- SPEED: the inbound payload carries a SKU CODE. With `sku_id` the check is
--
--     code → product_skus row (uq_sku_code_scope) → is id in this set?
--
-- and the second step is an index-only probe of the PRIMARY KEY below. With
-- `product_id` it becomes code → sku → read sku.product_id → probe — an extra
-- column fetch per line item, per order, on the hottest path in the feature.
--
-- The picker is faster too: the wholesale case is served by `idx_sku_merchant`
-- (merchant_id, active, product_id) as an index-only semi-join, which already
-- exists for the Products-page merchant filter.
--
-- THE UI STILL SPEAKS PRODUCTS in drop-shipping mode, where a merchant thinks
-- "I sell the black hoodie", not "I sell 5 variant rows". The form expands his
-- product choice into that product's SKUs for this country on save. Wholesale
-- picks SKUs directly, because there the SKU *is* the unit of stock he owns.
--
-- NO SURROGATE KEY. The composite is the identity; an AUTO_INCREMENT id would
-- be a second unique index over the same two columns, paid for on every write.
CREATE TABLE IF NOT EXISTS `integration_products` (
  `integration_id` char(7) NOT NULL,
  `sku_id`         bigint unsigned NOT NULL,
  `created_at`     timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,

  -- (integration, sku) — the webhook's membership test, answered from the
  -- clustered index without touching a row.
  PRIMARY KEY (`integration_id`, `sku_id`),

  -- The reverse question — "which connections push this SKU?" — asked when a
  -- product is archived and every integration referencing it must be warned.
  KEY `idx_intprod_sku` (`sku_id`),

  CONSTRAINT `fk_intprod_integration` FOREIGN KEY (`integration_id`)
    REFERENCES `integrations` (`id`) ON DELETE CASCADE,

  -- CASCADE, not RESTRICT: hard-deleting a SKU should not be blocked by a
  -- merchant's connection setting, it should silently narrow that connection's
  -- scope. Soft-deleted SKUs are filtered by the service on read; this only
  -- fires on a real purge.
  CONSTRAINT `fk_intprod_sku` FOREIGN KEY (`sku_id`)
    REFERENCES `product_skus` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
