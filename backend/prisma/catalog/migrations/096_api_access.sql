-- 096_api_access.sql — Website Integration → API Access (public merchant REST API).
--
-- WHAT
--   One access key per merchant for the standalone `api/` gateway. Staff
--   generate/regenerate/disable/delete it from the dashboard; the merchant
--   uses it as `x-api-key` against api.yallahsell.com. Every authenticated call
--   is logged here so staff can see what a key did.
--
-- KEY STORAGE
--   Only SHA-256(key) is stored (`key_hash`) — the key is high-entropy random,
--   so a plain hash is the right tool (no KDF needed) and the lookup is one
--   unique-index probe. `key_last4` is for display only. The plaintext is shown
--   ONCE at generation and is unrecoverable by design; "forgot it" = Regenerate.
--
-- ONE LIVE KEY PER MERCHANT
--   `live_merchant` is a generated column that equals merchant_id while the key
--   is not deleted and NULL afterwards. UNIQUE over it = at most one live key per
--   merchant, enforced by the database (not by a check-then-insert race), while
--   deleted keys stay as history and never block a new one (NULLs are distinct).
--
-- LOGS
--   Append-only. Hot write path (one row per authenticated call), cold read path
--   (staff open "Logs" occasionally) → the only index is (key_id, id) for the
--   per-key log viewer. No FK to the key row: logs outlive a deleted key. Pruned
--   to 90 days by the backend.
--   Unauthenticated / blocked / malformed requests are NOT written here — they
--   have no key to attribute to, and an attacker must not be able to make us
--   write rows. They live in the gateway's rate-limit layer only.
--
-- NOT re-runnable (plain CREATE TABLE) — the runner applies it once.

CREATE TABLE `api_access_keys` (
  `id`               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `merchant_id`      BIGINT NOT NULL,
  `key_hash`         CHAR(64) NOT NULL,
  `key_last4`        CHAR(4) NOT NULL,
  `enabled`          TINYINT(1) NOT NULL DEFAULT 1,
  -- API 4 (marketplace drop-shipping catalogue) is opt-in per merchant.
  `can_marketplace`  TINYINT(1) NOT NULL DEFAULT 0,
  `hourly_limit`     INT UNSIGNED NOT NULL DEFAULT 20,
  `created_by`       BIGINT NULL,
  `created_at`       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `rotated_at`       TIMESTAMP NULL DEFAULT NULL,
  `last_used_at`     TIMESTAMP NULL DEFAULT NULL,
  `deleted_at`       TIMESTAMP NULL DEFAULT NULL,
  `live_merchant`    BIGINT GENERATED ALWAYS AS (IF(`deleted_at` IS NULL, `merchant_id`, NULL)) VIRTUAL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_api_key_hash` (`key_hash`),
  UNIQUE KEY `uq_api_key_live_merchant` (`live_merchant`),
  KEY `idx_api_key_merchant` (`merchant_id`),
  CONSTRAINT `fk_api_key_merchant` FOREIGN KEY (`merchant_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `ck_api_key_limit` CHECK (`hourly_limit` BETWEEN 1 AND 100000)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `api_access_logs` (
  `id`          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `key_id`      BIGINT UNSIGNED NOT NULL,
  `merchant_id` BIGINT NOT NULL,
  `endpoint`    VARCHAR(40) NOT NULL,
  `status`      SMALLINT UNSIGNED NOT NULL,
  `latency_ms`  INT UNSIGNED NOT NULL DEFAULT 0,
  `ip`          VARCHAR(45) NOT NULL DEFAULT '',
  `query`       VARCHAR(300) NULL,
  `created_at`  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_api_log_key` (`key_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
