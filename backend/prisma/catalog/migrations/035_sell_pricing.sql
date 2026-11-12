-- 035_sell_pricing.sql — the drop-shipping up-sell/cross-sell price stops being
-- derived and becomes CONFIGURED, with a per-country floor.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHAT THIS REPLACES
-- ═════════════════════════════════════════════════════════════════════════════
-- 024 made drop-shipping pricing a constant: `trader_price + 40%`, both kinds,
-- every product, every country, nothing to configure and nothing that could be
-- NULL. That was a deliberate simplification and it is now wrong: an uplift
-- expressed as a PERCENTAGE of cost pays us 4 currency units on a 10-unit item
-- and 400 on a 1000-unit one, while the work of taking the call, packing the
-- extra piece and delivering it is the same either way. The business prices
-- that work as a FLAT AMOUNT.
--
--   floor (minimum an operator may set) = trader_price + merchant_profit + system_fee
--   auto-fill (when nothing is stored)  = trader_price + auto_uplift
--
-- In SAR that is `+13` and `+23`. The floor is stated as TWO columns, not as
-- the 13, because the two halves are two different things — one is the
-- merchant's margin and one is ours — and internal margin accounting needs them
-- apart for exactly the reason `country_fees` already keeps `delivery_fee` and
-- `callcenter_fee` apart. Their SUM is the only number that ever leaves the
-- backend.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHAT DOES NOT CHANGE
-- ═════════════════════════════════════════════════════════════════════════════
-- WHOLESALE ("Services" in the UI) still falls back to NOTHING. A missing
-- up-sell price still means "this merchant does not offer up-sell" and still
-- hides the button; a missing cross-sell price still hides cross-sell. These
-- amounts are OUR margin rules over OUR stock and applying them to goods that
-- are not ours remains the single worst failure this area can have.
--
-- Existing `order_items` rows are untouched. Every line snapshots its own
-- `unit_price` at creation, so no historical order reprices itself — which is
-- the entire reason that snapshot exists.


-- ═════════════════════════════════════════════════════════════════════════════
-- 1. country_fees — the three amounts, per country
-- ═════════════════════════════════════════════════════════════════════════════
--
-- Here rather than in a new `country_sell_rules` table: `country_fees` IS
-- already "one row of money per country", it is already loaded whole into one
-- cached document (`cat:fees:all`), and it already has the admin screen these
-- fields belong on. A second per-country money table would need its own cache,
-- its own invalidation and its own form to say the same thing.
--
-- ▲ NULLABLE, AND THE NULL IS LOAD-BEARING. `NOT NULL DEFAULT 0` would be the
--   dangerous choice: an unconfigured country would silently price every
--   up-sell at cost — a 100% margin hole that no error ever reports. NULL means
--   NOT CONFIGURED, and SellPriceService refuses to offer an auto-filled price
--   for such a country rather than inventing one. Six rows to fill in, once, on
--   the Country fees form.
ALTER TABLE `country_fees`
  ADD COLUMN `sell_merchant_profit` DECIMAL(12,2) DEFAULT NULL AFTER `callcenter_fee`,
  ADD COLUMN `sell_system_fee`      DECIMAL(12,2) DEFAULT NULL AFTER `sell_merchant_profit`,
  ADD COLUMN `sell_auto_uplift`     DECIMAL(12,2) DEFAULT NULL AFTER `sell_system_fee`;

ALTER TABLE `country_fees`
  ADD CONSTRAINT `ck_cfees_sell_positive` CHECK (
    (`sell_merchant_profit` IS NULL OR `sell_merchant_profit` >= 0) AND
    (`sell_system_fee`      IS NULL OR `sell_system_fee`      >= 0) AND
    (`sell_auto_uplift`     IS NULL OR `sell_auto_uplift`     >= 0)
  );

-- The audit table mirrors the fee columns it audits, or the answer to "why was
-- this priced at 23 AED last March" stops being answerable the moment these
-- become the numbers that decide it.
ALTER TABLE `country_fee_history`
  ADD COLUMN `sell_merchant_profit` DECIMAL(12,2) DEFAULT NULL AFTER `callcenter_fee`,
  ADD COLUMN `sell_system_fee`      DECIMAL(12,2) DEFAULT NULL AFTER `sell_merchant_profit`,
  ADD COLUMN `sell_auto_uplift`     DECIMAL(12,2) DEFAULT NULL AFTER `sell_system_fee`;


-- ═════════════════════════════════════════════════════════════════════════════
-- 2. product_sell_prices — no longer wholesale-only
-- ═════════════════════════════════════════════════════════════════════════════
--
-- 024's `ck_sellprice_merchant` refused `merchant_key = 0`, and the comment
-- above it said why: a drop-shipping row would have been a SECOND answer to a
-- question that already had exactly one (the 40%). That reasoning died with the
-- 40%. The platform now has a real, optional, per-SKU price to store, so
-- `merchant_key = 0` becomes legal and means exactly what it means everywhere
-- else in this schema — the PLATFORM's own row.
--
-- `merchant_id` therefore has to become nullable (a platform row is nobody's),
-- and the check flips to the same COALESCE mirror `product_links` and
-- `product_skus` already use.
ALTER TABLE `product_sell_prices`
  DROP CONSTRAINT `ck_sellprice_merchant`;

ALTER TABLE `product_sell_prices`
  MODIFY COLUMN `merchant_id` BIGINT NULL DEFAULT NULL;

ALTER TABLE `product_sell_prices`
  ADD CONSTRAINT `ck_sellprice_merchant` CHECK (
    `merchant_key` = COALESCE(`merchant_id`, 0)
  );

-- The merchant's own SELLING price for the primary line (Services group).
--
-- ▲ NOT a cost. On wholesale we hold none of the money and none of the stock;
--   this is the merchant telling us what he intends to sell his own goods for,
--   so the call-center quotes his number and not a guess. Optional, and read
--   by nothing that settles money.
--
-- Refused on platform rows: on drop-shipping the selling price of a primary
-- line is an order-level figure the marketer declares (`orders.primary_total`),
-- and a second per-SKU column claiming to be that price would be a second
-- answer to a settled question — the same mistake this migration is undoing
-- one section above.
ALTER TABLE `product_sell_prices`
  ADD COLUMN `sell_price` DECIMAL(12,2) DEFAULT NULL AFTER `product_id`;

ALTER TABLE `product_sell_prices`
  ADD CONSTRAINT `ck_sellprice_sell_scope` CHECK (
    `sell_price` IS NULL OR `merchant_key` <> 0
  );

-- `ck_sellprice_any` refused a row where both prices were NULL, because such a
-- row asserted nothing. Now there are three things a row can assert, and a
-- merchant who has set only his selling price has said something real.
ALTER TABLE `product_sell_prices`
  DROP CONSTRAINT `ck_sellprice_any`;

ALTER TABLE `product_sell_prices`
  ADD CONSTRAINT `ck_sellprice_any` CHECK (
    `up_sell_price`    IS NOT NULL OR
    `cross_sell_price` IS NOT NULL OR
    `sell_price`       IS NOT NULL
  );

ALTER TABLE `product_sell_prices`
  DROP CONSTRAINT `ck_sellprice_positive`;

ALTER TABLE `product_sell_prices`
  ADD CONSTRAINT `ck_sellprice_positive` CHECK (
    (`up_sell_price`    IS NULL OR `up_sell_price`    >= 0) AND
    (`cross_sell_price` IS NULL OR `cross_sell_price` >= 0) AND
    (`sell_price`       IS NULL OR `sell_price`       >= 0)
  );

-- `fk_sellprice_merchant` still fires on a real merchant id and is simply not
-- exercised by a NULL one — MySQL never checks a FK whose child column is NULL.
-- It is left exactly as 024 created it.
--
-- `fk_sellprice_sku (sku_id, merchant_key) -> product_skus (id, merchant_key)`
-- keeps doing its job unchanged, and now does it on the platform side too: a
-- `merchant_key = 0` row can only point at a drop-shipping SKU, because those
-- are the only SKUs carrying `merchant_key = 0`. The brace that stopped a
-- merchant pricing another merchant's stock stops the platform pricing a
-- merchant's stock, for free.


-- ═════════════════════════════════════════════════════════════════════════════
-- 3. The country the price is denominated in
-- ═════════════════════════════════════════════════════════════════════════════
--
-- The floor and the auto-fill are per-COUNTRY, and reaching the country from a
-- price row means `product_sell_prices -> product_skus -> country_id`. That
-- join is fine on the write path (one row, once, behind a dialog) and wrong on
-- the read path, which prices a 50-row picker page.
--
-- `country_id` is denormalized onto the row for the same reason `product_id`
-- already is — one index range instead of a join on a hot path. It cannot
-- drift: a SKU's country is immutable in this schema (it is half of
-- `uq_sku_combo` and half of the composite lane FK), so the copy is of a value
-- that has no update path.
ALTER TABLE `product_sell_prices`
  ADD COLUMN `country_id` INT UNSIGNED NULL DEFAULT NULL AFTER `product_id`;

UPDATE `product_sell_prices` `p`
  JOIN `product_skus` `s` ON `s`.`id` = `p`.`sku_id`
   SET `p`.`country_id` = `s`.`country_id`
 WHERE `p`.`country_id` IS NULL;

ALTER TABLE `product_sell_prices`
  MODIFY COLUMN `country_id` INT UNSIGNED NOT NULL,
  ADD CONSTRAINT `fk_sellprice_country` FOREIGN KEY (`country_id`)
    REFERENCES `countries` (`id`) ON DELETE CASCADE;
