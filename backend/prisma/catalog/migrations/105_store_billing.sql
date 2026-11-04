-- 105 — Store billing (subscriptions + per-order fees).
--
-- Rules (owner, 2026-11-04):
--   * Every store gets 10 FREE orders per Cairo day. Past 10 the merchant pays
--       - no plan ............ 0.01 USD per extra order
--       - plan 'per_order' ... the plan's rate per extra order (replaces 0.01)
--       - plan 'monthly' ..... nothing extra (fixed fee charged every 30 days)
--   * Staff set the plan per merchant. A monthly plan charges on the day it is
--     set and every 30 days after.
--   * Orders are QUEUED when created; an hourly job charges the queue in bulk,
--     dropping orders that were deleted / cancelled / duplicated by then.
--   * A charge is a wallet_txn kind 'store_fee' (negative gross_base, no order),
--     it lowers the Available balance (journaled) and counts in Total Fees.
-- Re-runnable.

-- 1. The plan, one row per merchant. NULL row = default plan.
CREATE TABLE IF NOT EXISTS `store_subscriptions` (
  `merchant_id`    BIGINT UNSIGNED NOT NULL,
  `plan`           ENUM('per_order','monthly') NOT NULL,
  -- USD. per_order: price of ONE order past the free 10. monthly: price of a period.
  `amount`         DECIMAL(10,4) NOT NULL,
  `started_at`     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  -- monthly only: when the next period is charged. NULL for per_order.
  `next_charge_at` TIMESTAMP NULL,
  `set_by`         BIGINT UNSIGNED NULL,
  `updated_at`     TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`merchant_id`),
  KEY `idx_ss_due` (`plan`, `next_charge_at`),
  CONSTRAINT `ck_ss_amount` CHECK (`amount` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. The queue. One row per store-sourced order; UNIQUE(order_id) = idempotent.
CREATE TABLE IF NOT EXISTS `store_fee_queue` (
  `id`          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `merchant_id` BIGINT UNSIGNED NOT NULL,
  `order_id`    BIGINT UNSIGNED NOT NULL,
  -- The order's day in Africa/Cairo (the free-10 window).
  `day`         DATE NOT NULL,
  `created_at`  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `processed_at` TIMESTAMP NULL,
  -- 1 = counted (valid at processing time), 0 = dropped (deleted/cancelled).
  `counted`     TINYINT(1) NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_sfq_order` (`order_id`),
  KEY `idx_sfq_pending` (`processed_at`, `merchant_id`, `day`, `order_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. How many valid orders each merchant already has on each day. The free 10
--    is spent against this; maintained only by the hourly job.
CREATE TABLE IF NOT EXISTS `store_fee_days` (
  `merchant_id` BIGINT UNSIGNED NOT NULL,
  `day`         DATE NOT NULL,
  `counted`     INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`merchant_id`, `day`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. History shown on the merchant's Subscription tab (and to staff).
CREATE TABLE IF NOT EXISTS `store_fee_charges` (
  `id`            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `merchant_id`   BIGINT UNSIGNED NOT NULL,
  `kind`          ENUM('orders','monthly') NOT NULL,
  `plan`          ENUM('default','per_order','monthly') NOT NULL,
  `amount`        DECIMAL(12,4) NOT NULL,
  `orders`        INT UNSIGNED NOT NULL DEFAULT 0,
  `free_orders`   INT UNSIGNED NOT NULL DEFAULT 0,
  `rate`          DECIMAL(10,4) NULL,
  `wallet_txn_id` BIGINT UNSIGNED NULL,
  `note`          VARCHAR(500) NOT NULL,
  `created_at`    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_sfc_merchant` (`merchant_id`, `created_at`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. wallet_txn gains kind 'store_fee'.
ALTER TABLE `wallet_txn`
  MODIFY COLUMN `kind` ENUM('order','adjustment','payout','refund','commission','store_fee') NOT NULL DEFAULT 'order';

ALTER TABLE `wallet_txn`
  ADD CONSTRAINT `ck_wtxn_store_fee_shape` CHECK (
    `kind` <> 'store_fee' OR (`order_id` IS NULL AND `gross_base` < 0)
  );
