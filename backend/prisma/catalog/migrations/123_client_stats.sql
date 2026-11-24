-- 123_client_stats.sql — per-client order rollup behind the Clients section.
--
-- WHY
--   The Clients pages show, per customer: how many orders, how many confirmed /
--   cancelled / delivered / returned, the COD of the live ones, delivered
--   sales, the latest order, and which merchants the customer ordered from.
--   Computing that from `orders` on every page view is a GROUP BY per row; a
--   pre-summed row per client turns each list page into one indexed read.
--
-- HOW IT STAYS EXACT
--   No triggers, no +1/-1 counters. `ClientStatsService.sync(clientIds)`
--   RE-DERIVES a client's numbers from its orders (idx_orders_client) inside one
--   transaction that locks the `client_stats` rows, so two syncs of one client
--   serialise and a redundant or missed call can never drift the totals. It is
--   fired from the same `touch()` hook every order write already calls, and a
--   nightly reconcile heals anything that slipped past.
--
-- TWO TABLES
--   client_stats           one row per client, ALL merchants summed (staff view)
--                          + the Hidden flag (staff-only, so it lives here and
--                          the shared `clients` table is left untouched).
--   client_merchant_stats  one row per (client, merchant), so a merchant sees
--                          only the numbers of HIS orders and the merchants
--                          pop-up needs no scan.
--
-- DEFINITIONS (shared by both tables; duplicated + soft-deleted orders ignored)
--   total      every live, non-duplicated order
--   confirmed  status IN (confirmed, wfd, dip, delivered, returned)
--   cancelled  status = cancelled
--   delivered  status = delivered
--   returned   status = returned
--   active     status IN (pending, processing, no_answer, delayed, confirmed, wfd, dip)
--   cod_usd    COALESCE(final_total, grand_total) / exchange_rate over orders
--              whose status IN (confirmed, wfd, dip, delivered) — i.e. confirmed
--              and neither returned nor cancelled
--   sales_usd  the same figure over delivered orders only
--   is_junk    total > 0 AND cancelled = total
--
-- No FK to clients/users: rows are written only by the sync, `clients` is
-- soft-deleted, and a FK would put a lock on `clients` into the order hot path.
--
-- ▲ RE-RUNNABLE. Apply with `npm run catalog:migrate` — NEVER with --baseline.

CREATE TABLE IF NOT EXISTS `client_stats` (
  `client_id`     bigint unsigned NOT NULL,
  `is_hidden`     tinyint(1) NOT NULL DEFAULT 0,
  `hidden_at`     datetime NULL,
  `hidden_by`     bigint unsigned NULL,
  `total`         int unsigned NOT NULL DEFAULT 0,
  `confirmed`     int unsigned NOT NULL DEFAULT 0,
  `cancelled`     int unsigned NOT NULL DEFAULT 0,
  `delivered`     int unsigned NOT NULL DEFAULT 0,
  `returned`      int unsigned NOT NULL DEFAULT 0,
  `active`        int unsigned NOT NULL DEFAULT 0,
  `cod_usd`       decimal(16,2) NOT NULL DEFAULT 0.00,
  `sales_usd`     decimal(16,2) NOT NULL DEFAULT 0.00,
  `has_active`    tinyint(1) NOT NULL DEFAULT 0,
  `is_junk`       tinyint(1) NOT NULL DEFAULT 0,
  `last_order_id` bigint unsigned NULL,
  `last_order_at` datetime NULL,
  `updated_at`    datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`client_id`),
  KEY `idx_cs_all`    (`is_hidden`, `last_order_at`, `client_id`),
  KEY `idx_cs_active` (`is_hidden`, `has_active`, `last_order_at`, `client_id`),
  KEY `idx_cs_junk`   (`is_hidden`, `is_junk`, `last_order_at`, `client_id`),
  KEY `idx_cs_fresh`  (`is_hidden`, `total`, `client_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `client_merchant_stats` (
  `merchant_id`   bigint unsigned NOT NULL,
  `client_id`     bigint unsigned NOT NULL,
  `total`         int unsigned NOT NULL DEFAULT 0,
  `confirmed`     int unsigned NOT NULL DEFAULT 0,
  `cancelled`     int unsigned NOT NULL DEFAULT 0,
  `delivered`     int unsigned NOT NULL DEFAULT 0,
  `returned`      int unsigned NOT NULL DEFAULT 0,
  `active`        int unsigned NOT NULL DEFAULT 0,
  `cod_usd`       decimal(16,2) NOT NULL DEFAULT 0.00,
  `sales_usd`     decimal(16,2) NOT NULL DEFAULT 0.00,
  `has_active`    tinyint(1) NOT NULL DEFAULT 0,
  `is_junk`       tinyint(1) NOT NULL DEFAULT 0,
  `last_order_id` bigint unsigned NULL,
  `last_order_at` datetime NULL,
  `updated_at`    datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`merchant_id`, `client_id`),
  KEY `idx_cms_client` (`client_id`),
  KEY `idx_cms_all`    (`merchant_id`, `last_order_at`, `client_id`),
  KEY `idx_cms_active` (`merchant_id`, `has_active`, `last_order_at`, `client_id`),
  KEY `idx_cms_junk`   (`merchant_id`, `is_junk`, `last_order_at`, `client_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
