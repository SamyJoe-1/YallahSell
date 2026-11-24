-- 124_client_stats_cod_sort.sql — index for the Clients table's DEFAULT sort (COD, biggest first).
--
-- WHY ONLY COD
--   COD is the default order of every Clients page, so it is the hot path and gets an
--   index: (is_hidden, cod_usd, client_id) for staff, (merchant_id, cod_usd, client_id)
--   for a merchant. The other sortable columns (Cancelled / Confirmed / Delivered /
--   Returned) are user-chosen, read far less than the table is written, and sort the
--   already-filtered tab set — so they are deliberately NOT indexed (an index per
--   counter would tax every order status write). Creation sorts on the client id,
--   which the primary key already orders.
--
-- ▲ RE-RUNNABLE. Apply with `npm run catalog:migrate` — NEVER with --baseline.

SET @c := (SELECT COUNT(*) FROM information_schema.STATISTICS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'client_stats' AND INDEX_NAME = 'idx_cs_cod');
SET @s := IF(@c = 0,
  'ALTER TABLE `client_stats` ADD INDEX `idx_cs_cod` (`is_hidden`, `cod_usd`, `client_id`)',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.STATISTICS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'client_merchant_stats' AND INDEX_NAME = 'idx_cms_cod');
SET @s := IF(@c = 0,
  'ALTER TABLE `client_merchant_stats` ADD INDEX `idx_cms_cod` (`merchant_id`, `cod_usd`, `client_id`)',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;
