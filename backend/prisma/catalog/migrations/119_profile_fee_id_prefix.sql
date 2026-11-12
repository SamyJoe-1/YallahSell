-- 119_profile_fee_id_prefix.sql — an optional ID prefix on a fee profile.
--
-- WHY
--   A profile can stamp its orders with a short code ("C", "CS-") shown BEFORE the
--   numeric id: in the Orders table, in the quick-view pop-up, in the exported
--   sheet, and as the Customer Reference pushed to QS. Search finds an order by
--   either "C8000003" or "8000003".
--
-- SHAPE
--   profile_fees.id_prefix — NULL by default (= no prefix, today's behaviour).
--   NOTHING on `orders` changes: orders.id stays the numeric PK, every join and
--   foreign key is untouched. The prefix is READ through the order's existing
--   fee_profile_id / drop_profile_id, so it needs no backfill.
--
-- RULES (ck_pfees_id_prefix is the backstop for order-prefix.ts):
--   1..5 chars of [A-Za-z0-9-], at least one letter, never ends with a digit.
--
-- No index: the table holds tens of rows and is read whole (cached).
--
-- ▲ RE-RUNNABLE (guarded on information_schema). Apply with
--   `npm run catalog:migrate` — NEVER with --baseline.

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'profile_fees'
             AND COLUMN_NAME = 'id_prefix');
SET @s := IF(@c = 0,
  'ALTER TABLE `profile_fees` ADD COLUMN `id_prefix` varchar(5) NULL DEFAULT NULL',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'profile_fees'
             AND CONSTRAINT_NAME = 'ck_pfees_id_prefix');
SET @s := IF(@c = 0,
  'ALTER TABLE `profile_fees` ADD CONSTRAINT `ck_pfees_id_prefix` CHECK (`id_prefix` IS NULL OR (`id_prefix` REGEXP ''^[A-Za-z0-9-]{1,5}$'' AND `id_prefix` REGEXP ''[A-Za-z]'' AND `id_prefix` NOT REGEXP ''[0-9]$''))',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;
