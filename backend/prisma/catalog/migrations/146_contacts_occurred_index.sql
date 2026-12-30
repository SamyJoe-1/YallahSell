-- 146 - order_contacts (occurred_at, order_id).
--
-- Serves the Orders date type "Calls": orders with at least one call in the
-- window. The two existing date indexes start with order_id / agent_id, so a
-- bare date range had to visit every order.
--
-- Index only, no data change. Built online (agents keep logging calls). The
-- short lock wait makes it give up, instead of queueing calls behind it, when a
-- long query holds the table: just run it again.
-- Rollback: ALTER TABLE `order_contacts` DROP INDEX `idx_contacts_occurred`;
--
-- Re-runnable.

SET SESSION lock_wait_timeout = 5;

SET @c := (SELECT COUNT(*) FROM information_schema.STATISTICS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'order_contacts' AND INDEX_NAME = 'idx_contacts_occurred');
SET @s := IF(@c = 0,
  'ALTER TABLE `order_contacts` ADD INDEX `idx_contacts_occurred` (`occurred_at`, `order_id`), ALGORITHM=INPLACE, LOCK=NONE',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET SESSION lock_wait_timeout = DEFAULT;
