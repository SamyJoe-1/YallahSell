-- 140_trader_wallet.sql — the traders' own wallet, fully separate from wallet_txn.
--
--   trader_due         what ONE sold piece of a product in ONE country pays its trader, in
--                      `currency_code` (any currency, not necessarily the country's own).
--                      No row = nothing is paid.
--   trader_wallet_txn  the trader's money: 'order' (an order set as paid), 'refund' (its exact
--                      negative mirror) and 'withdrawal' (negative). The balance is the SUM of
--                      the approved rows; nothing is stored twice.
--
-- Amount, currency and rate are FROZEN on the row, so a later price or rate change never
-- moves money that was already earned. No FK to traders/orders on the money table: it is
-- history and must outlive both.
--
-- Additive, re-runnable.
-- Rollback: DROP TABLE trader_wallet_txn; DROP TABLE trader_due;

CREATE TABLE IF NOT EXISTS `trader_due` (
  `product_id`    int unsigned  NOT NULL,
  `country_id`    int unsigned  NOT NULL,
  `amount`        decimal(12,2) NOT NULL,
  `currency_code` char(3)       NOT NULL,
  `updated_by`    bigint        DEFAULT NULL,
  `created_at`    timestamp     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`    timestamp     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`product_id`, `country_id`),
  KEY `idx_td_country` (`country_id`),
  CONSTRAINT `fk_td_product` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_td_country` FOREIGN KEY (`country_id`) REFERENCES `countries` (`id`) ON DELETE CASCADE,
  CONSTRAINT `ck_td_amount` CHECK (`amount` > 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `trader_wallet_txn` (
  `id`              bigint unsigned   NOT NULL AUTO_INCREMENT,
  `trader_id`       int unsigned      NOT NULL,
  `kind`            enum('order','refund','withdrawal') NOT NULL,
  `status`          enum('approved','pending','rejected') NOT NULL DEFAULT 'approved',
  `order_id`        bigint unsigned   DEFAULT NULL,
  `epoch`           int unsigned      DEFAULT NULL,
  `country_id`      int unsigned      DEFAULT NULL,
  `revision`        smallint unsigned NOT NULL DEFAULT 0,
  `replaces_txn_id` bigint unsigned   DEFAULT NULL,
  `qty`             int               NOT NULL DEFAULT 0,
  `gross_base`      decimal(14,2)     NOT NULL,
  `currency_code`   char(3)           NOT NULL,
  `gross_src`       decimal(14,2)     NOT NULL,
  `exchange_rate`   decimal(16,6)     NOT NULL,
  `lines`           json              DEFAULT NULL,
  `note`            varchar(500)      DEFAULT NULL,
  `proof_path`      varchar(500)      DEFAULT NULL,
  `idem_key`        varchar(64)       DEFAULT NULL,
  `created_by`      bigint            DEFAULT NULL,
  `decided_by`      bigint            DEFAULT NULL,
  `decided_at`      timestamp         NULL DEFAULT NULL,
  `created_at`      timestamp         NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_twtxn_event` (`trader_id`, `kind`, `order_id`, `epoch`, `currency_code`, `revision`),
  UNIQUE KEY `uq_twtxn_replaces` (`replaces_txn_id`),
  UNIQUE KEY `uq_twtxn_idem` (`idem_key`),
  KEY `idx_twtxn_list` (`trader_id`, `created_at`, `id`),
  KEY `idx_twtxn_sum` (`trader_id`, `status`, `kind`, `currency_code`, `gross_base`, `gross_src`, `qty`),
  KEY `idx_twtxn_order` (`order_id`, `epoch`),
  CONSTRAINT `ck_twtxn_shape` CHECK (
    (`kind` = 'withdrawal' AND `order_id` IS NULL AND `epoch` IS NULL)
    OR (`kind` <> 'withdrawal' AND `order_id` IS NOT NULL AND `epoch` IS NOT NULL)
  ),
  CONSTRAINT `ck_twtxn_sign` CHECK (
    (`kind` = 'order' AND `gross_src` >= 0 AND `gross_base` >= 0)
    OR (`kind` <> 'order' AND `gross_src` <= 0 AND `gross_base` <= 0)
  )
) ENGINE=InnoDB;
