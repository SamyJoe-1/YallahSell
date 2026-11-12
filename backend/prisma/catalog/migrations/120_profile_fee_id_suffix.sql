-- 120_profile_fee_id_suffix.sql — Optional ID suffix on a fee profile.
--
-- Mirror of 119_profile_fee_id_prefix.sql: same character rules, appended
-- AFTER the numeric order id instead of in front. The displayed reference
-- becomes {prefix}{id}{suffix}, e.g. "C8000003-SA".
--
-- Rules (enforced by both the service and this constraint):
--   • 1–5 chars of [A-Za-z0-9-]
--   • at least one letter (digit/hyphen-only is refused)
--   • never ends with a digit (makes the suffix visually unambiguous in the
--     exported sheet and in QS reference matching)
--
-- Re-runnable via the prepared-statement pattern (MySQL 8+).

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'profile_fees'
             AND COLUMN_NAME = 'id_suffix');
SET @s := IF(@c = 0,
  'ALTER TABLE `profile_fees` ADD COLUMN `id_suffix` varchar(5) NULL DEFAULT NULL AFTER `id_prefix`',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- CHECK constraint (idempotent via information_schema probe).
SET @c := (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
   WHERE TABLE_SCHEMA = DATABASE()
     AND TABLE_NAME   = 'profile_fees'
     AND CONSTRAINT_NAME = 'ck_pfees_id_suffix');
SET @s := IF(@c = 0,
  'ALTER TABLE `profile_fees` ADD CONSTRAINT `ck_pfees_id_suffix` CHECK (`id_suffix` IS NULL OR (`id_suffix` REGEXP ''^[A-Za-z0-9-]{1,5}$'' AND `id_suffix` REGEXP ''[A-Za-z]'' AND `id_suffix` NOT REGEXP ''[0-9]$''))',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;
