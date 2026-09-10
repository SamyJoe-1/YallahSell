-- 055_sheet_spreadsheet_title.sql — store the Google Sheets file name.
--
-- The `spreadsheet_id` column holds the raw opaque hash from the URL; the
-- sheet list currently shows that hash in the Store column when no store name
-- is set. After a successful Test run the verify service fetches the
-- spreadsheet's human-readable title (`properties.title` from the Sheets API)
-- — this column caches it so the list can display "My Orders — Jan" instead of
-- "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgVE2upms".
--
-- NULL until the first Test pass. Safe to re-run.

SET @col := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'integration_google_sheet'
    AND COLUMN_NAME = 'spreadsheet_title'
);
SET @sql := IF(@col = 0,
  'ALTER TABLE `integration_google_sheet` ADD COLUMN `spreadsheet_title` VARCHAR(255) NULL DEFAULT NULL AFTER `sheet_name`',
  'DO 0');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;
