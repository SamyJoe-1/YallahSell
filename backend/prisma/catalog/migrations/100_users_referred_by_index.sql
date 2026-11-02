-- 100 — index for the Affiliate "Referred by" filter on /users and the referred
-- count (WHERE referred_by = ?). `referred_by` was display-only (unindexed) until
-- 099; it is now filtered, and users inserts are a handful per week. `users` is
-- the same database as the catalog, and the main Prisma history is not run with
-- `migrate deploy` here, so this rides the catalog runner. Re-runnable.
SET @c := (SELECT COUNT(*) FROM information_schema.STATISTICS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users'
             AND INDEX_NAME = 'users_referred_by_idx');
SET @s := IF(@c = 0,
  'CREATE INDEX `users_referred_by_idx` ON `users` (`referred_by`)',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;
