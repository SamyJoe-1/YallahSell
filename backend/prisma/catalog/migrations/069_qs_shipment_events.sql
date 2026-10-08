-- 069_qs_shipment_events.sql — QS Integration: the stored tracking timeline.
--
-- QS's /v2/api/status/history returns, per AWB, a list of
--   { status, updated_at, reason, proof_url }
-- (no location field). Each entry is stored once, here, so the Shipment Tracking
-- page reads our database (and a Redis copy of it) instead of calling QS on every
-- view, and so a webhook or the 6-hourly sync can add to it later.
--
--   event_key  md5(status | updated_at | reason) — the idempotency key. Pulling
--              the same history twice, from the page, the cron or a future
--              webhook, can never duplicate a row (INSERT IGNORE on the unique).
--   event_at   QS's own timestamp string, kept AS GIVEN. QS states no timezone, so
--              converting it would be a guess; it sorts correctly as text
--              (YYYY-MM-DD HH:MM:SS).
--
-- qs_shipments gains two timestamps:
--   history_synced_at  last time the history was pulled (orders the sync oldest-first)
--   manual_refresh_at  last time a person pressed Refresh — the 1-per-minute limit
--
-- NOT re-runnable (plain ADD COLUMN; production is MySQL) — the runner applies it once.

CREATE TABLE IF NOT EXISTS `qs_shipment_events` (
  `id`          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `shipment_id` BIGINT UNSIGNED NOT NULL,
  `event_key`   CHAR(32)        NOT NULL,
  `status`      VARCHAR(190)    NOT NULL,
  `event_at`    VARCHAR(30)     NOT NULL,
  `reason`      VARCHAR(500)    NULL,
  `proof_url`   VARCHAR(500)    NULL,
  `created_at`  TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_qs_evt` (`shipment_id`, `event_key`),
  KEY `idx_qs_evt_ship` (`shipment_id`, `event_at`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE `qs_shipments`
  ADD COLUMN `history_synced_at` TIMESTAMP NULL,
  ADD COLUMN `manual_refresh_at` TIMESTAMP NULL;
