-- 074_order_money_rollup.sql — pre-summed money for the three cards on /orders.
--
-- WHY
--   Total Revenue / Total Earnings / Total Returns used to be a live
--   GROUP BY over every order in the date window. That reads full rows (the
--   sums need money columns no index covers), so the cost grows with the order
--   count — millions of rows a month at the platform's target volume — and the
--   cache in front of it was wiped by every status change.
--
-- THE MODEL (two tables, NO foreign keys, NO triggers)
--   order_money_snap   ONE row per live order: the exact contribution that
--                      order currently makes to the rollup. It is what lets a
--                      write be applied as a DELTA (new snapshot − old
--                      snapshot) instead of a re-scan, and what makes the sync
--                      idempotent: running it twice for the same order is a
--                      no-op because the second run sees delta = 0.
--   order_money_daily  the rollup the cards read: one row per
--                      (day, merchant, agent, country, type, status, currency,
--                      rate) holding the order count and three SUMs.
--
--   `day` is the SERVER-LOCAL calendar date of orders.created_at — the same
--   boundary `resolveDateWindow` uses for the table's date presets, so a card
--   and the table beside it cover identical rows. `agent_id` is 0 for
--   "unassigned" (a PK column cannot be NULL).
--
--   The three money columns are pre-reduced so a read never touches fees:
--     grand      = grand_total
--     margin     = grand_total − primary_cost − lift_cost − free_gift_cost
--                  − delivery_fee − callcenter_fee − rto_fee − COALESCE(fees_total,0)
--     ret_fees   = rto_fee + COALESCE(fees_total,0)
--   (the `MARGIN_LOCAL_EXPR` of reports.sql.ts, and the queue's "fees" badge).
--
--   Kept in step by OrderMoneyRollupService.touch(orderIds) — called beside the
--   existing REPORTS/INSIGHTS cache bumps on every order write path — and
--   reconciled nightly against the real orders. See that service's header.
--
-- Re-runnable: IF NOT EXISTS throughout. Backfill: `npm run order-money:rebuild`.

CREATE TABLE IF NOT EXISTS `order_money_snap` (
  `order_id`      BIGINT        NOT NULL,
  `day`           DATE          NOT NULL,
  `merchant_id`   BIGINT        NOT NULL,
  `agent_id`      BIGINT        NOT NULL DEFAULT 0,
  `country_id`    INT UNSIGNED  NOT NULL,
  `type`          VARCHAR(24)   NOT NULL,
  `status`        VARCHAR(24)   NOT NULL,
  `currency_code` CHAR(3)       NOT NULL,
  `exchange_rate` DECIMAL(16,6) NOT NULL,
  `grand`         DECIMAL(14,2) NOT NULL,
  `margin`        DECIMAL(14,2) NOT NULL,
  `ret_fees`      DECIMAL(14,2) NOT NULL,
  PRIMARY KEY (`order_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS `order_money_daily` (
  `day`           DATE          NOT NULL,
  `merchant_id`   BIGINT        NOT NULL,
  `agent_id`      BIGINT        NOT NULL DEFAULT 0,
  `country_id`    INT UNSIGNED  NOT NULL,
  `type`          VARCHAR(24)   NOT NULL,
  `status`        VARCHAR(24)   NOT NULL,
  `currency_code` CHAR(3)       NOT NULL,
  `exchange_rate` DECIMAL(16,6) NOT NULL,
  `orders`        INT           NOT NULL DEFAULT 0,
  `grand`         DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `margin`        DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  `ret_fees`      DECIMAL(18,2) NOT NULL DEFAULT 0.00,
  PRIMARY KEY (`day`, `merchant_id`, `agent_id`, `country_id`, `type`, `status`, `currency_code`, `exchange_rate`),
  -- A merchant reads only its own rows; without this it would range-scan every
  -- merchant's rows for the window and filter.
  KEY `idx_omd_merchant` (`merchant_id`, `day`),
  KEY `idx_omd_agent`    (`agent_id`, `day`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
