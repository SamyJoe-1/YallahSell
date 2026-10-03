-- 067_qs_move_attempts.sql — QS Integration: one row per WFD → DIP attempt that
-- involved QS, whoever started it (a person, a bulk action, the cron).
--
-- Isolated like 066: no FK to orders. Written AFTER the attempt resolves, never
-- inside the order transaction, so a log failure can never undo or block a move.
-- Cold table (a few thousand rows a day at most); the cron prunes it at 90 days.
--
-- Re-runnable: IF NOT EXISTS.

CREATE TABLE IF NOT EXISTS `qs_move_attempts` (
  `id`         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `order_id`   BIGINT UNSIGNED NOT NULL,
  `epoch`      INT UNSIGNED    NOT NULL DEFAULT 1,
  -- manual = single-order button · bulk = bulk action · auto = the cron
  `source`     ENUM('manual','bulk','auto') NOT NULL,
  `actor_id`   BIGINT          NULL,
  `ok`         TINYINT(1)      NOT NULL,
  `awb`        VARCHAR(40)     NULL,
  `message`    VARCHAR(500)    NULL,
  `created_at` TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_qs_att_created` (`created_at`, `id`),
  KEY `idx_qs_att_order` (`order_id`, `id`),
  KEY `idx_qs_att_awb` (`awb`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
