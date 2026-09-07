-- 047_integration_intake_queue.sql — one durable queue for every inbound order,
-- whatever door it came through.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHY THIS TABLE EXISTS
-- ═════════════════════════════════════════════════════════════════════════════
-- Shopify, EasyOrder, a custom platform and (later) a Google Sheet all deliver
-- orders in their own shape. Until now `IntegrationIngestService` parsed each
-- one inline in the webhook request and then STOPPED — there was nowhere to put
-- the result and no way to retry a transient failure. This table is that place:
--
--   • one row per accepted payload, holding the EXACT bytes we received;
--   • a per-source adapter turns those bytes into the canonical order shape;
--   • a background consumer resolves geo + SKUs and writes the order through
--     the SAME `OrderCreateService` path the manual form and the bulk importer
--     use — no second copy of intake logic anywhere;
--   • a failure is retried on a fixed cadence up to `max_attempts`, then parked
--     as `dead` for an operator to inspect, retry by hand, or delete.
--
-- The Excel importer deliberately does NOT enqueue here: it is operator-driven,
-- chunked, and reports its outcome synchronously (see OrderImportService). The
-- `excel` source value is reserved for a future large-async import mode.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- IDEMPOTENCY — AND WHY MIGRATION 034 COULD DROP `orders.external_ref`
-- ═════════════════════════════════════════════════════════════════════════════
-- `uq_intake_event (integration_id, event_id)` is the durable dedupe key. The
-- webhook controller's Redis replay guard only lives 48h; this constraint lives
-- forever. `event_id` is Shopify's `X-Shopify-Webhook-Id` when present (stable
-- across a retry of ONE event) or a SHA-256 of the raw body otherwise. Because
-- the dedupe lives HERE, on the intake row, the order table needs no source
-- identifier of its own — which is exactly what 034 relied on when it removed
-- `orders.external_ref` and its paired index.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- THE CLAIM QUERY IS THE ONLY HOT PATH
-- ═════════════════════════════════════════════════════════════════════════════
-- The consumer asks "give me the jobs that are due" every tick. `idx_intake_claim
-- (status, next_attempt_at)` serves it as a range scan over a handful of rows —
-- `done` rows are the overwhelming majority and are never visited by it. A daily
-- purge (mirroring WalletPurgeService) trims `done` older than the retention
-- window so the table stays small; `dead` rows are kept until an operator acts.

CREATE TABLE `integration_intake_job` (
  `id`              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `integration_id`  CHAR(7)         NOT NULL,
  `source`          ENUM('shopify','easy-order','custom','google-sheet','excel') NOT NULL,
  -- Stable across a source's retries of one event, distinct for a new one.
  `event_id`        VARCHAR(100)    NOT NULL,
  -- The exact payload we received, verbatim. Replaying a `dead` job re-runs the
  -- adapter over THIS, so it must be the untouched original.
  `raw_payload`     LONGTEXT        NOT NULL,
  -- The allow-listed request headers kept with the delivery (Shopify topic,
  -- shop domain, …) — debugging context for the operator, never trusted input.
  `headers_json`    JSON            NULL,
  `status`          ENUM('pending','retrying','dead','done') NOT NULL DEFAULT 'pending',
  `attempts`        TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `max_attempts`    TINYINT UNSIGNED NOT NULL DEFAULT 5,
  -- When the consumer may next pick this row up. Equal to `created_at` for a
  -- fresh job (processed on the next tick); pushed out by the retry interval on
  -- every failure.
  `next_attempt_at` TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `last_error`      VARCHAR(1000)   NULL,
  -- Full attempt history: [{ "attempt": 1, "at": "…Z", "error": "…" }, …].
  -- The operator's "why did this fail" view reads this column and nothing else.
  `error_log`       JSON            NULL,
  -- Set IN THE SAME TRANSACTION as the order insert. Its presence is what makes
  -- a re-run after a mid-write crash safe: the job is already `done` and the
  -- consumer skips it instead of creating the order twice.
  `order_id`        BIGINT UNSIGNED NULL,
  `created_at`      TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`      TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_intake_event` (`integration_id`, `event_id`),
  KEY `idx_intake_claim` (`status`, `next_attempt_at`),
  KEY `idx_intake_integration` (`integration_id`, `created_at`),
  KEY `idx_intake_order` (`order_id`),
  CONSTRAINT `ck_intake_attempts` CHECK (`attempts` <= `max_attempts`),
  CONSTRAINT `ck_intake_dead` CHECK (`status` <> 'dead' OR `attempts` >= 1),
  CONSTRAINT `fk_intake_integration` FOREIGN KEY (`integration_id`)
    REFERENCES `integrations` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `fk_intake_order` FOREIGN KEY (`order_id`)
    REFERENCES `orders` (`id`) ON DELETE SET NULL ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
