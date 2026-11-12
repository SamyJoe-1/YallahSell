-- 037_margin_profiles.sql — the up-sell / cross-sell margin amounts move off
-- `country_fees` into their own per-country, managed profiles.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHAT 035 DID, AND WHY IT MOVES
-- ═════════════════════════════════════════════════════════════════════════════
-- 035 bolted three columns onto `country_fees`:
--
--   sell_merchant_profit + sell_system_fee   = the FLOOR an up-sell / cross-sell
--                                              line may not be priced under
--   sell_auto_uplift                         = what a drop-shipping add-on line
--                                              auto-fills at (cost + this)
--
-- Edited on the Shipping-Lanes fee form, beside delivery / RTO / call-center.
-- That was the wrong home: they are not a fulfilment fee, they are a MARGIN
-- POLICY, and they belong on their own Finance page — add / edit / delete — the
-- way `profile_fees` is.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- THE SHAPE
-- ═════════════════════════════════════════════════════════════════════════════
--   margin_profiles(country_id, merchant_profit, system_fee, auto_uplift)
--
-- • EXACTLY ONE ROW PER COUNTRY — `uq_margin_country`. The country IS the
--   identity. There is no `name` (it would only ever be the country name) and
--   no `active` flag (the one row for a country is always the one pricing
--   reads). SellRulesService loads the whole table keyed by country_id.
-- • AMOUNTS NULLABLE, and NULL means NOT SET — never zero. A zero floor
--   silently sells an up-sell at cost; SellRulesService refuses to auto-price a
--   country whose profile is missing a half, exactly as it did when the columns
--   lived on `country_fees`.
-- • HARD DELETE like `profile_fees` (013) — configuration, not history.
--
-- The `country_fees.markup_*` band columns are untouched — different concept
-- (suggested retail band), different reader.


-- ═════════════════════════════════════════════════════════════════════════════
-- 1. margin_profiles
-- ═════════════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS `margin_profiles` (
  `id`              INT UNSIGNED    NOT NULL AUTO_INCREMENT,
  `country_id`      INT UNSIGNED    NOT NULL,
  `merchant_profit` DECIMAL(12,2)   DEFAULT NULL,
  `system_fee`      DECIMAL(12,2)   DEFAULT NULL,
  `auto_uplift`     DECIMAL(12,2)   DEFAULT NULL,
  `created_at`      TIMESTAMP       NOT NULL DEFAULT current_timestamp(),
  `updated_at`      TIMESTAMP       NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  -- One profile per country. The country is the whole identity of the row.
  UNIQUE KEY `uq_margin_country` (`country_id`),
  CONSTRAINT `ck_margin_positive` CHECK (
    (`merchant_profit` IS NULL OR `merchant_profit` >= 0) AND
    (`system_fee`      IS NULL OR `system_fee`      >= 0) AND
    (`auto_uplift`     IS NULL OR `auto_uplift`     >= 0)
  ),
  CONSTRAINT `fk_margin_country` FOREIGN KEY (`country_id`)
    REFERENCES `countries` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ═════════════════════════════════════════════════════════════════════════════
-- 2. Carry the 035 data across
-- ═════════════════════════════════════════════════════════════════════════════
-- Every country that had ANY of the three amounts set gets one profile holding
-- them. Guarded three ways so this file is safe to re-run in any state:
--   • the `sell_*` columns still exist on `country_fees` (a fresh machine), AND
--   • that country has no `margin_profiles` row yet.
-- On a machine where step 3 has already dropped the columns, the whole INSERT
-- is skipped — the profiles were carried on the first run.
SET @has_src := (SELECT COUNT(*) FROM information_schema.columns
                  WHERE table_schema = DATABASE() AND table_name = 'country_fees'
                    AND column_name = 'sell_merchant_profit');
SET @ddl := IF(@has_src = 1,
  'INSERT INTO `margin_profiles`
     (`country_id`, `merchant_profit`, `system_fee`, `auto_uplift`)
   SELECT `cf`.`country_id`,
          `cf`.`sell_merchant_profit`, `cf`.`sell_system_fee`, `cf`.`sell_auto_uplift`
     FROM `country_fees` `cf`
    WHERE (`cf`.`sell_merchant_profit` IS NOT NULL
        OR `cf`.`sell_system_fee` IS NOT NULL
        OR `cf`.`sell_auto_uplift` IS NOT NULL)
      AND NOT EXISTS (
        SELECT 1 FROM `margin_profiles` `mp` WHERE `mp`.`country_id` = `cf`.`country_id`
      )',
  'DO 0');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;


-- ═════════════════════════════════════════════════════════════════════════════
-- 3. Drop the 035 columns from country_fees (+ history)
-- ═════════════════════════════════════════════════════════════════════════════
-- `ck_cfees_sell_positive` names them, so it goes first. `DROP CONSTRAINT ...
-- IF EXISTS` is MariaDB-only — MySQL 8 throws 1064 on the `IF EXISTS` — so it
-- is guarded through information_schema + PREPARE like the column drops below,
-- keeping this idempotent after a partial apply.
SET @c := (SELECT COUNT(*) FROM information_schema.table_constraints
            WHERE table_schema = DATABASE() AND table_name = 'country_fees'
              AND constraint_name = 'ck_cfees_sell_positive'
              AND constraint_type = 'CHECK');
SET @ddl := IF(@c = 1,
  'ALTER TABLE `country_fees` DROP CHECK `ck_cfees_sell_positive`',
  'DO 0');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;

SET @c := (SELECT COUNT(*) FROM information_schema.columns
            WHERE table_schema = DATABASE() AND table_name = 'country_fees'
              AND column_name = 'sell_merchant_profit');
SET @ddl := IF(@c = 1,
  'ALTER TABLE `country_fees` DROP COLUMN `sell_merchant_profit`, DROP COLUMN `sell_system_fee`, DROP COLUMN `sell_auto_uplift`',
  'DO 0');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;

SET @c := (SELECT COUNT(*) FROM information_schema.columns
            WHERE table_schema = DATABASE() AND table_name = 'country_fee_history'
              AND column_name = 'sell_merchant_profit');
SET @ddl := IF(@c = 1,
  'ALTER TABLE `country_fee_history` DROP COLUMN `sell_merchant_profit`, DROP COLUMN `sell_system_fee`, DROP COLUMN `sell_auto_uplift`',
  'DO 0');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
