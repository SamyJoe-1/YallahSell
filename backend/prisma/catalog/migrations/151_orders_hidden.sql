-- 151 - orders.hidden: hide an order from the Merchants Orders pages.
--
-- Read ONLY by those pages (/orders/merchants). No other list, report, wallet or
-- export looks at it. Set by the "Hide" bulk action on the same pages.
--
-- Additive, default 0, no data change, no index: it is one more check on rows the
-- queue already reads. INSTANT, with a short lock wait: if a long query holds the
-- table it gives up instead of queueing orders behind it. Just run it again.
-- Goes BEFORE the backend. Re-runnable.
-- Rollback: ALTER TABLE `orders` DROP COLUMN `hidden`;

SET SESSION lock_wait_timeout = 5;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'hidden');
SET @s := IF(@c = 0,
  'ALTER TABLE `orders` ADD COLUMN `hidden` TINYINT(1) NOT NULL DEFAULT 0, ALGORITHM=INSTANT',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET SESSION lock_wait_timeout = DEFAULT;
