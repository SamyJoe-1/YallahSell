-- 018_order_client.sql — the client half of an order.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHY THIS EXISTS
-- ═════════════════════════════════════════════════════════════════════════════
--
-- 016 shipped the order with its client flattened into five loose columns
-- (`client_name`, `client_phone`, `client_city` VARCHAR, `client_address`).
-- That is enough to print a waybill and not enough to run a call centre:
--
--   • The same human orders twice. With a free-text city and no client row
--     there is no "same human" — every order is a new stranger, and nobody can
--     answer "what did this number order last month".
--   • `client_city` as text means "Riyadh", "riyadh", "الرياض" and "Riyad" are
--     four cities, and the delivery company's area list cannot be reached at
--     all.
--   • A phone stored as typed means +966501234567, 00966501234567,
--     966501234567 and 0501234567 are four customers. Duplicate detection,
--     WhatsApp deep links and the "already ordered" check all die on that.
--
-- So this migration adds the three things the section actually needs:
--
--   1. `cities` / `areas` — the geography the old app already had, keyed by
--      country, with the area list hanging off the city.
--   2. `clients` — one row per PHONE, normalised and UNIQUE on it.
--   3. The order's own copy of the address, plus the store reference fields.
--
-- ─────────────────────────────────────────────────────────────────────────────
-- ▲ THE ORDER'S ADDRESS IS THE ORDER'S. THE CLIENT'S IS THE LATEST.
-- ─────────────────────────────────────────────────────────────────────────────
-- Both are stored, deliberately, and they are NOT the same fact:
--
--   orders.client_*   where THIS parcel goes. Frozen with the order; a later
--                     order to a new address must never rewrite the waybill of
--                     one already in transit.
--   clients.*         where this person WAS LAST seen. Updated on every edit,
--                     so the next order pre-fills with what we learned.
--
-- The view page reads the ORDER. Editing writes BOTH, in one transaction.
-- Reading the client instead is the classic bug where changing an address
-- retroactively rewrites six months of delivered orders.
-- ═════════════════════════════════════════════════════════════════════════════


-- ═════════════════════════════════════════════════════════════════════════════
-- 1. countries.phone_code — the dial prefix, on the row that already exists
-- ═════════════════════════════════════════════════════════════════════════════
--
-- Not a new lookup table and not a constant in the frontend: the picker in the
-- client form is "countries we operate in, with their prefix", which is this
-- table plus one column. A hardcoded list in TypeScript would be a second
-- source of truth that goes stale the day a tenth country is added.
--
-- Stored WITHOUT the '+' — the plus is punctuation, added at render time. A
-- column that sometimes carries it and sometimes does not is how "+ +966"
-- reaches a customer's screen.
-- Guarded, unlike every other ADD COLUMN in this file: this exact statement
-- already ran for real once, in a prior failed attempt at this migration (the
-- `IF NOT EXISTS` clause below was MariaDB-only syntax that MySQL rejected,
-- but only after this one line had already committed). A bare `ADD COLUMN`
-- would now fail with "Duplicate column name" on a resume. information_schema
-- + dynamic SQL is the portable idempotency check MySQL never got a
-- shorthand for.
SET @phone_code_exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'countries' AND COLUMN_NAME = 'phone_code'
);
SET @add_phone_code := IF(@phone_code_exists = 0,
  'ALTER TABLE `countries` ADD COLUMN `phone_code` VARCHAR(6) NULL DEFAULT NULL AFTER `code`',
  'DO 0'
);
PREPARE stmt FROM @add_phone_code;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

UPDATE `countries` SET `phone_code` = CASE `id`
  WHEN 1 THEN '966'  -- Saudi Arabia
  WHEN 2 THEN '965'  -- Kuwait
  WHEN 3 THEN '971'  -- United Arab Emirates
  WHEN 4 THEN '973'  -- Bahrain
  WHEN 5 THEN '974'  -- Qatar
  WHEN 6 THEN '968'  -- Oman
  WHEN 7 THEN '218'  -- Libya
  WHEN 8 THEN '964'  -- Iraq
  WHEN 9 THEN '962'  -- Jordan
  ELSE `phone_code` END
WHERE `id` BETWEEN 1 AND 9;


-- ═════════════════════════════════════════════════════════════════════════════
-- 2. cities
-- ═════════════════════════════════════════════════════════════════════════════
--
-- Ported from the old app WITH ITS IDS INTACT (see 019), because the delivery
-- companies, warehouses and historical leads over there all reference them and
-- any later import must line up.
--
-- Bilingual by column, not by row: `name_en` + `name_ar` on one row rather than
-- a `city_translations` table. Two languages, both always present, both shown
-- together in the picker ("Riyadh | الرياض") — a translations table would turn
-- every picker query into a join for zero flexibility gained.
--
-- Cache policy: reference tier. `geo:cities:{countryId}` TTL 30d, explicit del
-- on write. ~311 rows total; the picker reads it on every order view.
CREATE TABLE IF NOT EXISTS `cities` (
  `id`            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `country_id`    INT UNSIGNED    NOT NULL,
  `name_en`       VARCHAR(190)    NOT NULL,
  `name_ar`       VARCHAR(190)    NOT NULL,
  `active`        TINYINT(1)      NOT NULL DEFAULT 1,
  `sort_order`    SMALLINT        NOT NULL DEFAULT 0,
  `created_at`    TIMESTAMP       NOT NULL DEFAULT current_timestamp(),
  `updated_at`    TIMESTAMP       NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `deleted_at`    TIMESTAMP       NULL DEFAULT NULL,
  `deleted_by`    BIGINT          DEFAULT NULL,
  `deleted_batch` CHAR(36)        DEFAULT NULL,
  PRIMARY KEY (`id`),
  -- Two rows reading "Jeddah" under one country is a picker the agent has to
  -- guess between and a delivery lane that splits in the reports.
  UNIQUE KEY `uq_cities_scope` (`country_id`, `name_en`),
  -- The read the picker issues: "active cities of country X, ordered".
  KEY `idx_cities_country` (`country_id`, `active`, `sort_order`),
  KEY `idx_cities_deleted` (`deleted_at`),
  KEY `idx_cities_batch` (`deleted_batch`),
  CONSTRAINT `fk_cities_country` FOREIGN KEY (`country_id`)
    REFERENCES `countries` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ═════════════════════════════════════════════════════════════════════════════
-- 3. areas — the neighbourhood inside a city
-- ═════════════════════════════════════════════════════════════════════════════
--
-- ~5.2k rows and growing, all of them read through ONE question: "the areas of
-- city X". That is idx_areas_city, and it is why the area picker never scans
-- the table: it is opened only after a city is chosen.
--
-- Cache policy: reference tier. `geo:areas:{cityId}` TTL 30d, explicit del on
-- write. Keyed per city and never "all areas" — the all-areas document is 5k
-- rows nobody ever needs at once.
CREATE TABLE IF NOT EXISTS `areas` (
  `id`            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `city_id`       BIGINT UNSIGNED NOT NULL,
  `name_en`       VARCHAR(190)    NOT NULL,
  `name_ar`       VARCHAR(190)    NOT NULL,
  `active`        TINYINT(1)      NOT NULL DEFAULT 1,
  `sort_order`    SMALLINT        NOT NULL DEFAULT 0,
  `created_at`    TIMESTAMP       NOT NULL DEFAULT current_timestamp(),
  `updated_at`    TIMESTAMP       NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `deleted_at`    TIMESTAMP       NULL DEFAULT NULL,
  `deleted_by`    BIGINT          DEFAULT NULL,
  `deleted_batch` CHAR(36)        DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_areas_scope` (`city_id`, `name_en`),
  KEY `idx_areas_city` (`city_id`, `active`, `sort_order`),
  KEY `idx_areas_deleted` (`deleted_at`),
  KEY `idx_areas_batch` (`deleted_batch`),
  CONSTRAINT `fk_areas_city` FOREIGN KEY (`city_id`)
    REFERENCES `cities` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ═════════════════════════════════════════════════════════════════════════════
-- 4. clients — ONE ROW PER PHONE NUMBER
-- ═════════════════════════════════════════════════════════════════════════════
--
-- ▲ INVARIANT — `phone_e164` IS THE IDENTITY, AND IT IS UNIQUE.
--
-- The old app stored the phone exactly as the agent typed it, which is how one
-- customer became four rows: "+966501234567", "00966501234567",
-- "966501234567" and "0501234567" are the same telephone and four different
-- strings. Every duplicate-lead check, every "he ordered last week" lookup and
-- every WhatsApp deep link failed on that, quietly.
--
-- So the canonical form is stored in its OWN column and the database refuses
-- the second copy. `phone_code` + `phone_national` are the split for display
-- and for the form; `phone_e164` is what the system matches on. The three are
-- written together by the application's phone normaliser — never by hand, and
-- never by a client-side concat.
--
-- Cache policy: identity tier, `client:{id}` TTL 24h, invalidated on write.
-- Looked up by phone on lead intake (uq_clients_phone is a unique index
-- lookup: one row, no scan).
CREATE TABLE IF NOT EXISTS `clients` (
  `id`             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,

  -- ── Identity. ────────────────────────────────────────────────────────────
  -- Digits only, with the country code, no '+' and no separators: 966501234567.
  `phone_e164`     VARCHAR(24)     NOT NULL,
  -- The same number, split. Kept alongside rather than derived at read time
  -- because "which country code is this" is NOT recoverable from the digits
  -- alone (966 5… and 96 65… are indistinguishable without the list), and a
  -- form that re-guesses it on every render will eventually guess differently.
  `phone_code`     VARCHAR(6)      NOT NULL,
  `phone_national` VARCHAR(20)     NOT NULL,
  `phone_alt`      VARCHAR(24)     DEFAULT NULL,

  `name`           VARCHAR(120)    NOT NULL,
  `email`          VARCHAR(190)    DEFAULT NULL,

  -- ── Latest known address. NOT the address of any particular order. ───────
  `country_id`     INT UNSIGNED    DEFAULT NULL,
  `city_id`        BIGINT UNSIGNED DEFAULT NULL,
  `area_id`        BIGINT UNSIGNED DEFAULT NULL,
  -- Gulf national-address short code (e.g. "RIYD2929"). An input, not a
  -- textarea: it is a code, and a textarea invites a second address to be
  -- pasted into it.
  `national_address` VARCHAR(190)  DEFAULT NULL,
  `address`        VARCHAR(500)    DEFAULT NULL,
  -- DECIMAL, not DOUBLE. A coordinate is compared and deduplicated; a double
  -- makes 24.7136 and 24.713600000000001 different places. 8 decimals is ~1mm,
  -- far past what any delivery app produces.
  `lat`            DECIMAL(10,8)   DEFAULT NULL,
  `lng`            DECIMAL(11,8)   DEFAULT NULL,
  `note`           VARCHAR(1000)   DEFAULT NULL,

  `orders_count`   INT UNSIGNED    NOT NULL DEFAULT 0,
  `last_order_at`  TIMESTAMP       NULL DEFAULT NULL,

  `created_at`     TIMESTAMP       NOT NULL DEFAULT current_timestamp(),
  `updated_at`     TIMESTAMP       NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `deleted_at`     TIMESTAMP       NULL DEFAULT NULL,
  `deleted_by`     BIGINT          DEFAULT NULL,
  `deleted_batch`  CHAR(36)        DEFAULT NULL,

  PRIMARY KEY (`id`),
  -- The whole point of the table.
  UNIQUE KEY `uq_clients_phone` (`phone_e164`),
  KEY `idx_clients_city` (`city_id`),
  KEY `idx_clients_area` (`area_id`),
  KEY `idx_clients_country` (`country_id`),
  KEY `idx_clients_deleted` (`deleted_at`),
  KEY `idx_clients_batch` (`deleted_batch`),
  -- ON DELETE SET NULL, not CASCADE: retiring a city must not delete the
  -- customers who live in it.
  CONSTRAINT `fk_clients_city` FOREIGN KEY (`city_id`)
    REFERENCES `cities` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_clients_area` FOREIGN KEY (`area_id`)
    REFERENCES `areas` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_clients_country` FOREIGN KEY (`country_id`)
    REFERENCES `countries` (`id`) ON DELETE SET NULL,
  -- Digits only. Enforced here because the normalisation IS the invariant: a
  -- row that slips through with a '+' or a space defeats the unique index
  -- above without ever tripping it.
  CONSTRAINT `ck_clients_phone_digits` CHECK (`phone_e164` REGEXP '^[0-9]{6,20}$')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ═════════════════════════════════════════════════════════════════════════════
-- 5. orders — the order's own copy, and the store reference
-- ═════════════════════════════════════════════════════════════════════════════

ALTER TABLE `orders`
  -- Soft reference to the client row. NULLABLE: an order can exist before the
  -- client row is reconciled (webhook intake writes the order first), and the
  -- order's own client_* columns are always the truth for THIS parcel.
  ADD COLUMN `client_id` BIGINT UNSIGNED DEFAULT NULL AFTER `epoch`,
  -- The dial prefix as its own column. 016 stored one `client_phone` string,
  -- which meant the form had to guess where the code ended on every render.
  ADD COLUMN `client_phone_code` VARCHAR(6) NOT NULL DEFAULT '' AFTER `client_phone`,
  -- Canonical, digits-only, code + national. This is what duplicate detection
  -- and the WhatsApp link read; `client_phone` stays the national part.
  ADD COLUMN `client_phone_e164` VARCHAR(24) NOT NULL DEFAULT '' AFTER `client_phone_code`,
  ADD COLUMN `client_city_id` BIGINT UNSIGNED DEFAULT NULL AFTER `client_email`,
  ADD COLUMN `client_area_id` BIGINT UNSIGNED DEFAULT NULL AFTER `client_city_id`,
  ADD COLUMN `client_national_address` VARCHAR(190) DEFAULT NULL AFTER `client_area_id`,
  ADD COLUMN `client_lat` DECIMAL(10,8) DEFAULT NULL AFTER `client_address`,
  ADD COLUMN `client_lng` DECIMAL(11,8) DEFAULT NULL AFTER `client_lat`,
  ADD COLUMN `client_note` VARCHAR(1000) DEFAULT NULL AFTER `client_lng`,

  -- ── The store's own reference for this same order. ────────────────────────
  -- Shopify calls it #1042, we call it CS-90002, and support has to bridge the
  -- two on the phone. NULL when the order was created in-house.
  ADD COLUMN `external_ref` VARCHAR(120) DEFAULT NULL AFTER `integration_id`,

  -- ── Anything the source sent that we have no column for. ──────────────────
  -- A JSON OBJECT of string→string, shown behind a collapsed toggle on the view
  -- page. Deliberately NOT queried: the moment a key in here needs filtering or
  -- reporting it has earned a real column, and adding one is a migration, not a
  -- JSON_EXTRACT over ten million rows.
  ADD COLUMN `extra_json` JSON DEFAULT NULL AFTER `external_ref`,

  -- ── The number the customer actually pays at the door. ────────────────────
  -- `grand_total` is DERIVED (primary + lift) and stays derived — settlement
  -- reads it and nothing else. `final_total` is an OVERRIDE for the collected
  -- amount: rounding to a note the driver can make change for, a manager's
  -- goodwill discount, a delivery surcharge agreed on the call. NULL means "no
  -- override, the customer pays grand_total".
  --
  -- ▲ It does NOT feed the settlement formula. Marketer payout is computed from
  -- primary_total and the lift, exactly as before; letting an operator's
  -- rounding move a marketer's wallet would be a payout nobody can reconcile.
  ADD COLUMN `final_total` DECIMAL(12,2) DEFAULT NULL AFTER `grand_total`;

-- Backfill the split phone from what 016 stored, so no order renders with an
-- empty code. Where the old value carried a leading '+', '00' or a national
-- trunk '0', the application's normaliser repairs it on the next edit.
UPDATE `orders` o
  JOIN `countries` c ON c.`id` = o.`country_id`
   SET o.`client_phone_code` = COALESCE(c.`phone_code`, ''),
       o.`client_phone_e164` = CONCAT(
         COALESCE(c.`phone_code`, ''),
         TRIM(LEADING '0' FROM REGEXP_REPLACE(o.`client_phone`, '[^0-9]', ''))
       )
 WHERE o.`client_phone_code` = '';

-- Indexes AFTER the backfill, so the write above is not paying to maintain
-- them row by row.
--
-- The phone lookup itself is NOT added here: 016 already created a KEY named
-- `idx_orders_phone`, on `client_phone` — same name, wrong column. Adding
-- another index under that name is a duplicate-key-name error on real MySQL,
-- not a silent skip. See `020_orders_phone_index.sql`, which adds the correct
-- index over `client_phone_e164` under its own distinct name.
--
-- `client_id` gets one for "this customer's order history". `external_ref` is
-- scoped by integration because two stores may both call an order #1042 — the
-- pair is what identifies it, and it is also the idempotency lookup for the
-- webhook.
ALTER TABLE `orders`
  ADD INDEX `idx_orders_client` (`client_id`, `created_at`),
  ADD INDEX `idx_orders_external` (`integration_id`, `external_ref`),
  ADD INDEX `idx_orders_city` (`client_city_id`);

ALTER TABLE `orders`
  ADD CONSTRAINT `fk_orders_city` FOREIGN KEY (`client_city_id`)
    REFERENCES `cities` (`id`) ON DELETE SET NULL,
  ADD CONSTRAINT `fk_orders_area` FOREIGN KEY (`client_area_id`)
    REFERENCES `areas` (`id`) ON DELETE SET NULL;

-- The customer never pays less than the marketer's declared price. Structural,
-- not remembered: "final < primary" is the shape of a discount nobody funded,
-- and it is the one an operator types by accident at 2am.
ALTER TABLE `orders`
  ADD CONSTRAINT `ck_orders_final_floor` CHECK (
    `final_total` IS NULL OR `final_total` >= `primary_total`
  );


-- ═════════════════════════════════════════════════════════════════════════════
-- 6. order_contacts.occurred_at — WHEN THE CALL HAPPENED
-- ═════════════════════════════════════════════════════════════════════════════
--
-- `created_at` is when the ROW was written. Those two differ every time an
-- agent logs this morning's call after lunch, and the one that matters to the
-- customer is the first. Defaults to now(), editable on the form.
ALTER TABLE `order_contacts`
  ADD COLUMN `occurred_at` TIMESTAMP NOT NULL
    DEFAULT current_timestamp() AFTER `note`;

UPDATE `order_contacts` SET `occurred_at` = `created_at`
 WHERE `occurred_at` <> `created_at`;

ALTER TABLE `order_contacts`
  ADD INDEX `idx_contacts_when` (`order_id`, `occurred_at`);
