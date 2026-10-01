-- 066_qs_integration.sql — Website Integration → QS Integration (Quick Silver
-- fulfilment). Three ISOLATED tables; nothing here touches orders, order_items
-- or any existing table (no FK to them either, on purpose: a dormant module must
-- not be able to block a delete or a migration on the core order tables).
--
--   qs_settings   ONE row (id = 1). Credentials (sealed), master switch,
--                 cron cadence, status-code mapping overrides.
--   qs_shipments  one row per (order, epoch) we have pushed / tried to push.
--                 This row is written BEFORE the HTTP call: it is the outbox
--                 that makes a crash between "QS accepted" and "we recorded
--                 the AWB" recoverable (QS answers a repeated reference with
--                 code 22 + the original AWB, and the reconciler uses that).
--   qs_call_log   every outbound call, credentials never stored. 14-day purge.
--
-- Re-runnable: every statement is IF NOT EXISTS / INSERT IGNORE.

CREATE TABLE IF NOT EXISTS `qs_settings` (
  `id`                TINYINT UNSIGNED NOT NULL,
  -- MASTER SWITCH. 0 = the module is a soldier in the barracks: settings can be
  -- edited and the connection tested, but no order is pushed, no cron acts.
  `enabled`           TINYINT(1)       NOT NULL DEFAULT 0,
  `base_url`          VARCHAR(190)     NOT NULL DEFAULT 'https://erp.quick-silver.express',
  `account_number`    VARCHAR(120)     NULL,
  `access_token_enc`  VARBINARY(512)   NULL,
  `timeout_ms`        INT UNSIGNED     NOT NULL DEFAULT 20000,
  -- Cron: push WFD orders that were never pushed, then poll open shipments.
  `cron_enabled`      TINYINT(1)       NOT NULL DEFAULT 1,
  `cron_interval_min` INT UNSIGNED     NOT NULL DEFAULT 360,
  `max_push_attempts` TINYINT UNSIGNED NOT NULL DEFAULT 5,
  -- Comma-separated ISO-2 codes ('SA' or 'SA,AE'). NULL = every country. QS is a
  -- Saudi carrier; pushing a non-Saudi WFD order there would be a real mistake.
  `country_codes`     VARCHAR(120)     NULL,
  -- The user id orders are moved as when the CRON (not a person) moves them.
  `system_actor_id`   BIGINT           NULL,
  -- {"delivered":["delivered",...],"returned":[...],"cancelled":[...]} — extra
  -- QS status codes/substatus words, merged over the built-in mapping.
  `status_map_json`   JSON             NULL,
  `last_test_at`      TIMESTAMP        NULL,
  `last_test_ok`      TINYINT(1)       NULL,
  `last_test_message` VARCHAR(500)     NULL,
  `last_cron_at`      TIMESTAMP        NULL,
  `last_cron_summary` VARCHAR(500)     NULL,
  `updated_by`        BIGINT           NULL,
  `updated_at`        TIMESTAMP        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `qs_settings` (`id`) VALUES (1);

CREATE TABLE IF NOT EXISTS `qs_shipments` (
  `id`              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `order_id`        BIGINT UNSIGNED NOT NULL,
  -- orders.epoch at push time: a Reset re-opens the order and it may legitimately
  -- ship again, as a NEW shipment with a NEW reference.
  `epoch`           INT UNSIGNED    NOT NULL DEFAULT 1,
  -- What we send as QS `reference`. Deterministic from (order, epoch) so a retry
  -- after a timeout can never create a second parcel.
  `qs_reference`    VARCHAR(64)     NOT NULL,
  `awb`             VARCHAR(40)     NULL,
  -- pushing      row written, HTTP call not yet confirmed (crash-recovery state)
  -- pushed       QS returned an AWB
  -- out_of_stock refused by OUR pre-check (QS itself accepts anything)
  -- failed       QS refused / we exhausted attempts; see last_error
  -- delivered / returned / cancelled   terminal, mapped from QS
  `state`           ENUM('pushing','pushed','out_of_stock','failed','delivered','returned','cancelled') NOT NULL DEFAULT 'pushing',
  `qs_status_code`  VARCHAR(60)     NULL,
  `qs_substatus`    VARCHAR(190)    NULL,
  `qs_updated_on`   VARCHAR(30)     NULL,
  `attempts`        TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `last_error`      VARCHAR(500)    NULL,
  `last_error_code` VARCHAR(20)     NULL,
  -- Set once QS has the parcel but the order could not (yet) be moved WFD→DIP.
  `order_moved_at`  TIMESTAMP       NULL,
  -- Set once the order itself reached delivered / returned to match QS.
  `final_moved_at`  TIMESTAMP       NULL,
  `move_error`      VARCHAR(500)    NULL,
  `request_json`    JSON            NULL,
  `pushed_at`       TIMESTAMP       NULL,
  `last_polled_at`  TIMESTAMP       NULL,
  `terminal_at`     TIMESTAMP       NULL,
  `created_at`      TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`      TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  -- The idempotency key: one shipment per (order, epoch), enforced by the DB, so
  -- two concurrent pushes (button + cron) collide here instead of double-shipping.
  UNIQUE KEY `uq_qs_ship_order` (`order_id`, `epoch`),
  UNIQUE KEY `uq_qs_ship_reference` (`qs_reference`),
  KEY `idx_qs_ship_awb` (`awb`),
  -- The poller's question: "which shipments are still open?"
  KEY `idx_qs_ship_state` (`state`, `last_polled_at`),
  KEY `idx_qs_ship_created` (`created_at`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `qs_call_log` (
  `id`          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `endpoint`    VARCHAR(60)     NOT NULL,
  `order_id`    BIGINT UNSIGNED NULL,
  `http_status` SMALLINT        NULL,
  `ok`          TINYINT(1)      NOT NULL,
  `qs_code`     VARCHAR(20)     NULL,
  `duration_ms` INT UNSIGNED    NOT NULL DEFAULT 0,
  `request`     TEXT            NULL,
  `response`    TEXT            NULL,
  `error`       VARCHAR(500)    NULL,
  `created_at`  TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_qs_log_created` (`created_at`, `id`),
  KEY `idx_qs_log_order` (`order_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
