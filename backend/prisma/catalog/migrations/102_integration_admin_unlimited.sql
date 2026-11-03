-- 102 — admin-created integrations are exempt from `uq_int_combo`.
--
-- The one-per (user, country, type, market, fee profile) rule is a MERCHANT
-- guard. Staff must be able to attach several connections to the same profile.
--
-- `allow_multi` = 1 marks a row saved by an operator. `deleted_key` (the
-- generated column that scopes the unique key to live rows) now collapses to ''
-- only for live, non-multi rows; a multi row keys on its own id, so it never
-- collides with anything. Merchant rows keep the exact old behaviour.
-- Re-runnable.

SET @has_col := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'integrations' AND COLUMN_NAME = 'allow_multi'
);
SET @sql := IF(@has_col > 0, 'DO 0',
  'ALTER TABLE `integrations` ADD COLUMN `allow_multi` TINYINT(1) NOT NULL DEFAULT 0 AFTER `status`');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;

ALTER TABLE `integrations`
  MODIFY COLUMN `deleted_key` varchar(7) GENERATED ALWAYS AS
    (if((`deleted_at` is null and `allow_multi` = 0), '', `id`)) STORED;
