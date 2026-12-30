-- 145_order_purchases.sql — "Order Purchases": stock we buy from suppliers.
--
-- NEW TABLES ONLY. No existing table is altered, and there is deliberately no
-- foreign key to an existing one: the archive feature (soft-delete/fk-graph.ts)
-- reads the database's keys, so a key from here to `products`, `users` or
-- `countries` would change what deleting those does today. Ids of existing rows
-- are kept as plain numbers, and names are copied onto the line.
--
--   purchase_suppliers            who we buy from
--   purchase_supplier_countries   the countries he ships from
--   purchase_prices               suggested buying / selling; supplier NULL = any
--   purchase_orders               one order = one supplier. The totals on it are
--                                 derived from the rows below by one function
--                                 (recalc) inside every write, so lists never SUM.
--   purchase_order_items          the exact product_skus row that will be stocked
--   purchase_deliveries / _lines  each arrival
--   purchase_payments / _files    credit marker and paid batches, never edited
--   purchase_stock_moves          every unit added to stock or taken back
--   purchase_order_log            every action, written in the action's transaction
--
-- Money: `currency_code` is the order's; `exchange_rate` = its units per 1 USD,
-- frozen. An item in another currency freezes `*_rate` = units of the ORDER's
-- currency per 1 unit of the item's.
--
-- Additive, re-runnable.
-- Rollback: DROP the eleven tables, children first.

CREATE TABLE IF NOT EXISTS `purchase_suppliers` (
  `id`            int unsigned NOT NULL AUTO_INCREMENT,
  `name`          varchar(160) NOT NULL,
  `phone`         varchar(32)  DEFAULT NULL,
  `email`         varchar(190) DEFAULT NULL,
  `logo`          varchar(500) DEFAULT NULL,
  `currency_code` char(3)      NOT NULL DEFAULT 'SAR',
  `created_by`    bigint       DEFAULT NULL,
  `created_at`    timestamp    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`    timestamp    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `archived_at`   timestamp    NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_psup_phone` (`phone`),
  UNIQUE KEY `uq_psup_email` (`email`),
  KEY `idx_psup_list` (`archived_at`, `created_at`),
  KEY `idx_psup_name` (`name`)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `purchase_supplier_countries` (
  `supplier_id` int unsigned NOT NULL,
  `country_id`  int unsigned NOT NULL,
  PRIMARY KEY (`supplier_id`, `country_id`),
  KEY `idx_psupc_country` (`country_id`),
  CONSTRAINT `fk_psupc_supplier` FOREIGN KEY (`supplier_id`) REFERENCES `purchase_suppliers` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `purchase_prices` (
  `id`               int unsigned  NOT NULL AUTO_INCREMENT,
  `product_id`       int unsigned  NOT NULL,
  `supplier_id`      int unsigned  DEFAULT NULL,
  `buying`           decimal(12,2) DEFAULT NULL,
  `buying_currency`  char(3)       NOT NULL DEFAULT 'SAR',
  `selling`          decimal(12,2) DEFAULT NULL,
  `selling_currency` char(3)       NOT NULL DEFAULT 'SAR',
  `updated_by`       bigint        DEFAULT NULL,
  `created_at`       timestamp     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`       timestamp     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_pprice_product` (`product_id`, `supplier_id`),
  KEY `idx_pprice_supplier` (`supplier_id`),
  CONSTRAINT `fk_pprice_supplier` FOREIGN KEY (`supplier_id`) REFERENCES `purchase_suppliers` (`id`) ON DELETE CASCADE,
  CONSTRAINT `ck_pprice_any` CHECK (`buying` IS NOT NULL OR `selling` IS NOT NULL),
  CONSTRAINT `ck_pprice_range` CHECK (
    (`buying` IS NULL OR `buying` BETWEEN 1 AND 999999)
    AND (`selling` IS NULL OR `selling` BETWEEN 1 AND 999999)
  )
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `purchase_orders` (
  `id`              bigint unsigned NOT NULL AUTO_INCREMENT,
  `supplier_id`     int unsigned    DEFAULT NULL,
  `status`          enum('pending','payment_approval','processing','finished','cancelled','rejected') NOT NULL DEFAULT 'pending',
  `status_at`       timestamp       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `status_by`       bigint          DEFAULT NULL,
  `payment_state`   enum('unset','credit','paid') NOT NULL DEFAULT 'unset',
  `currency_code`   char(3)         NOT NULL DEFAULT 'SAR',
  `exchange_rate`   decimal(16,6)   NOT NULL,
  `from_country_id` int unsigned    DEFAULT NULL,
  `from_city`       varchar(120)    DEFAULT NULL,
  `to_country_id`   int unsigned    DEFAULT NULL,
  `transport`       enum('air','sea','land') DEFAULT NULL,
  `deadline`        date            DEFAULT NULL,
  `codes`           json            DEFAULT NULL,
  `note`            varchar(1000)   DEFAULT NULL,
  `complaint`       varchar(2000)   DEFAULT NULL,
  `delivery_fees`   decimal(14,2)   NOT NULL DEFAULT 0,
  -- What a person typed over the automatic total; NULL = automatic.
  `buying_typed`    decimal(14,2)   DEFAULT NULL,
  `selling_typed`   decimal(14,2)   DEFAULT NULL,
  `tax_typed`       decimal(14,2)   DEFAULT NULL,
  -- Derived, written only by recalc().
  `buying_total`    decimal(14,2)   NOT NULL DEFAULT 0,
  `selling_total`   decimal(14,2)   NOT NULL DEFAULT 0,
  `tax_total`       decimal(14,2)   NOT NULL DEFAULT 0,
  `paid_total`      decimal(14,2)   NOT NULL DEFAULT 0,
  `ordered_qty`     int unsigned    NOT NULL DEFAULT 0,
  `received_qty`    int unsigned    NOT NULL DEFAULT 0,
  -- Received units nobody has confirmed for stock yet.
  `unhandled_qty`   int unsigned    NOT NULL DEFAULT 0,
  `received_at`     timestamp       NULL DEFAULT NULL,
  `finished_at`     timestamp       NULL DEFAULT NULL,
  `idem_key`        varchar(64)     DEFAULT NULL,
  `created_by`      bigint          DEFAULT NULL,
  `created_at`      timestamp       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`      timestamp       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `deleted_at`      timestamp       NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_po_idem` (`idem_key`),
  KEY `idx_po_list` (`deleted_at`, `status`, `created_at`),
  KEY `idx_po_created` (`deleted_at`, `created_at`),
  KEY `idx_po_supplier` (`supplier_id`, `deleted_at`, `status`),
  KEY `idx_po_finished` (`finished_at`),
  CONSTRAINT `fk_po_supplier` FOREIGN KEY (`supplier_id`) REFERENCES `purchase_suppliers` (`id`) ON DELETE RESTRICT,
  -- The last line of defence for "never pay over what we owe".
  CONSTRAINT `ck_po_paid` CHECK (`paid_total` >= 0 AND `paid_total` <= `buying_total` + `tax_total`)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `purchase_order_items` (
  `id`               bigint unsigned NOT NULL AUTO_INCREMENT,
  `order_id`         bigint unsigned NOT NULL,
  `product_id`       int unsigned    NOT NULL,
  `sku_id`           bigint unsigned NOT NULL,
  `sku_list_id`      bigint unsigned NOT NULL,
  `product_name`     varchar(255)    NOT NULL,
  `product_image`    varchar(500)    DEFAULT NULL,
  `sku_code`         varchar(64)     NOT NULL,
  `sku_variant`      varchar(190)    DEFAULT NULL,
  `sku_country`      char(2)         NOT NULL,
  -- dropshipping | service | cold, and whose units, as they were when added.
  `sku_kind`         enum('dropshipping','service','cold') NOT NULL,
  `sku_owner`        varchar(160)    DEFAULT NULL,
  `qty`              int unsigned    NOT NULL,
  `buying`           decimal(12,2)   NOT NULL,
  `buying_currency`  char(3)         NOT NULL,
  `buying_rate`      decimal(18,8)   NOT NULL DEFAULT 1,
  `tax_percent`      decimal(5,2)    NOT NULL DEFAULT 0,
  `selling`          decimal(12,2)   NOT NULL,
  `selling_currency` char(3)         NOT NULL,
  `selling_rate`     decimal(18,8)   NOT NULL DEFAULT 1,
  `received_qty`     int unsigned    NOT NULL DEFAULT 0,
  -- Received units already decided on (added, or written off as damaged).
  `handled_qty`      int unsigned    NOT NULL DEFAULT 0,
  -- Units of this line that are in our stock because of this order.
  `added_qty`        int unsigned    NOT NULL DEFAULT 0,
  `created_at`       timestamp       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`       timestamp       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_poi_order` (`order_id`, `id`),
  KEY `idx_poi_product` (`product_id`, `order_id`),
  KEY `idx_poi_sku` (`sku_id`),
  KEY `idx_poi_code` (`sku_code`),
  CONSTRAINT `fk_poi_order` FOREIGN KEY (`order_id`) REFERENCES `purchase_orders` (`id`) ON DELETE CASCADE,
  CONSTRAINT `ck_poi_qty` CHECK (
    `qty` BETWEEN 1 AND 999999 AND `received_qty` <= `qty`
    AND `handled_qty` <= `received_qty` AND `added_qty` <= `handled_qty`
  )
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `purchase_deliveries` (
  `id`          bigint unsigned NOT NULL AUTO_INCREMENT,
  `order_id`    bigint unsigned NOT NULL,
  `received_at` timestamp       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `note`        varchar(255)    DEFAULT NULL,
  `idem_key`    varchar(64)     DEFAULT NULL,
  `created_by`  bigint          DEFAULT NULL,
  `created_at`  timestamp       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  -- Set by a reset: the arrival stays in the history but no longer counts.
  `voided_at`   timestamp       NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pd_idem` (`idem_key`),
  KEY `idx_pd_order` (`order_id`, `received_at`),
  KEY `idx_pd_date` (`received_at`),
  CONSTRAINT `fk_pd_order` FOREIGN KEY (`order_id`) REFERENCES `purchase_orders` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB;

-- `item_id` has no key on purpose: a products reset removes the lines while the
-- (voided) arrival keeps its own copy of what came in.
CREATE TABLE IF NOT EXISTS `purchase_delivery_lines` (
  `delivery_id`  bigint unsigned NOT NULL,
  `item_id`      bigint unsigned NOT NULL,
  `product_name` varchar(255)    NOT NULL,
  `sku_code`     varchar(64)     NOT NULL,
  `qty`          int unsigned    NOT NULL,
  PRIMARY KEY (`delivery_id`, `item_id`),
  CONSTRAINT `fk_pdl_delivery` FOREIGN KEY (`delivery_id`) REFERENCES `purchase_deliveries` (`id`) ON DELETE CASCADE,
  CONSTRAINT `ck_pdl_qty` CHECK (`qty` > 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `purchase_payments` (
  `id`          bigint unsigned NOT NULL AUTO_INCREMENT,
  `order_id`    bigint unsigned NOT NULL,
  -- credit = "we agreed to pay later" (amount = what was owed then);
  -- paid   = money that left. Only paid rows count in paid_total.
  `kind`        enum('credit','paid') NOT NULL,
  `amount`      decimal(14,2)   NOT NULL,
  -- The order's currency at that moment: a voided row stays readable after a change.
  `currency_code` char(3)       NOT NULL,
  `paid_at`     timestamp       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `note`        varchar(255)    DEFAULT NULL,
  `idem_key`    varchar(64)     DEFAULT NULL,
  `created_by`  bigint          DEFAULT NULL,
  `created_at`  timestamp       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `voided_at`   timestamp       NULL DEFAULT NULL,
  `voided_by`   bigint          DEFAULT NULL,
  `void_reason` varchar(255)    DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pp_idem` (`idem_key`),
  KEY `idx_pp_order` (`order_id`, `voided_at`, `kind`, `amount`),
  KEY `idx_pp_date` (`voided_at`, `kind`, `paid_at`),
  CONSTRAINT `fk_pp_order` FOREIGN KEY (`order_id`) REFERENCES `purchase_orders` (`id`) ON DELETE CASCADE,
  CONSTRAINT `ck_pp_amount` CHECK (`amount` > 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `purchase_payment_files` (
  `id`         bigint unsigned NOT NULL AUTO_INCREMENT,
  `payment_id` bigint unsigned NOT NULL,
  `path`       varchar(500)    NOT NULL,
  `name`       varchar(255)    NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_ppf_payment` (`payment_id`),
  CONSTRAINT `fk_ppf_payment` FOREIGN KEY (`payment_id`) REFERENCES `purchase_payments` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB;

-- History of real stock: outlives its line, so `item_id` has no key.
CREATE TABLE IF NOT EXISTS `purchase_stock_moves` (
  `id`           bigint unsigned NOT NULL AUTO_INCREMENT,
  `order_id`     bigint unsigned NOT NULL,
  `item_id`      bigint unsigned NOT NULL,
  `product_id`   int unsigned    NOT NULL,
  `sku_id`       bigint unsigned NOT NULL,
  `sku_list_id`  bigint unsigned NOT NULL,
  `sku_code`     varchar(64)     NOT NULL,
  `kind`         enum('add','take_back') NOT NULL,
  `qty`          int             NOT NULL,
  `received`     int unsigned    NOT NULL DEFAULT 0,
  `stock_before` int             NOT NULL,
  `stock_after`  int             NOT NULL,
  -- A take-back points at the add it undoes. UNIQUE: no add is undone twice.
  `reverses_id`  bigint unsigned DEFAULT NULL,
  `created_by`   bigint          DEFAULT NULL,
  `created_at`   timestamp       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_psm_reverses` (`reverses_id`),
  KEY `idx_psm_order` (`order_id`, `kind`),
  KEY `idx_psm_sku` (`sku_id`, `created_at`),
  CONSTRAINT `fk_psm_order` FOREIGN KEY (`order_id`) REFERENCES `purchase_orders` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `ck_psm_shape` CHECK (
    (`kind` = 'add' AND `qty` > 0 AND `reverses_id` IS NULL)
    OR (`kind` = 'take_back' AND `qty` < 0 AND `reverses_id` IS NOT NULL)
  ),
  CONSTRAINT `ck_psm_math` CHECK (`stock_after` = `stock_before` + `qty` AND `stock_after` >= 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS `purchase_order_log` (
  `id`         bigint unsigned NOT NULL AUTO_INCREMENT,
  `order_id`   bigint unsigned NOT NULL,
  `action`     varchar(48)     NOT NULL,
  `data`       json            DEFAULT NULL,
  `actor_id`   bigint          DEFAULT NULL,
  `created_at` timestamp       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_pol_order` (`order_id`, `id`),
  CONSTRAINT `fk_pol_order` FOREIGN KEY (`order_id`) REFERENCES `purchase_orders` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB;
