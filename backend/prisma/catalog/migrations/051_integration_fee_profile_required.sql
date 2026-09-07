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
--   1. Backfill every NULL to the country's PUBLIC standard profile for the
--      connection's market (`dropshipping` bundle for a drop-shipping
--      connection, `full_operation` for a services one). If a used country has
--      no such public profile the migration ABORTS with the offending ids —
--      the profile must be created first; we never invent a wrong one and we
--      never keep the NULL.
--
--   2. `fee_profile_id` → `NOT NULL`.
--
--   3. `uq_int_combo` gains `fee_profile_id`. Two services connections for the
--      same store/country/market that bill against DIFFERENT price lists are
--      now distinct configurations, not a duplicate — the operator asked for
--      the price list to discriminate a connection the same way country and
--      type already do. For drop-shipping the profile is deterministic from
--      country+market, so the key's behaviour there is unchanged.
--
--   4. `fk_int_profile` → `ON DELETE RESTRICT` (was `SET NULL`, now impossible
--      against a NOT NULL column, and wrong anyway — a profile a live
--      connection classifies orders by must not vanish under it). Mirrors
--      `fk_orders_profile` (016), which is RESTRICT for the same reason.
--
-- Guarded via information_schema + dynamic SQL, the idiom 018/025/027/033
-- settled on: the runner applies each file as one non-transactional script
-- (MySQL DDL auto-commits), so a half-failed file must re-run clean.

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Backfill NULLs to the market's public standard profile for the country.
-- ─────────────────────────────────────────────────────────────────────────────
UPDATE `integrations` i
JOIN `profile_fees` pf
  ON pf.`country_id` = i.`country_id`
 AND pf.`public` = 1
 AND pf.`operation` = CASE i.`market`
       WHEN 'dropshipping' THEN 'dropshipping'
       ELSE 'full_operation'
     END
SET i.`fee_profile_id` = pf.`id`
WHERE i.`fee_profile_id` IS NULL;

-- Any NULL left = a country in use has no public standard profile for its
-- market. Stop here — data must be fixed, not defaulted or left NULL.
SET @orphans := (
  SELECT GROUP_CONCAT(`id` ORDER BY `id`)
  FROM `integrations`
  WHERE `fee_profile_id` IS NULL AND `deleted_at` IS NULL
);
SET @msg := CONCAT(
  '051 aborted: integrations still have no fee profile (create the public ',
  'standard profile for their country/market first): ids ', @orphans
);
SET @stop := IF(@orphans IS NULL, 'DO 0',
  CONCAT("SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = ", QUOTE(@msg)));
PREPARE stmt FROM @stop; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- Soft-deleted rows may legitimately still be NULL (predate the pin and will
-- never intake again). Give them a deterministic non-NULL so the column can go
-- NOT NULL: any profile for their country, else the lowest profile id overall.
UPDATE `integrations` i
SET i.`fee_profile_id` = COALESCE(
  (SELECT pf.`id` FROM `profile_fees` pf
    WHERE pf.`country_id` = i.`country_id`
    ORDER BY pf.`public` DESC, pf.`id` ASC LIMIT 1),
  (SELECT `id` FROM `profile_fees` ORDER BY `id` ASC LIMIT 1)
)
WHERE i.`fee_profile_id` IS NULL;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Drop the FK so the column type and the ON DELETE rule can change.
-- ─────────────────────────────────────────────────────────────────────────────
SET @fk_exists := (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE()
    AND TABLE_NAME = 'integrations'
    AND CONSTRAINT_NAME = 'fk_int_profile'
);
SET @sql := IF(@fk_exists = 1,
  'ALTER TABLE `integrations` DROP FOREIGN KEY `fk_int_profile`', 'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Column → NOT NULL.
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
-- 4. Swap `uq_int_combo` to include `fee_profile_id`.
-- ─────────────────────────────────────────────────────────────────────────────
SET @combo_has_profile := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'integrations'
    AND INDEX_NAME = 'uq_int_combo'
    AND COLUMN_NAME = 'fee_profile_id'
);
SET @sql := IF(@combo_has_profile = 0,
  'ALTER TABLE `integrations` DROP INDEX `uq_int_combo`, ADD UNIQUE KEY `uq_int_combo` (`user_id`, `country_id`, `type`, `market`, `fee_profile_id`, `deleted_key`)',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. Re-add the FK as RESTRICT.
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
