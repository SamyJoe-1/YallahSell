-- 131 - Agency subscriptions (spec docs/agency/ P6).
--
-- A subscription is what an AGENCY pays US for the service. Money is received
-- OUTSIDE the platform, so nothing here touches a wallet: the agency submits a
-- payment CLAIM (note + optional proof), staff approve or reject it with a note.
-- Expiry is a WARNING only (banner + notification) - nothing is blocked.
--
-- agency_subscriptions        one ACTIVE subscription per agency (open_key unique)
-- agency_subscription_charges one OPEN (due | submitted) charge per subscription
--                              (open_key unique); history = every row, newest first.
--
-- Amounts: the country supplies currency + exchange rate SERVER-SIDE; USD
-- (amount_base) and the rate are frozen on the row / charge at save time.
-- Re-runnable (CREATE TABLE IF NOT EXISTS).

CREATE TABLE IF NOT EXISTS `agency_subscriptions` (
  `id`             BIGINT        NOT NULL AUTO_INCREMENT,
  `agency_id`      BIGINT        NOT NULL,
  `label`          VARCHAR(120)  NOT NULL,
  `period`         ENUM('monthly','yearly','manual') NOT NULL,
  `amount_src`     DECIMAL(14,2) NOT NULL,
  `currency_code`  CHAR(3)       NOT NULL,
  `country_id`     INT UNSIGNED  NOT NULL,
  `exchange_rate`  DECIMAL(16,6) NOT NULL,
  `amount_base`    DECIMAL(14,2) NOT NULL,
  `starts_at`      DATE          NOT NULL,
  `expires_at`     DATE          NOT NULL,
  `status`         ENUM('active','closed') NOT NULL DEFAULT 'active',
  `closed_at`      DATETIME(3)   NULL,
  `closed_by`      BIGINT        NULL,
  `close_note`     VARCHAR(500)  NULL,
  `notified_stage` TINYINT       NOT NULL DEFAULT 0,
  `open_key`       BIGINT GENERATED ALWAYS AS (IF(`status` = 'active', `agency_id`, NULL)) STORED,
  `created_by`     BIGINT        NOT NULL,
  `created_at`     DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`     DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_asub_open` (`open_key`),
  KEY `idx_asub_expiry` (`status`, `expires_at`),
  KEY `idx_asub_agency` (`agency_id`, `id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `agency_subscription_charges` (
  `id`              BIGINT        NOT NULL AUTO_INCREMENT,
  `subscription_id` BIGINT        NOT NULL,
  `agency_id`       BIGINT        NOT NULL,
  `period_from`     DATE          NOT NULL,
  `period_to`       DATE          NOT NULL,
  `amount_src`      DECIMAL(14,2) NOT NULL,
  `currency_code`   CHAR(3)       NOT NULL,
  `exchange_rate`   DECIMAL(16,6) NOT NULL,
  `amount_base`     DECIMAL(14,2) NOT NULL,
  `status`          ENUM('due','submitted','paid','rejected','void') NOT NULL DEFAULT 'due',
  `pay_note`        VARCHAR(500)  NULL,
  `proof_path`      VARCHAR(255)  NULL,
  `submitted_at`    DATETIME(3)   NULL,
  `decision_note`   VARCHAR(500)  NULL,
  `decided_by`      BIGINT        NULL,
  `decided_at`      DATETIME(3)   NULL,
  `open_key`        BIGINT GENERATED ALWAYS AS (IF(`status` IN ('due','submitted'), `subscription_id`, NULL)) STORED,
  `created_at`      DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`      DATETIME(3)   NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_asc_open` (`open_key`),
  KEY `idx_asc_sub` (`subscription_id`, `id`),
  KEY `idx_asc_agency` (`agency_id`, `status`),
  KEY `idx_asc_status` (`status`, `submitted_at`),
  CONSTRAINT `fk_asc_sub` FOREIGN KEY (`subscription_id`) REFERENCES `agency_subscriptions` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
