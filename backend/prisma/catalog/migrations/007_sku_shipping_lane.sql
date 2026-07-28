-- ═════════════════════════════════════════════════════════════════════════════
-- 007 — The SKU picks its LANE, not its origin country
-- ═════════════════════════════════════════════════════════════════════════════
--
-- WHY THIS EXISTS
--
-- Before 007, "Ships From / Dispatch / Delivery" was resolved once per COUNTRY
-- OFFER: `product_country_offers.ships_from_country_id` chose the lane and every
-- SKU under that offer inherited it. `product_skus.ships_from_country_id` was
-- added as an escape hatch and then never read by the API — so two SKUs selling
-- into KSA, one arriving from UAE and one already sitting in KSA, rendered the
-- SAME dispatch and delivery times. That is wrong, and it is wrong at the level
-- of what the row MEANS, not at the level of a missing `if`.
--
-- The unit that owns a transit time is the LANE. A SKU is physical stock in one
-- place moving to one destination: it IS a lane instance. So the SKU points at
-- the lane directly and `ships_from` stops being a second, competing source of
-- truth that can silently disagree with the durations shown next to it.
--
-- THE CONSTRAINT THAT MATTERS
--
-- A SKU selling into KSA must only be assignable to a lane whose destination is
-- KSA. Enforcing that in the admin form's dropdown is not enforcing it: a
-- mistyped mutation, a bulk import, or a future service still writes garbage.
-- So it is enforced by MySQL, using the same composite-FK trick that already
-- guarantees a SKU cannot exist without its offer (`fk_sku_offer`):
--
--   shipping_lanes  UNIQUE (id, to_country_id)
--   product_skus    FK (shipping_lane_id, country_id)
--                     -> shipping_lanes (id, to_country_id)
--
-- The FK carries `country_id` into the reference, so the only lanes the row can
-- ever hold are the ones whose `to_country_id` equals the SKU's own country.
-- Cross-destination assignment becomes unrepresentable, not merely discouraged.
--
-- IDEMPOTENT: safe to re-run. Each step guards on information_schema.
--

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. shipping_lanes gains a surrogate PK
-- ─────────────────────────────────────────────────────────────────────────────
--
-- The route (from, to) stays UNIQUE — it was the PK and it is still the natural
-- key; nothing may create two lanes for the same route. But a two-column PK is
-- a poor FK target for a hot child table, and the route pair cannot express the
-- destination guard above. So `id` becomes the PK and the route demotes to a
-- unique index. Same guarantees, narrower reference.
--
-- MySQL requires an AUTO_INCREMENT column to be a key the instant it is added,
-- which is why the drop, the add, and the new PRIMARY KEY are one statement.
--
SET @has_id := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'shipping_lanes'
    AND COLUMN_NAME = 'id'
);

SET @sql := IF(@has_id = 0,
  'ALTER TABLE `shipping_lanes`
     DROP PRIMARY KEY,
     ADD COLUMN `id` INT UNSIGNED NOT NULL AUTO_INCREMENT FIRST,
     ADD PRIMARY KEY (`id`),
     ADD UNIQUE KEY `uq_lane_route` (`from_country_id`, `to_country_id`),
     ADD UNIQUE KEY `uq_lane_id_to` (`id`, `to_country_id`)',
  'SELECT "007.1 skipped: shipping_lanes.id already present"'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;


-- ─────────────────────────────────────────────────────────────────────────────
-- 2. product_skus.shipping_lane_id
-- ─────────────────────────────────────────────────────────────────────────────
--
-- NULLable on purpose, and it is not a "we'll tighten it later" nullable:
--
--   NULL  = inherit the offer's lane. This is the overwhelmingly common case —
--           a destination reachable from exactly one origin, where forcing every
--           SKU row to restate the same lane id is duplication that can drift.
--   SET   = this SKU genuinely ships from somewhere other than the offer default
--           (your case: SKU #1 from UAE, SKU #2 already inside KSA).
--
-- Same inheritance shape as `trader_price` / the fee overrides: the parent holds
-- the default, the child overrides only when reality differs.
--
SET @has_lane := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'product_skus'
    AND COLUMN_NAME = 'shipping_lane_id'
);

SET @sql := IF(@has_lane = 0,
  'ALTER TABLE `product_skus`
     ADD COLUMN `shipping_lane_id` INT UNSIGNED NULL AFTER `ships_from_country_id`,
     ADD KEY `idx_sku_lane` (`shipping_lane_id`, `country_id`)',
  'SELECT "007.2 skipped: product_skus.shipping_lane_id already present"'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;


-- ─────────────────────────────────────────────────────────────────────────────
-- 3. BACKFILL — before the FK, or the FK validation fails on legacy rows
-- ─────────────────────────────────────────────────────────────────────────────
--
-- Resolve each existing SKU's effective origin exactly the way the service did
-- (SKU override, else offer default) and pin the matching lane. Rows with no
-- configured lane for their route stay NULL and fall back at read time — the
-- same honest-degradation rule as `country_fees` (a missing lane must not hide
-- the country; it shows defaults and logs).
--
UPDATE `product_skus` s
  JOIN `product_country_offers` o
    ON o.`product_id` = s.`product_id`
   AND o.`country_id` = s.`country_id`
  JOIN `shipping_lanes` l
    ON l.`from_country_id` = COALESCE(s.`ships_from_country_id`, o.`ships_from_country_id`)
   AND l.`to_country_id`   = s.`country_id`
SET s.`shipping_lane_id` = l.`id`
WHERE s.`shipping_lane_id` IS NULL;


-- ─────────────────────────────────────────────────────────────────────────────
-- 4. The destination-guard FK
-- ─────────────────────────────────────────────────────────────────────────────
--
-- ON DELETE RESTRICT: a lane with stock assigned to it is not deletable. The
-- alternative (SET NULL) would silently reroute live inventory to the offer
-- default the moment an admin deletes a lane — a stock-location change nobody
-- authorised. Deactivate a lane (`active = 0`) to retire it; deleting one that
-- is in use should fail loudly.
--
SET @has_fk := (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE()
    AND TABLE_NAME = 'product_skus'
    AND CONSTRAINT_NAME = 'fk_sku_lane'
);

SET @sql := IF(@has_fk = 0,
  'ALTER TABLE `product_skus`
     ADD CONSTRAINT `fk_sku_lane`
       FOREIGN KEY (`shipping_lane_id`, `country_id`)
       REFERENCES `shipping_lanes` (`id`, `to_country_id`)
       ON DELETE RESTRICT ON UPDATE CASCADE',
  'SELECT "007.4 skipped: fk_sku_lane already present"'
);
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;


-- ─────────────────────────────────────────────────────────────────────────────
-- 5. VERIFY — run these by hand after applying
-- ─────────────────────────────────────────────────────────────────────────────
--
--   -- every lane now has an id, route still unique:
--   SELECT l.id, f.code AS ships_from, t.code AS sells_into,
--          l.dispatch_min_days, l.dispatch_max_days,
--          l.delivery_min_days, l.delivery_max_days, l.active
--   FROM shipping_lanes l
--   JOIN countries f ON f.id = l.from_country_id
--   JOIN countries t ON t.id = l.to_country_id
--   ORDER BY t.code, f.code;
--
--   -- the lanes selectable for a SKU sold into SA (this is the admin dropdown):
--   SELECT l.id, f.code AS ships_from, l.dispatch_min_days, l.dispatch_max_days,
--          l.delivery_min_days, l.delivery_max_days
--   FROM shipping_lanes l
--   JOIN countries f ON f.id = l.from_country_id
--   JOIN countries t ON t.id = l.to_country_id
--   WHERE t.code = 'SA' AND l.active = 1;
--
--   -- proof the guard bites (must ERROR 1452, not succeed):
--   --   UPDATE product_skus SET shipping_lane_id = <a lane whose to_country != SA>
--   --   WHERE id = <an SA sku>;
--
