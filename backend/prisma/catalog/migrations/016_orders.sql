-- 016_orders.sql — Orders.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHAT THIS IS
-- ═════════════════════════════════════════════════════════════════════════════
--
--     An order is a lead that walks a status machine, moves physical stock,
--     and moves money. `type` decides which of those three it does:
--
--       drop_shipping   both phases | stock ON  | finance ON   (forced)
--       call_center     call centre | stock OFF | finance OFF
--       logistic        logistics   | stock/finance from the fee profile
--       full_operation  both phases | stock/finance from the fee profile
--
-- Everything below exists to make ONE property true:
--
--     RESET AT ANY POINT, FROM ANY STATE, CANNOT MINT STOCK OR MONEY.
--
-- That property is not achievable with "a flag saying we already deducted".
-- Reset re-opens the items editor; the lines then CHANGE; and a reversal
-- computed from the current lines gives back a quantity that was never taken.
-- Take 4, reset, edit to 1, reset again — three units created from nothing.
--
-- So the reversal is driven by APPEND-ONLY LEDGERS (`order_stock_moves`,
-- `order_ledger`) which record what actually happened, and by `orders.epoch`,
-- a reset counter that scopes every derived row. Nothing is ever UPDATEd or
-- DELETEd to undo it. See the sections marked ▲ INVARIANT.
--
-- ─────────────────────────────────────────────────────────────────────────────
-- WHAT IS NOT HERE, DELIBERATELY
-- ─────────────────────────────────────────────────────────────────────────────
--   • No order_status_log. `activity_log` already carries every section's
--     history, is partitioned by month, and its idx_activity_entity
--     (entity_type, entity_id, occurred_at) answers "this order's timeline"
--     as an index range scan. A second history table would be the same rows
--     under a different name.
--   • No wallets table and no invoices table. A wallet balance is
--     SUM(amount) over `order_ledger` for a user; an invoice is those same
--     rows GROUPed by billing period. Both are projections, not state.
--   • No separate cross-sell and free-gift tables. One `product_links`, with
--     a NULL source meaning "global pool".
-- ═════════════════════════════════════════════════════════════════════════════


-- ═════════════════════════════════════════════════════════════════════════════
-- 1. reasons — why an order died
-- ═════════════════════════════════════════════════════════════════════════════
--
-- Ported from the old app with its ids INTACT. `type` discriminates (0 =
-- cancellation) exactly as it did there, so return reasons and any future
-- category land in this same table rather than in a second one.
--
-- NOT a MySQL ENUM. The operator adds reasons; an ENUM would make that a
-- migration, and `orders.cancel_reason_id` would then be a string that no
-- foreign key can hold honest.
--
-- Reason 56 ("No Answer After Multiple Attempts") is referenced by the
-- application constant REASON_NO_ANSWER_STREAK — the auto-cancel at nine
-- consecutive no-answers writes THIS id. Do not renumber it.
--
-- Cache policy: reference tier. Whole table into `cat:reasons:all`, TTL 30d,
-- explicit `del` on write. Tens of rows, read on every order view.
-- IF NOT EXISTS / INSERT IGNORE below: this table and its seed rows already
-- exist for real on some deployments — this section of the file was applied
-- by hand before the rest of it (orders and friends) was written, and the
-- migration runner has no way to know that a file is only PARTLY already
-- applied. Guarding lets a resume pick up cleanly instead of dying on
-- "table already exists" the way this migration is now known to do.
CREATE TABLE IF NOT EXISTS `reasons` (
  `id`            SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `content`       VARCHAR(190)      NOT NULL,
  -- 0 = cancellation. Kept numeric, not an enum, for the same reason the table
  -- exists: new categories must not need DDL.
  `type`          TINYINT UNSIGNED  NOT NULL DEFAULT 0,
  `active`        TINYINT(1)        NOT NULL DEFAULT 1,
  `sort_order`    SMALLINT          NOT NULL DEFAULT 0,
  `created_at`    TIMESTAMP         NULL DEFAULT NULL,
  `updated_at`    TIMESTAMP         NULL DEFAULT NULL,
  `deleted_at`    TIMESTAMP         NULL DEFAULT NULL,
  `deleted_by`    BIGINT            DEFAULT NULL,
  `deleted_batch` CHAR(36)          DEFAULT NULL,
  PRIMARY KEY (`id`),
  -- Two rows reading "Out of Stock" in the same category is a picklist the
  -- agent has to guess between, and a report that splits one cause in two.
  UNIQUE KEY `uq_reasons_scope` (`type`, `content`),
  KEY `idx_reasons_type` (`type`, `active`, `sort_order`),
  KEY `idx_reasons_deleted` (`deleted_at`),
  KEY `idx_reasons_batch` (`deleted_batch`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Legacy ids preserved. The apostrophe in 63 arrived mojibaked through the CSV
-- export ("Doesn???t") and is restored to U+2019 here — storing the corruption
-- would put it on every agent's screen forever.
INSERT IGNORE INTO `reasons` (`id`, `content`, `type`, `sort_order`) VALUES
  (55, 'Wrong Number / Fake Number',                          0, 10),
  (56, 'No Answer After Multiple Attempts',                   0, 20),
  (57, 'Customer Not Interested Anymore',                     0, 30),
  (58, 'Customer Changed Their Mind',                         0, 40),
  (59, 'Customer Said I Didn''t Place Order',                 0, 50),
  (60, 'Customer Already Purchased Elsewhere',                0, 60),
  (61, 'Customer Asked to Cancel',                            0, 70),
  (62, 'Customer Not Available for Delivery',                 0, 80),
  (63, 'Customer Doesn’t Speak the Language',                 0, 90),
  (64, 'Customer Underage or Not Authorized to Order',        0, 100),
  (65, 'Customer Traveling / Not Available This Week',        0, 110),
  (66, 'Customer Requested to Postpone Order',                0, 120),
  (67, 'Price Too High / Found Cheaper Alternative',          0, 130),
  (68, 'Customer Thought It Was Free / Misunderstood Offer',  0, 140),
  (69, 'Customer Has No Cash on Delivery',                    0, 150),
  (70, 'Payment Method Not Suitable',                         0, 160),
  (71, 'Not the Product They Expected',                       0, 170),
  (72, 'Wrong Variant (Size/Color/Model) Ordered',            0, 180),
  (73, 'Out of Stock',                                        0, 190),
  (74, 'Duplicate Lead (Already in System)',                  0, 200),
  (75, 'Spam / Invalid Lead',                                 0, 210),
  (76, 'Test Order / Internal Testing',                       0, 220),
  (77, 'Incomplete Information / Cannot Proceed',             0, 230),
  (78, 'Customer placed an order to ask for a refund',        0, 240),
  (79, 'Customer placed an order to ask for Exchange',        0, 250),
  (80, 'Customer placed an order to ask for late delivery',   0, 260),
  (81, 'Wrong country Code',                                  0, 270);

-- Ids 1–54 belong to the old app's other reason categories and are not
-- imported here. Starting the counter above them keeps a future import from
-- colliding with a reason this table invented in the meantime.
ALTER TABLE `reasons` AUTO_INCREMENT = 82;


-- ═════════════════════════════════════════════════════════════════════════════
-- 2. product_links — cross-sell and free-gift, in ONE table
-- ═════════════════════════════════════════════════════════════════════════════
--
-- Two features, one shape, because both answer "which products may be added
-- to an order alongside this one":
--
--   source_product_id = X, type = 'cross_sell'   → X's cross-sell list.
--                                                  ONE-DIRECTIONAL by design:
--                                                  X → Y does not imply Y → X.
--   source_product_id = NULL, type = 'free_gift' → the GLOBAL free-gift pool,
--                                                  which is what "no relation,
--                                                  just mark it giftable" means.
--
-- `source_key` is the NULL-collapsed mirror (0 = global) and exists for the
-- reason `ownerKey` and `merchantKey` already exist on product_skus: MySQL
-- treats NULLs as DISTINCT inside a UNIQUE index, so `source_product_id`
-- alone would permit unlimited duplicate global rows. Held honest by
-- ck_plinks_source_key.
--
-- The payoff of the shared table is free: "free gifts offered only with
-- product X" is later a row with a non-NULL source and no migration at all.
-- Same resume situation as `reasons` above: already real on some deployments.
CREATE TABLE IF NOT EXISTS `product_links` (
  `id`                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `source_product_id` INT UNSIGNED    DEFAULT NULL,
  `source_key`        INT UNSIGNED    NOT NULL DEFAULT 0,
  `target_product_id` INT UNSIGNED    NOT NULL,
  `type`              ENUM('cross_sell','free_gift') NOT NULL,
  `active`            TINYINT(1)      NOT NULL DEFAULT 1,
  `sort_order`        SMALLINT        NOT NULL DEFAULT 0,
  `created_at`        TIMESTAMP       NOT NULL DEFAULT current_timestamp(),
  `updated_at`        TIMESTAMP       NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `deleted_at`        TIMESTAMP       NULL DEFAULT NULL,
  `deleted_by`        BIGINT          DEFAULT NULL,
  `deleted_batch`     CHAR(36)        DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_plinks_edge` (`source_key`, `target_product_id`, `type`),
  -- The read the picker actually issues: "cross-sells of product X, ordered".
  KEY `idx_plinks_source` (`source_key`, `type`, `active`, `sort_order`),
  KEY `idx_plinks_target` (`target_product_id`),
  KEY `idx_plinks_deleted` (`deleted_at`),
  KEY `idx_plinks_batch` (`deleted_batch`),
  CONSTRAINT `fk_plinks_source` FOREIGN KEY (`source_product_id`)
    REFERENCES `products` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_plinks_target` FOREIGN KEY (`target_product_id`)
    REFERENCES `products` (`id`) ON DELETE CASCADE,
  CONSTRAINT `ck_plinks_source_key` CHECK (
    `source_key` = COALESCE(`source_product_id`, 0)
  ),
  -- A product cross-selling itself adds a second row for the same goods and
  -- prices it at a discount. Blocked here rather than in a service.
  CONSTRAINT `ck_plinks_not_self` CHECK (
    `source_product_id` IS NULL OR `source_product_id` <> `target_product_id`
  ),
  -- A cross-sell without a source is not a cross-sell, it is the global pool
  -- wearing the wrong label.
  CONSTRAINT `ck_plinks_scope` CHECK (
    `type` <> 'cross_sell' OR `source_product_id` IS NOT NULL
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ═════════════════════════════════════════════════════════════════════════════
-- 3. orders
-- ═════════════════════════════════════════════════════════════════════════════
--
-- ▲ INVARIANT 1 — EVERY MONEY INPUT IS SNAPSHOTTED, NEVER JOINED.
--
--   `country_fees` and `profile_fees` are admin-editable configuration. A
--   profit computed by joining them at read time means raising the KSA
--   delivery fee tomorrow silently rewrites the profit of every historical
--   order, and the wallet stops agreeing with what was actually paid.
--   `country_fee_history` exists because someone already saw this coming.
--   So: delivery_fee, currency_code, exchange_rate, lift_split_bp and the
--   per-line unit_cost are COPIES taken when the lines lock. Config drift
--   after that point must not move one historical number.
--
-- ▲ INVARIANT 2 — STATUS ADVANCES BY ATOMIC CONDITIONAL UPDATE.
--
--     UPDATE orders SET status = ?
--      WHERE id = ? AND status = ? AND epoch = ?;
--
--   affected_rows = 0 means someone moved it first → 409. Never SELECT the
--   status, decide in application code, then write: two agents confirming the
--   same order in the same millisecond is the case that deducts stock twice.
--
-- Cache policy: the ORDER LIST IS NOT CACHED ON THE COMBINATORIAL TIER.
-- Doctrine §5.1 puts filtered lists at 6h, and that is correct for a catalog
-- whose rows change weekly. This queue is worked live by call-center agents;
-- a six-hour document means two agents ring the same customer. The list is
-- served from idx_orders_queue with a 30s TTL at most; the COUNTS are cached
-- separately (5m) because they are the expensive half and tolerate lag.
-- A single order document caches at 60s, invalidated by `del` on every write.
CREATE TABLE `orders` (
  `id`             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  -- Human-facing. What an agent reads down the phone; never the PK.
  `reference`      VARCHAR(20)     NOT NULL,

  `type`           ENUM('drop_shipping','call_center','logistic','full_operation') NOT NULL,
  `status`         ENUM(
                     'pending','processing','no_answer','duplicated','cancelled','confirmed',
                     'wfd','dip','delivered','returned'
                   ) NOT NULL,

  `country_id`     INT UNSIGNED    NOT NULL,
  -- Snapshot of countries.currency_code / exchange_rate (INVARIANT 1). A
  -- country re-denominating must not restate settled history.
  `currency_code`  CHAR(3)         NOT NULL,
  `exchange_rate`  DECIMAL(16,6)   NOT NULL DEFAULT 1.000000,

  -- WHO OWNS THIS ORDER. Always a real user: the marketer on a drop-shipping
  -- order, the merchant on every other type. Soft reference to users(id) —
  -- same database, but resolved by the batched DataLoader in the resolver
  -- layer like every other user reference here.
  `merchant_id`    BIGINT          NOT NULL,
  -- The stock scope this order may draw from, and the whole reason 012 exists.
  --
  --   0            = PLATFORM stock (sale_type = 'dropshipping')
  --   merchant_id  = THAT MERCHANT'S wholesale stock
  --
  -- It mirrors product_skus.merchant_key exactly, and uq_items_merchant_scope
  -- on order_items turns it into a foreign key MySQL refuses to break. Without
  -- it, "merchant A's order pulled merchant B's stock" is a service-layer
  -- promise; with it, the row cannot be inserted at all.
  --
  -- Held honest by ck_orders_merchant_key.
  `merchant_key`   BIGINT          NOT NULL DEFAULT 0,
  -- The call-center agent working it. Ours, not the client's.
  `agent_id`       BIGINT          DEFAULT NULL,

  -- NULL only for drop_shipping, where we ARE the operation and there is no
  -- price list to charge against. Enforced by ck_orders_profile.
  `fee_profile_id` INT UNSIGNED    DEFAULT NULL,
  -- Which external storefront delivered the lead. NULL = created in-house.
  `integration_id` CHAR(7)         DEFAULT NULL,

  -- ── Policy. FROZEN AT CREATION. ────────────────────────────────────────────
  -- Flipping stock_managed ON mid-flight creates a return with no matching
  -- take — free units. Flipping it OFF strands units that were taken and can
  -- never come back. Changing either requires a Reset first, which unwinds
  -- the ledgers before the policy moves.
  `stock_managed`   TINYINT(1)     NOT NULL,
  `finance_managed` TINYINT(1)     NOT NULL,

  -- ── The reset counter. ─────────────────────────────────────────────────────
  -- Scopes every derived row: stock moves, fee accruals, ledger entries and
  -- the apply guard. Reset unwinds the current epoch and increments this, so
  -- a re-confirm writes under epoch N+1 and CANNOT collide with epoch N's
  -- rows — which is what makes reset-edit-reconfirm safe rather than a way to
  -- mint inventory.
  `epoch`           INT UNSIGNED   NOT NULL DEFAULT 1,

  -- ── Client. Editable while the order is unlocked. ─────────────────────────
  `client_name`      VARCHAR(120)  NOT NULL,
  `client_phone`     VARCHAR(32)   NOT NULL,
  `client_phone_alt` VARCHAR(32)   DEFAULT NULL,
  `client_email`     VARCHAR(190)  DEFAULT NULL,
  `client_city`      VARCHAR(120)  DEFAULT NULL,
  `client_address`   VARCHAR(500)  DEFAULT NULL,

  -- ── Money. ─────────────────────────────────────────────────────────────────
  -- The marketer declares ONE number for the whole order; he never prices a
  -- primary line. That asymmetry is why order_items.unit_price is NULL on
  -- primary rows — see ck_items_price.
  -- Editable only with orders.primaryTotal.edit.
  `primary_total`      DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  -- Revenue added by up-sell and cross-sell lines, which ARE priced per piece.
  -- Tracked apart from primary_total so the original order is still legible
  -- after the operation has worked it.
  `lift_total`         DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `grand_total`        DECIMAL(12,2) NOT NULL DEFAULT 0.00,

  `primary_cost_total` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `lift_cost_total`    DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  -- Zero revenue by definition; the cost is real and comes off the marketer's
  -- HALF OF THE LIFT ONLY — see the settlement formula below.
  `free_gift_cost`     DECIMAL(12,2) NOT NULL DEFAULT 0.00,

  -- Snapshot of country_fees.delivery_fee (+ any product override), charged
  -- ONCE PER ORDER, not per product: one order is one country, one lane, one
  -- delivery.
  `delivery_fee`       DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  -- How the lift profit splits with the marketer, in basis points of the
  -- lift. 5000 = the 50/50 default. A column and not a constant because the
  -- split is a commercial term that gets renegotiated, and renegotiating it
  -- must not be a deploy.
  `lift_split_bp`      SMALLINT UNSIGNED NOT NULL DEFAULT 5000,

  -- ── Settlement result. NULL until the billing point is reached. ───────────
  --
  --   primary_net       = primary_total − primary_cost_total − delivery_fee
  --   lift_profit       = lift_total − lift_cost_total
  --   marketer_lift     = lift_profit × lift_split_bp / 10000
  --   company_lift      = lift_profit − marketer_lift        ← never touched
  --   marketer_lift_net = marketer_lift − free_gift_cost
  --   payout            = primary_net + marketer_lift_net
  --
  -- primary_net is UNTOUCHABLE: a free gift is funded out of the extra profit
  -- it was given away to win, never out of the marketer's original margin.
  -- ck_orders_gift_floor makes that structural rather than remembered — a gift
  -- costing more than the lift it came with is the company's to absorb.
  -- primary_net itself MAY go negative: a marketer who declares a selling
  -- price below cost has sold at a loss, and the wallet says so.
  `marketer_primary_net` DECIMAL(12,2) DEFAULT NULL,
  `marketer_lift_net`    DECIMAL(12,2) DEFAULT NULL,
  `company_lift_net`     DECIMAL(12,2) DEFAULT NULL,
  `fees_total`           DECIMAL(12,2) DEFAULT NULL,

  -- ── Call tracking. ────────────────────────────────────────────────────────
  -- Denormalized from order_contacts, written in the same transaction as the
  -- contact row. The log is the truth; these two exist so the queue can filter
  -- on "streak >= 7" without an aggregate per row.
  `call_attempts`     SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  `no_answer_streak`  TINYINT UNSIGNED  NOT NULL DEFAULT 0,
  `cancel_reason_id`  SMALLINT UNSIGNED DEFAULT NULL,

  -- ── Lifecycle stamps. ─────────────────────────────────────────────────────
  -- DENORMALIZED READ CACHE of the ledgers, for the badge on the view page.
  -- ▲ INVARIANT 3 — NEVER BRANCH A MUTATION ON THESE. Whether stock may be
  -- applied is decided by INSERTing into order_phase_applied and letting the
  -- primary key answer; whether money moved is SUM(order_ledger). A boolean
  -- read outside the transaction is the classic double-apply (§5.1).
  `stock_applied_at`   TIMESTAMP NULL DEFAULT NULL,
  `finance_settled_at` TIMESTAMP NULL DEFAULT NULL,
  `confirmed_at`       TIMESTAMP NULL DEFAULT NULL,
  `closed_at`          TIMESTAMP NULL DEFAULT NULL,

  `created_at`    TIMESTAMP NOT NULL DEFAULT current_timestamp(),
  `updated_at`    TIMESTAMP NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  `deleted_at`    TIMESTAMP NULL DEFAULT NULL,
  `deleted_by`    BIGINT    DEFAULT NULL,
  `deleted_batch` CHAR(36)  DEFAULT NULL,

  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_orders_reference` (`reference`),
  -- Not a uniqueness rule — `id` is already unique. It exists ONLY to be a
  -- legal FK target, so order_items can point at (order_id, merchant_key) and
  -- have the database carry the merchant scope down to every line. Same trick
  -- as uq_lane_id_to on shipping_lanes.
  UNIQUE KEY `uq_orders_id_merchant` (`id`, `merchant_key`),

  -- ── Indexes. This table is millions of rows inside a year at 10k–100k/day. ─
  -- The queue, and the only read that must never degrade. Leading `deleted_at`
  -- keeps archived orders out of the range rather than filtering them after.
  KEY `idx_orders_queue`    (`deleted_at`, `status`, `created_at`, `id`),
  KEY `idx_orders_merchant` (`merchant_id`, `status`, `created_at`),
  KEY `idx_orders_agent`    (`agent_id`, `status`, `created_at`),
  KEY `idx_orders_country`  (`country_id`, `status`, `created_at`),
  -- Duplicate detection on intake and the agent's search box, one lookup.
  KEY `idx_orders_phone`    (`client_phone`),
  KEY `idx_orders_created`  (`created_at`, `id`),
  KEY `idx_orders_batch`    (`deleted_batch`),
  KEY `idx_orders_profile`  (`fee_profile_id`),
  KEY `idx_orders_integration` (`integration_id`),
  KEY `idx_orders_reason`   (`cancel_reason_id`),

  CONSTRAINT `fk_orders_country` FOREIGN KEY (`country_id`)
    REFERENCES `countries` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_orders_profile` FOREIGN KEY (`fee_profile_id`)
    REFERENCES `profile_fees` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_orders_integration` FOREIGN KEY (`integration_id`)
    REFERENCES `integrations` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_orders_reason` FOREIGN KEY (`cancel_reason_id`)
    REFERENCES `reasons` (`id`) ON DELETE RESTRICT,

  -- A drop-shipping order buys from the PLATFORM, so its scope is 0 and it can
  -- only reach sale_type='dropshipping' SKUs. Every other type is a merchant
  -- working his OWN stock, so its scope is his id and it can only reach his
  -- wholesale rows. Neither can be typed in wrong: this CHECK derives the key
  -- from columns already on the row.
  CONSTRAINT `ck_orders_merchant_key` CHECK (
    `merchant_key` = CASE WHEN `type` = 'drop_shipping' THEN 0 ELSE `merchant_id` END
  ),
  -- Drop-shipping IS our operation end to end; there is no third party to
  -- price it and no way to switch stock or finance off.
  CONSTRAINT `ck_orders_dropship` CHECK (
    `type` <> 'drop_shipping'
    OR (`fee_profile_id` IS NULL AND `stock_managed` = 1 AND `finance_managed` = 1)
  ),
  -- Every other type is work performed FOR someone against an agreed price
  -- list. Without a profile there is nothing to bill and no way to decide
  -- whether stock and finance are ours to handle.
  CONSTRAINT `ck_orders_profile` CHECK (
    `type` = 'drop_shipping' OR `fee_profile_id` IS NOT NULL
  ),
  -- A call-center-only engagement never touches goods or money.
  CONSTRAINT `ck_orders_callcenter` CHECK (
    `type` <> 'call_center' OR (`stock_managed` = 0 AND `finance_managed` = 0)
  ),
  -- The status machine, by phase. `logistic` starts at wfd and never sees the
  -- call-center states; `call_center` ends at confirmed and never ships.
  CONSTRAINT `ck_orders_status_type` CHECK (
    (`type` = 'call_center' AND `status` IN
        ('pending','processing','no_answer','duplicated','cancelled','confirmed'))
    OR (`type` = 'logistic' AND `status` IN
        ('wfd','dip','delivered','returned','cancelled'))
    OR `type` IN ('drop_shipping','full_operation')
  ),
  -- A cancelled order with no reason is a report nobody can act on, and the
  -- agent will not come back to fill it in.
  CONSTRAINT `ck_orders_cancel_reason` CHECK (
    `status` <> 'cancelled' OR `cancel_reason_id` IS NOT NULL
  ),
  -- The free gift is funded from the marketer's half of the lift and stops
  -- there. Anything beyond it is the company's to absorb — never a silent
  -- bite out of primary_net.
  CONSTRAINT `ck_orders_gift_floor` CHECK (
    `marketer_lift_net` IS NULL OR `marketer_lift_net` >= 0
  ),
  CONSTRAINT `ck_orders_split_bp` CHECK (`lift_split_bp` <= 10000)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ═════════════════════════════════════════════════════════════════════════════
-- 4. order_items
-- ═════════════════════════════════════════════════════════════════════════════
--
-- FK target for the merchant-scope chain below. `id` is already unique on its
-- own; this index exists solely so (sku_id, merchant_key) is a legal foreign
-- key. It changes no rule about product_skus itself.
ALTER TABLE `product_skus`
  ADD UNIQUE KEY `uq_sku_id_merchant` (`id`, `merchant_key`);

--
-- Four kinds in ONE table, discriminated by `kind`, because they are the same
-- thing — units of a SKU attached to an order — differing only in how they are
-- priced:
--
--   primary     the marketer's own lines. unit_price IS NULL: revenue for all
--               of them together is orders.primary_total, one number he typed.
--   up_sell     MORE UNITS OF THE SAME SKU already on a primary line, priced
--               per piece at a discount off trader_price (40% by default).
--   cross_sell  a DIFFERENT product, drawn from a primary product's
--               product_links list, priced per piece (20% off by default).
--   free_gift   drawn from the global pool. unit_price = 0.
--
-- NO PARENT POINTER. An up-sell is joined to its primary by `sku_id` — it is
-- the same SKU, which is what "add more units" means; 4 primary + 12 up-sell
-- is one GROUP BY, not a foreign key. A cross-sell's originating primary is
-- checked against product_links when the line is created and then has no
-- further use: it changes no price, no cost, and no total. Storing it would
-- buy an indented row on a page that was specified to be as small as possible,
-- and cost a self-referencing FK on the hottest child table here.
--
-- unit_cost is a SNAPSHOT of product_skus.trader_price (INVARIANT 1) and
-- discount_bp is a snapshot of the tier default, because the operator may
-- override the price on the line.
--
-- ─────────────────────────────────────────────────────────────────────────────
-- ▲ INVARIANT 4 — A LINE CANNOT REACH ANOTHER MERCHANT'S STOCK
-- ─────────────────────────────────────────────────────────────────────────────
-- `merchant_key` is carried down onto every line and chained by TWO composite
-- foreign keys:
--
--   (order_id, merchant_key) -> orders(id, merchant_key)
--   (sku_id,   merchant_key) -> product_skus(id, merchant_key)
--
-- The first pins the line to its own order's scope; the second pins it to a
-- SKU that actually sits in that scope. Together they make three things
-- physically unstorable rather than merely forbidden:
--
--   • merchant A's order taking merchant B's wholesale stock
--   • a merchant's order quietly consuming PLATFORM stock (key 0) for free
--   • a drop-shipping order billing against someone's private wholesale row
--
-- This is the same construction as fk_sku_lane, which uses uq_lane_id_to to
-- make MySQL reject a lane whose destination is wrong. A service-layer check
-- would be one forgotten `if` away from giving inventory away; a foreign key
-- is not.
-- The UNIQUE it needs on the parent side is added just above.
CREATE TABLE `order_items` (
  `id`             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `order_id`       BIGINT UNSIGNED NOT NULL,
  `sku_id`         BIGINT UNSIGNED NOT NULL,
  -- Denormalized from the SKU so the cross-sell picker and the grouped table
  -- do not join product_skus for a column that cannot change on a sold line.
  `product_id`     INT UNSIGNED    NOT NULL,
  `kind`           ENUM('primary','up_sell','cross_sell','free_gift') NOT NULL,
  -- Denormalized from the parent order. Not redundant: it is the column both
  -- composite FKs below are built on. See ▲ INVARIANT 4.
  `merchant_key`   BIGINT          NOT NULL DEFAULT 0,
  `qty`            INT UNSIGNED    NOT NULL,
  `unit_cost`      DECIMAL(12,2)   NOT NULL,
  `unit_price`     DECIMAL(12,2)   DEFAULT NULL,
  `discount_bp`    SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  `line_total`     DECIMAL(12,2)   NOT NULL DEFAULT 0.00,
  `created_at`     TIMESTAMP       NOT NULL DEFAULT current_timestamp(),
  `updated_at`     TIMESTAMP       NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`),
  -- One line per (sku, kind). Adding four more units is an edit to the
  -- existing up-sell row, not a second one — otherwise the grouped total the
  -- agent quotes down the phone depends on row order.
  UNIQUE KEY `uq_items_line` (`order_id`, `sku_id`, `kind`),
  KEY `idx_items_order` (`order_id`, `kind`, `id`),
  KEY `idx_items_sku` (`sku_id`),
  KEY `idx_items_order_scope` (`order_id`, `merchant_key`),
  KEY `idx_items_sku_scope` (`sku_id`, `merchant_key`),
  -- ▲ INVARIANT 4, half one: the line inherits its order's merchant scope and
  -- cannot claim a different one.
  CONSTRAINT `fk_items_order` FOREIGN KEY (`order_id`, `merchant_key`)
    REFERENCES `orders` (`id`, `merchant_key`) ON DELETE CASCADE,
  -- ▲ INVARIANT 4, half two — and RESTRICT, hard. A line pointing at a
  -- vanished SKU is an order whose cost can never be recomputed and whose
  -- stock can never be given back.
  CONSTRAINT `fk_items_sku` FOREIGN KEY (`sku_id`, `merchant_key`)
    REFERENCES `product_skus` (`id`, `merchant_key`) ON DELETE RESTRICT,
  -- The pricing asymmetry, made unstorable rather than merely documented.
  CONSTRAINT `ck_items_price` CHECK (
    (`kind` = 'primary' AND `unit_price` IS NULL)
    OR (`kind` = 'free_gift' AND `unit_price` = 0.00)
    OR (`kind` IN ('up_sell','cross_sell') AND `unit_price` IS NOT NULL)
  ),
  CONSTRAINT `ck_items_qty` CHECK (`qty` > 0),
  CONSTRAINT `ck_items_discount_bp` CHECK (`discount_bp` <= 10000)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ═════════════════════════════════════════════════════════════════════════════
-- 5. order_contacts — the calling section
-- ═════════════════════════════════════════════════════════════════════════════
--
-- Append-only. One row per attempt on any channel, and the source of truth
-- behind orders.no_answer_streak.
--
-- The automatic transitions, all in the SAME transaction as the insert:
--
--   result = 'answered'  → streak := 0
--                          pending | no_answer → processing
--                          (confirm stays MANUAL — nothing auto-confirms)
--   result = 'no_answer' → streak := streak + 1
--                          pending → no_answer
--                          streak = 9 → cancelled, cancel_reason_id = 56
--   result = 'sent'      → neither. A dispatched message is not an answer and
--                          must not advance a queue or exhaust the streak.
--
-- Nine is the cap. It is enforced in the service rather than by a CHECK
-- because it is a policy number, not a shape — and a tenth row must still be
-- recordable if someone rings a cancelled order back.
CREATE TABLE `order_contacts` (
  `id`         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `order_id`   BIGINT UNSIGNED NOT NULL,
  -- Which reset generation this attempt belongs to. A reset re-opens the call
  -- flow with a clean streak; the history stays readable.
  `epoch`      INT UNSIGNED    NOT NULL,
  `channel`    ENUM('phone','whatsapp','email') NOT NULL,
  `result`     ENUM('answered','no_answer','sent') NOT NULL,
  `note`       VARCHAR(1000)   DEFAULT NULL,
  `agent_id`   BIGINT          DEFAULT NULL,
  `created_at` TIMESTAMP       NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_contacts_order` (`order_id`, `created_at`),
  KEY `idx_contacts_agent` (`agent_id`, `created_at`),
  CONSTRAINT `fk_contacts_order` FOREIGN KEY (`order_id`)
    REFERENCES `orders` (`id`) ON DELETE CASCADE,
  -- A phone call is answered or it is not; you cannot "send" one. Email is
  -- the mirror image. WhatsApp is genuinely both — sent, then maybe answered.
  CONSTRAINT `ck_contacts_result` CHECK (
    (`channel` = 'phone' AND `result` IN ('answered','no_answer'))
    OR (`channel` = 'email' AND `result` = 'sent')
    OR `channel` = 'whatsapp'
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ═════════════════════════════════════════════════════════════════════════════
-- 6. order_stock_moves — ▲ INVARIANT 1: append-only, signed, never updated
-- ═════════════════════════════════════════════════════════════════════════════
--
-- The table that makes Reset safe. Reversal replays THESE ROWS, never the
-- current order_items — the lines change between the take and the give-back,
-- and a reversal computed from them mints inventory.
--
-- `qty` is SIGNED: negative = taken out of stock, positive = returned to it.
-- One aggregate then answers everything:
--
--   SELECT sku_id, SUM(qty) FROM order_stock_moves
--    WHERE order_id = ? GROUP BY sku_id;      -- 0 = this order holds nothing
--
-- A `direction` enum plus an unsigned qty would need a CASE inside every such
-- sum, and one forgotten CASE is a stock report that reads backwards.
--
-- reason:
--   confirm  units leave stock. drop_shipping/full_operation at 'confirmed';
--            logistic at 'wfd', which is where that type's road starts.
--   reset    the compensating give-back, written by Reset at the epoch being
--            unwound. NOT an UPDATE of the confirm row: "why does this SKU
--            hold 40 units" must stay answerable as a readable list.
--   return   the goods physically came back at 'returned'. A DISTINCT reason
--            from 'reset', because it is a real-world event and not a
--            correction — the two must never be summed as one thing in a
--            returns report. Stock is NOT restored at any earlier status:
--            through wfd and dip the units are genuinely gone.
--   archive  Reset-then-tombstone, run by the archive path.
--
-- The decrement itself is ALWAYS the atomic conditional update named in the
-- comment on product_skus.stock:
--   UPDATE product_skus SET stock = stock - ? WHERE id = ? AND stock >= ?;
-- affected_rows = 0 → the whole transaction aborts. Never SELECT-then-write:
-- two orders taking the last unit in the same millisecond is exactly the case
-- that ends at stock = -1.
CREATE TABLE `order_stock_moves` (
  `id`         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `order_id`   BIGINT UNSIGNED NOT NULL,
  `epoch`      INT UNSIGNED    NOT NULL,
  `sku_id`     BIGINT UNSIGNED NOT NULL,
  `qty`        INT             NOT NULL,
  `reason`     ENUM('confirm','reset','return','archive') NOT NULL,
  `actor_id`   BIGINT          DEFAULT NULL,
  `created_at` TIMESTAMP       NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  KEY `idx_moves_order` (`order_id`, `epoch`),
  -- "What has this SKU's stock been doing?" — the stock audit screen.
  KEY `idx_moves_sku` (`sku_id`, `created_at`),
  CONSTRAINT `fk_moves_order` FOREIGN KEY (`order_id`)
    REFERENCES `orders` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_moves_sku` FOREIGN KEY (`sku_id`)
    REFERENCES `product_skus` (`id`) ON DELETE RESTRICT,
  -- A zero move is a row that says nothing and pollutes every audit.
  CONSTRAINT `ck_moves_qty` CHECK (`qty` <> 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ═════════════════════════════════════════════════════════════════════════════
-- 7. order_fees — accrual, one row per billable event, EVER
-- ═════════════════════════════════════════════════════════════════════════════
--
-- `uq_fees_event` is the whole table. "Per call" in a fee profile means the
-- fee is triggered BY a call and charged ONCE — twelve calls, one
-- `contact.call` row — and that is now enforced by the database instead of by
-- a service remembering to check. Every key in src/finance/fee-options.ts is
-- order-scoped, so this one key shape covers all ten.
--
-- Accrual, not payment: these rows say what is owed. Money moves in
-- order_ledger, at the billing point:
--
--   call_center                        confirmed OR cancelled
--   logistic, full_operation           delivered OR returned
--   drop_shipping                      delivered   (no profile, no fees)
--
-- Reset does NOT write reversals here. Settlement only ever sums rows at the
-- order's CURRENT epoch, so bumping the epoch supersedes the whole accrual in
-- one increment while leaving it legible. The ledger needs real compensation
-- because it may already have paid out; an accrual does not.
--
-- `label` is captured at accrual time, not looked up at render: renaming a fee
-- option must not restate what an invoice said last March.
CREATE TABLE `order_fees` (
  `id`         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `order_id`   BIGINT UNSIGNED NOT NULL,
  `epoch`      INT UNSIGNED    NOT NULL,
  -- Validated against FEE_OPTIONS on write. Never an ENUM: the option list
  -- grows without a migration, which is the point of profile_fees.details.
  `fee_key`    VARCHAR(40)     NOT NULL,
  `amount`     DECIMAL(12,2)   NOT NULL,
  `label`      VARCHAR(120)    NOT NULL,
  `created_at` TIMESTAMP       NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_fees_event` (`order_id`, `epoch`, `fee_key`),
  CONSTRAINT `fk_fees_order` FOREIGN KEY (`order_id`)
    REFERENCES `orders` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ═════════════════════════════════════════════════════════════════════════════
-- 8. order_ledger — ▲ INVARIANT 1: append-only money
-- ═════════════════════════════════════════════════════════════════════════════
--
-- The only place money exists. There is no wallets table and no invoices
-- table because neither is state:
--
--   balance(user) = SELECT SUM(amount) FROM order_ledger WHERE user_id = ?
--   invoice       = those rows GROUPed by period
--
-- A stored balance is a second source of truth that drifts the first time a
-- write fails between the ledger insert and the balance update. If the
-- aggregate ever gets hot, the fix is a periodically-reconciled cache column
-- fed by idx_ledger_user — not a column the app writes by hand.
--
-- Reset writes REVERSING ROWS (reason = 'reverse', opposite sign) at the epoch
-- being unwound. Nothing is deleted, so "he was paid on the 3rd and it was
-- clawed back on the 5th" stays answerable — which is exactly what the
-- marketer will ask.
--
-- user_id NULL = the company's own account (company_lift, collected fees).
CREATE TABLE `order_ledger` (
  `id`         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `order_id`   BIGINT UNSIGNED NOT NULL,
  `epoch`      INT UNSIGNED    NOT NULL,
  `user_id`    BIGINT          DEFAULT NULL,
  `account`    ENUM('marketer_primary','marketer_lift','company_lift','fees') NOT NULL,
  `amount`     DECIMAL(12,2)   NOT NULL,
  `reason`     ENUM('settle','reverse') NOT NULL,
  `created_at` TIMESTAMP       NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`id`),
  -- The wallet read, and the statement, both as one index range.
  KEY `idx_ledger_user` (`user_id`, `created_at`),
  KEY `idx_ledger_order` (`order_id`, `epoch`),
  -- RESTRICT, not CASCADE: money that moved outlives the order row. A force
  -- delete must be refused while any ledger entry stands.
  CONSTRAINT `fk_ledger_order` FOREIGN KEY (`order_id`)
    REFERENCES `orders` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `ck_ledger_amount` CHECK (`amount` <> 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ═════════════════════════════════════════════════════════════════════════════
-- 9. order_phase_applied — the double-apply guard
-- ═════════════════════════════════════════════════════════════════════════════
--
-- Eight tables of ledger are worthless if the apply path can run twice. This
-- table is how it cannot.
--
-- The stock/settlement transaction OPENS with:
--
--   INSERT INTO order_phase_applied (order_id, epoch, phase, actor_id)
--   VALUES (?, ?, 'stock', ?);
--
-- The primary key decides. Two agents confirming in the same millisecond, a
-- retried request, a double-clicked button, a queue redelivery: one INSERT
-- wins and the losers take a duplicate-key error and roll back before a
-- single unit has moved. No SELECT, no application-level "did we already?",
-- no window between the check and the write.
--
-- Rows are NEVER deleted. Reset does not clear the guard, it bumps
-- orders.epoch — so re-confirming inserts (id, N+1, 'stock'), which is a
-- different key and legitimately free, while (id, N, 'stock') stands forever
-- as proof that epoch N was applied.
CREATE TABLE `order_phase_applied` (
  `order_id`   BIGINT UNSIGNED NOT NULL,
  `epoch`      INT UNSIGNED    NOT NULL,
  `phase`      ENUM('stock','finance') NOT NULL,
  `actor_id`   BIGINT          DEFAULT NULL,
  `applied_at` TIMESTAMP       NOT NULL DEFAULT current_timestamp(),
  PRIMARY KEY (`order_id`, `epoch`, `phase`),
  CONSTRAINT `fk_phase_order` FOREIGN KEY (`order_id`)
    REFERENCES `orders` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
