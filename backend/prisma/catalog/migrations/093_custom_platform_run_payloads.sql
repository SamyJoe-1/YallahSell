-- 093_custom_platform_run_payloads.sql — Custom Platform: keep the exact body of every push.
--
-- custom_platform_runs only ever held a summary (counts, size, status, their reply),
-- so "what exactly did we send on day X" was unanswerable. One row per run holds the
-- request body, gzip-compressed (a full 400-product push is ~385 KB raw, ~tens of KB
-- gzipped). Separate table so the run-log list query never drags blobs. Request
-- headers/credentials are NOT part of the body and are never stored here.
-- Pruned together with the run by the cron (90 days).
-- New table only; nothing existing is altered.

CREATE TABLE IF NOT EXISTS `custom_platform_run_payloads` (
  `run_id`     BIGINT UNSIGNED NOT NULL,
  `body_gzip`  MEDIUMBLOB   NOT NULL,
  `created_at` TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`run_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
