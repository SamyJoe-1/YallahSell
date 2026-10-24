-- 092_custom_platform_webhook.sql — Custom Platform: order-status webhook.
--
-- Pure add-on. When an order that belongs to the platform's marketer changes
-- status, ONE small call is queued and POSTed to the outside platform. Nothing
-- on orders / stock / reports is modified; the orders code is untouched —
-- status changes are discovered from activity_log (action order.status_changed)
-- by a cursor, after the order's own transaction has committed.
-- Two new tables only.

CREATE TABLE IF NOT EXISTS `custom_platform_webhooks` (
  `id`            INT UNSIGNED    NOT NULL AUTO_INCREMENT,
  `platform_id`   INT UNSIGNED    NOT NULL,
  -- The marketer (users.id) whose orders trigger the webhook.
  `marketer_id`   BIGINT UNSIGNED NOT NULL,
  `method`        ENUM('POST','PUT','PATCH') NOT NULL DEFAULT 'POST',
  `path`          VARCHAR(500)    NOT NULL DEFAULT '',
  -- {wrapper, keys:{orderNumber,orderId,status,statusAr}, statusMap:{ours:{code,ar}}}
  `config_json`   JSON            NOT NULL,
  `enabled`       TINYINT(1)      NOT NULL DEFAULT 0,
  -- activity_log.id already looked at. Set to the current max on enable, so
  -- history is never replayed.
  `cursor_id`     BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `created_at`    TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`    TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_cpw_platform` (`platform_id`),
  KEY `idx_cpw_enabled` (`enabled`),
  CONSTRAINT `fk_cpw_platform` FOREIGN KEY (`platform_id`)
    REFERENCES `custom_platforms` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `custom_platform_hook_queue` (
  `id`          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `webhook_id`  INT UNSIGNED    NOT NULL,
  `activity_id` BIGINT UNSIGNED NOT NULL,
  `order_id`    BIGINT UNSIGNED NOT NULL,
  `status`      VARCHAR(30)     NOT NULL,
  `body_json`   JSON            NOT NULL,
  `state`       ENUM('pending','done','dead') NOT NULL DEFAULT 'pending',
  `attempts`    TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `next_at`     TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `http_status` SMALLINT UNSIGNED NULL,
  `last_error`  VARCHAR(1000)   NULL,
  `created_at`  TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `done_at`     TIMESTAMP       NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_cphq_event` (`webhook_id`, `activity_id`),
  KEY `idx_cphq_due` (`state`, `next_at`),
  KEY `idx_cphq_webhook` (`webhook_id`, `id`),
  CONSTRAINT `fk_cphq_webhook` FOREIGN KEY (`webhook_id`)
    REFERENCES `custom_platform_webhooks` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
