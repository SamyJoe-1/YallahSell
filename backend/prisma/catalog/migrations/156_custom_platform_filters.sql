-- 156 - custom_platform_feeds.filters_json: which products a store's Products Feed sends.
--
-- NULL = no filter = every drop-shipping product, exactly as before, so no existing store
-- changes. {"search","type","countries","categoryIds","availability"} otherwise.
--
-- Added at the END, so it is INSTANT: no table copy. Re-runnable. Goes BEFORE the backend.
-- (152-154 belong to mixed orders and are independent of this one.)
-- Rollback: ALTER TABLE custom_platform_feeds DROP COLUMN filters_json;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'custom_platform_feeds'
             AND COLUMN_NAME = 'filters_json');
SET @s := IF(@c = 0,
  'ALTER TABLE `custom_platform_feeds` ADD COLUMN `filters_json` JSON NULL, ALGORITHM=INSTANT',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;
