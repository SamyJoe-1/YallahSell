-- 043_primary_margin.sql — the PRIMARY (drop-shipping) line gets the same kind
-- of configured pricing that 035 gave up-sell / cross-sell, and it lives on the
-- SAME per-country table (`margin_profiles`, 037).
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHAT A PRIMARY LINE COSTS, AS OF THIS MIGRATION
-- ═════════════════════════════════════════════════════════════════════════════
-- The suggested selling price of a drop-shipping PRIMARY line resolves in three
-- steps, first hit wins:
--
--   1. product_sell_prices.sell_price for (merchant_key = 0, sku)   ── configured
--   2. margin_profiles.primary_margin applied to (cost + operation) ── calculated
--   3. cost + operation                                             ── base
--
--   cost      = product_skus.trader_price   (our landed cost, our % already in)
--   operation = country_fees.delivery_fee + country_fees.callcenter_fee
--
-- `primary_margin` is a JSON policy, one of:
--
--   • flat   {"mode":"percent","value":"20.00"}      → base × 1.20
--            {"mode":"fixed","value":"5.00"}         → base + 5
--   • banded {"bands":[
--              {"min":"1","max":"25","mode":"percent","value":"20.00"},
--              {"min":"26","max":"50","mode":"fixed","value":"5.00"}
--            ]}
--            The band is chosen by where the PRODUCT PRICE (trader_price, NOT
--            cost + operation) falls; the chosen margin is then applied to
--            (cost + operation) exactly like the flat case. FIRST match wins at
--            read time; the Margin Profiles form REFUSES to save bands that
--            overlap, so there is only ever one match anyway — first-match is
--            the safety net, not the design.
--   • NULL   no policy → the price is just cost + operation.
--
-- Amounts inside the JSON are STRINGS, never JSON numbers: 12.10 round-trips
-- through JSON.parse as 12.099999999999999 and these get multiplied by order
-- volume. Same rule `profile_fees.details` (013) already follows.
--
-- The computed suggestion is rounded to ONE decimal place (owner's call —
-- 20.6212 → 20.6). The floor a primary selling price may not go below is
-- `cost + operation`, unrounded.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHAT THIS DOES NOT TOUCH
-- ═════════════════════════════════════════════════════════════════════════════
-- • `merchant_profit` / `system_fee` / `auto_uplift` on this table stay exactly
--   as 037 left them, read ONLY by the up-sell / cross-sell path
--   (SellRulesService.derive). The primary path is a separate calculation and
--   does not consult them.
-- • `orders.primary_total` stays the marketer's own declared COD. No order or
--   order_item column changes here — a primary order line still carries NO unit
--   price (`ck_items_price`). The calculation above is a SUGGESTION shown when a
--   primary line is added; it is not stored on the line.


-- ═════════════════════════════════════════════════════════════════════════════
-- 1. margin_profiles.primary_margin — the per-country primary policy
-- ═════════════════════════════════════════════════════════════════════════════
-- Guarded through information_schema + PREPARE so the file is safe to re-run in
-- any state (MySQL 8 rejects `ADD COLUMN IF NOT EXISTS`).
SET @c := (SELECT COUNT(*) FROM information_schema.columns
            WHERE table_schema = DATABASE() AND table_name = 'margin_profiles'
              AND column_name = 'primary_margin');
SET @ddl := IF(@c = 0,
  'ALTER TABLE `margin_profiles` ADD COLUMN `primary_margin` JSON DEFAULT NULL AFTER `auto_uplift`',
  'DO 0');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;


-- ═════════════════════════════════════════════════════════════════════════════
-- 2. product_sell_prices — a drop-shipping SKU may now carry `sell_price`
-- ═════════════════════════════════════════════════════════════════════════════
-- 035 added `ck_sellprice_sell_scope` (`sell_price IS NULL OR merchant_key <> 0`)
-- to REFUSE a per-SKU selling price on drop-shipping rows, on the reasoning that
-- the primary selling price was only ever the order-level `orders.primary_total`.
--
-- That is now deliberately reversed: a drop-shipping SKU CAN have a configured
-- primary selling price (step 1 of the resolution above), set on the product's
-- Pricing dialog. `orders.primary_total` is unaffected — it remains the
-- marketer's declared COD; the per-SKU price only pre-fills the suggestion when
-- a primary line is added.
--
-- The constraint is simply dropped. `ck_sellprice_positive` still bounds
-- `sell_price >= 0`; `ck_sellprice_any` still refuses an all-NULL row;
-- `fk_sellprice_sku (sku_id, merchant_key)` still guarantees a `merchant_key = 0`
-- row can only point at a drop-shipping SKU. Nothing else referenced this check.
-- `DROP CONSTRAINT` (not `DROP CHECK`): the portable spelling. MariaDB
-- (>= 10.2.22) does not accept `DROP CHECK`; MySQL 8.0.19+ accepts both. Guarded
-- through information_schema + PREPARE so a second run is a no-op.
SET @c := (SELECT COUNT(*) FROM information_schema.table_constraints
            WHERE table_schema = DATABASE() AND table_name = 'product_sell_prices'
              AND constraint_name = 'ck_sellprice_sell_scope'
              AND constraint_type = 'CHECK');
SET @ddl := IF(@c = 1,
  'ALTER TABLE `product_sell_prices` DROP CONSTRAINT `ck_sellprice_sell_scope`',
  'DO 0');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
