-- 076_exchange_rate_history.sql — "Last Update" on a country's rate + an append-only rate history.
--
-- WHY
--   The Exchange Rates page only ever showed the CURRENT rate. Rates are now
--   refreshed twice a day from a free public feed (and by hand), so the owner
--   needs to answer "yesterday it was X, now it is Y" and "when was this last
--   touched" without asking anyone.
--
-- SHAPE
--   countries.rate_updated_at  — when `exchange_rate` last CHANGED in value.
--                                NULL = never changed since this migration
--                                (existing rows are not back-dated: we do not
--                                know when they were last edited).
--   exchange_rate_history      — one row per rate CHANGE, never per check. A sync
--                                that finds the same rate writes nothing here
--                                and does not touch rate_updated_at, so the
--                                table stays small (<= 9 countries x 2 syncs x
--                                365 days ≈ 6.5k rows/year, worst case) and a
--                                reader scrolling it sees only things that moved.
--                                Append-only: nothing updates or deletes a row.
--
-- NO FOREIGN KEY to countries on purpose: countries are soft-deleted and the
-- trail of what a rate WAS must outlive the country row. `currency_code` is
-- snapshotted for the same reason (a country can later re-denominate).
--
-- NOT re-runnable (plain ADD COLUMN / CREATE TABLE; production is MySQL) — the
-- runner applies it once.

ALTER TABLE `countries`
  ADD COLUMN `rate_updated_at` TIMESTAMP NULL DEFAULT NULL AFTER `exchange_rate`;

CREATE TABLE `exchange_rate_history` (
  `id`            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `country_id`    INT UNSIGNED    NOT NULL,
  `currency_code` CHAR(3) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  `old_rate`      DECIMAL(16,6)   NOT NULL,
  `new_rate`      DECIMAL(16,6)   NOT NULL,
  -- 'manual' = typed in the edit dialog, 'auto' = the twice-daily job,
  -- 'sync' = the "Sync rates" button.
  `source`        VARCHAR(16) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL,
  -- Which feed supplied the number on an auto/sync change. NULL for manual.
  `provider`      VARCHAR(40) CHARACTER SET ascii COLLATE ascii_general_ci NULL DEFAULT NULL,
  -- Soft reference to users(id). NULL = the scheduled job.
  `changed_by`    BIGINT NULL DEFAULT NULL,
  `changed_at`    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_erh_country_time` (`country_id`, `changed_at`),
  KEY `idx_erh_time` (`changed_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
