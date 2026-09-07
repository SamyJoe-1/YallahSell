-- 051_integration_fee_profile_required.sql — `integrations.fee_profile_id` is
-- now MANDATORY, part of the duplicate key, and its profile is un-deletable.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHY
-- ═════════════════════════════════════════════════════════════════════════════
-- 033 added `fee_profile_id` as a NULLABLE convenience pin. 047 then wired the
-- intake pipeline: every order that arrives through an integration is
-- classified — drop-shipping vs call-centre vs full-operation vs logistics —
-- from the connection's fee profile. A NULL there means an inbound order whose
-- operation type cannot be determined. That is not an acceptable state, so:
--
--   1. Backfill every NULL to a real profile, preferring the country's PUBLIC
--      standard profile for the connection's market (`dropshipping` bundle for
--      a drop-shipping connection, `full_operation` for a services one) and
--      falling back through: any public profile of the right operation class,
--      any profile for that country, the lowest profile id overall. Only a
--      database with integrations but ZERO fee profiles cannot be backfilled —
--      the NOT NULL step then fails loudly, which is correct.
--
--   2. `fee_profile_id` → `NOT NULL`.
--
--   3. `uq_int_combo` gains `fee_profile_id`. Two services connections for the
--      same store/country/market that bill against DIFFERENT price lists are
--      now distinct configurations, not a duplicate. For drop-shipping the
--      profile is deterministic from country+market, so behaviour there is
--      unchanged.
--
--   4. `fk_int_profile` → `ON DELETE RESTRICT` (was `SET NULL`, now impossible
--      against a NOT NULL column, and wrong anyway — a profile a live
--      connection classifies orders by must not vanish under it). Mirrors
--      `fk_orders_profile` (016).
--
-- Every structural step is guarded through information_schema + dynamic
-- `ALTER` — the 018/025/027/033 idiom — so a half-applied file re-runs clean.
-- No `SIGNAL`, no compound blocks: MariaDB rejects both inside the prepared
-- protocol the migration runner uses (error 1295).

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Backfill every NULL, deterministically. Idempotent: only touches NULLs.
-- ─────────────────────────────────────────────────────────────────────────────
UPDATE `integrations` i
SET i.`fee_profile_id` = COALESCE(
  -- the country's public standard profile for this market
  (SELECT pf.`id` FROM `profile_fees` pf
    WHERE pf.`country_id` = i.`country_id`
      AND pf.`public` = 1
      AND ( (i.`market` =  'dropshipping' AND pf.`operation` =  'dropshipping')
         OR (i.`market` <> 'dropshipping' AND pf.`operation` <> 'dropshipping') )
    ORDER BY (pf.`operation` = 'full_operation') DESC, pf.`id` ASC
    LIMIT 1),
  -- any profile of the right operation class for this country
  (SELECT pf.`id` FROM `profile_fees` pf
    WHERE pf.`country_id` = i.`country_id`
      AND ( (i.`market` =  'dropshipping' AND pf.`operation` =  'dropshipping')
         OR (i.`market` <> 'dropshipping' AND pf.`operation` <> 'dropshipping') )
    ORDER BY pf.`public` DESC, pf.`id` ASC
    LIMIT 1),
  -- any profile at all for this country
  (SELECT pf.`id` FROM `profile_fees` pf
    WHERE pf.`country_id` = i.`country_id`
    ORDER BY pf.`public` DESC, pf.`id` ASC
    LIMIT 1),
  -- last resort: the lowest profile id in the table
  (SELECT `id` FROM `profile_fees` ORDER BY `id` ASC LIMIT 1)
)
WHERE i.`fee_profile_id` IS NULL;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Drop the FK while it is still ON DELETE SET NULL, so the column type and
--    the delete rule can change.
-- ─────────────────────────────────────────────────────────────────────────────
SET @drop_fk := (
  SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE()
    AND TABLE_NAME = 'integrations'
    AND CONSTRAINT_NAME = 'fk_int_profile'
    AND DELETE_RULE = 'SET NULL'
);
SET @sql := IF(@drop_fk = 1,
  'ALTER TABLE `integrations` DROP FOREIGN KEY `fk_int_profile`', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Column -> NOT NULL (only if still nullable).
-- ─────────────────────────────────────────────────────────────────────────────
SET @is_nullable := (
  SELECT `IS_NULLABLE` FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'integrations'
    AND COLUMN_NAME = 'fee_profile_id'
);
SET @sql := IF(@is_nullable = 'YES',
  'ALTER TABLE `integrations` MODIFY `fee_profile_id` INT UNSIGNED NOT NULL',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. Add `fee_profile_id` to `uq_int_combo` (only if not already a member).
--    Two branches so a prior partial run that dropped the index still recovers.
-- ─────────────────────────────────────────────────────────────────────────────
SET @combo_has_profile := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'integrations'
    AND INDEX_NAME = 'uq_int_combo'
    AND COLUMN_NAME = 'fee_profile_id'
);
SET @combo_exists := (
  SELECT COUNT(DISTINCT INDEX_NAME) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'integrations'
    AND INDEX_NAME = 'uq_int_combo'
);
SET @sql := CASE
  WHEN @combo_has_profile > 0 THEN 'DO 0'
  WHEN @combo_exists > 0 THEN
    'ALTER TABLE `integrations` DROP INDEX `uq_int_combo`, ADD UNIQUE KEY `uq_int_combo` (`user_id`, `country_id`, `type`, `market`, `fee_profile_id`, `deleted_key`)'
  ELSE
    'ALTER TABLE `integrations` ADD UNIQUE KEY `uq_int_combo` (`user_id`, `country_id`, `type`, `market`, `fee_profile_id`, `deleted_key`)'
END;
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. (Re)create the FK as RESTRICT (only if absent).
-- ─────────────────────────────────────────────────────────────────────────────
SET @fk_exists := (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE()
    AND TABLE_NAME = 'integrations'
    AND CONSTRAINT_NAME = 'fk_int_profile'
);
SET @sql := IF(@fk_exists = 0,
  'ALTER TABLE `integrations` ADD CONSTRAINT `fk_int_profile` FOREIGN KEY (`fee_profile_id`) REFERENCES `profile_fees` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
