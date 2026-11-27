-- 128 — Agency fee profiles + agency margin profiles (spec docs/agency/ P4).
--
-- An AGENCY profile is a private-looking row owned by one agency: for that
-- agency's merchants it REPLACES the public profile of the same (country,
-- operation) at order creation (see OrderCreateService). It is never
-- selectable anywhere (pickers filter `agency_id IS NULL`).
--
-- profile_fees : agency_id + generated agency_key; one agency profile per
--                (country, operation, agency); an agency row is never public.
-- margin_profiles : agency_id + generated agency_key; one row per
--                (country, merchant_key, agency_key); a row is owned by a
--                merchant XOR an agency, never both.
-- Fully re-runnable (information_schema guards — MySQL 8 has no ADD COLUMN IF NOT EXISTS).

-- ── profile_fees.agency_id ───────────────────────────────────────────────────
SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'profile_fees' AND COLUMN_NAME = 'agency_id');
SET @s := IF(@c = 0, 'ALTER TABLE `profile_fees` ADD COLUMN `agency_id` BIGINT NULL', 'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'profile_fees' AND COLUMN_NAME = 'agency_key');
SET @s := IF(@c = 0,
  'ALTER TABLE `profile_fees` ADD COLUMN `agency_key` VARCHAR(40) GENERATED ALWAYS AS (IF(`agency_id` IS NULL, NULL, CONCAT(`agency_id`, '':'', `operation`))) STORED',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.STATISTICS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'profile_fees' AND INDEX_NAME = 'uq_pfees_agency');
SET @s := IF(@c = 0, 'ALTER TABLE `profile_fees` ADD UNIQUE KEY `uq_pfees_agency` (`country_id`, `agency_key`)', 'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.STATISTICS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'profile_fees' AND INDEX_NAME = 'idx_pfees_agency');
SET @s := IF(@c = 0, 'CREATE INDEX `idx_pfees_agency` ON `profile_fees` (`agency_id`)', 'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'profile_fees' AND CONSTRAINT_NAME = 'ck_pfees_agency');
SET @s := IF(@c = 0, 'ALTER TABLE `profile_fees` ADD CONSTRAINT `ck_pfees_agency` CHECK (`agency_id` IS NULL OR `public` = 0)', 'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ── margin_profiles.agency_id ────────────────────────────────────────────────
SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'margin_profiles' AND COLUMN_NAME = 'agency_id');
SET @s := IF(@c = 0, 'ALTER TABLE `margin_profiles` ADD COLUMN `agency_id` BIGINT NULL AFTER `merchant_key`', 'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'margin_profiles' AND COLUMN_NAME = 'agency_key');
SET @s := IF(@c = 0,
  'ALTER TABLE `margin_profiles` ADD COLUMN `agency_key` BIGINT GENERATED ALWAYS AS (COALESCE(`agency_id`, 0)) STORED AFTER `agency_id`',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'margin_profiles' AND CONSTRAINT_NAME = 'ck_margin_owner');
SET @s := IF(@c = 0, 'ALTER TABLE `margin_profiles` ADD CONSTRAINT `ck_margin_owner` CHECK (`merchant_id` IS NULL OR `agency_id` IS NULL)', 'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- New uniqueness: one row per (country, merchant_key, agency_key). Create the
-- new key BEFORE dropping the old one. The country FK needs an index on
-- country_id at every moment, which the new composite key provides.
SET @c := (SELECT COUNT(*) FROM information_schema.STATISTICS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'margin_profiles' AND INDEX_NAME = 'uq_margin_country_owner');
SET @s := IF(@c = 0, 'ALTER TABLE `margin_profiles` ADD UNIQUE KEY `uq_margin_country_owner` (`country_id`, `merchant_key`, `agency_key`)', 'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.STATISTICS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'margin_profiles' AND INDEX_NAME = 'uq_margin_country_merchant');
SET @s := IF(@c > 0, 'ALTER TABLE `margin_profiles` DROP INDEX `uq_margin_country_merchant`', 'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;
