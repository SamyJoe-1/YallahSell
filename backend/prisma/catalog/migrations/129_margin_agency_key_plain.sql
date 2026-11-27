-- 129 — margin_profiles.agency_key: generated -> plain (corrects 128).
--
-- 128 made agency_key a STORED GENERATED column. Prismas create/upsert sends
-- every scalar (including the @default(0) of a generated column), and MySQL
-- refuses an explicit value for a generated column (The value specified for
-- generated column ... is not allowed). merchant_key on this table is the
-- precedent: a plain BIGINT NOT NULL DEFAULT 0 kept honest by a CHECK
-- (merchant_key = IFNULL(merchant_id, 0)). Same here.
-- Re-runnable.

-- 1. The country FK needs an index on country_id at every moment: add a plain one,
--    then drop the composite unique key that references the column.
SET @c := (SELECT COUNT(*) FROM information_schema.STATISTICS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'margin_profiles' AND INDEX_NAME = 'idx_margin_country');
SET @s := IF(@c = 0, 'CREATE INDEX `idx_margin_country` ON `margin_profiles` (`country_id`)', 'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.STATISTICS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'margin_profiles' AND INDEX_NAME = 'uq_margin_country_owner');
SET @s := IF(@c > 0, 'ALTER TABLE `margin_profiles` DROP INDEX `uq_margin_country_owner`', 'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 2. Replace the generated column with a plain one (only if it IS generated).
SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'margin_profiles' AND COLUMN_NAME = 'agency_key'
             AND GENERATION_EXPRESSION <> '');
SET @s := IF(@c > 0, 'ALTER TABLE `margin_profiles` DROP COLUMN `agency_key`', 'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'margin_profiles' AND COLUMN_NAME = 'agency_key');
SET @s := IF(@c = 0, 'ALTER TABLE `margin_profiles` ADD COLUMN `agency_key` BIGINT NOT NULL DEFAULT 0 AFTER `agency_id`', 'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 3. Backfill (no agency rows exist yet, harmless) + the honesty CHECK.
UPDATE `margin_profiles` SET `agency_key` = IFNULL(`agency_id`, 0) WHERE `agency_key` <> IFNULL(`agency_id`, 0);

SET @c := (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'margin_profiles' AND CONSTRAINT_NAME = 'ck_margin_agency_key');
SET @s := IF(@c = 0, 'ALTER TABLE `margin_profiles` ADD CONSTRAINT `ck_margin_agency_key` CHECK (`agency_key` = IFNULL(`agency_id`, 0))', 'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- 4. The unique key again.
SET @c := (SELECT COUNT(*) FROM information_schema.STATISTICS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'margin_profiles' AND INDEX_NAME = 'uq_margin_country_owner');
SET @s := IF(@c = 0, 'ALTER TABLE `margin_profiles` ADD UNIQUE KEY `uq_margin_country_owner` (`country_id`, `merchant_key`, `agency_key`)', 'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;
