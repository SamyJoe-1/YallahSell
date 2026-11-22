-- 122_fee_waiver.sql — per-account "free of fees" orders (manual, default OFF).
--
-- WHY
--   An admin grants an account N fee-free orders (Users → Edit → Access). Each
--   order created while the grant has slots left is marked `orders.fee_free`
--   and FROZEN that way: it accrues no `order_fees` and settles with no
--   delivery / RTO / call-center leg. Counting happens at CREATION, so the
--   grant is one atomic step and never changes retroactively.
--
-- HOT PATH
--   • Account has no row / enabled = 0 (everyone by default): ZERO extra queries
--     on order creation — the waiver is read from the cached identity.
--   • Enabled: one `SELECT … FOR UPDATE` on this account's single row per
--     BATCH (a +300 bulk push is one lock, not 300), then one UPDATE.
--   • `free_left` hitting 0 flips `enabled` to 0 in the same statement, so a
--     spent account goes back to the zero-cost path by itself.
--   • Free orders SKIP the profile_fees lookup inside accrue*, so they are
--     cheaper than paid ones.
--
-- No FK to users: rows are written only by the admin save and the grant step,
-- users are soft-deleted, and a FK would put a lock on `users` into the hot path.
--
-- ▲ RE-RUNNABLE. Apply with `npm run catalog:migrate` — NEVER with --baseline.

CREATE TABLE IF NOT EXISTS `user_fee_waiver` (
  `user_id`    bigint NOT NULL,
  `enabled`    tinyint(1) NOT NULL DEFAULT 0,
  `free_left`  int unsigned NOT NULL DEFAULT 0,
  `granted`    int unsigned NOT NULL DEFAULT 0,
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders'
             AND COLUMN_NAME = 'fee_free');
SET @s := IF(@c = 0,
  'ALTER TABLE `orders` ADD COLUMN `fee_free` tinyint(1) NOT NULL DEFAULT 0',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;
