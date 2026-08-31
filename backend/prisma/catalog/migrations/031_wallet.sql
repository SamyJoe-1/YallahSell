-- 031_wallet.sql — the Wallet.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHAT THIS IS
-- ═════════════════════════════════════════════════════════════════════════════
--
--     One wallet per user. Three cards on top of it:
--
--       1. Pending Balance     Σ settled money an accountant has parked
--       2. Withdrawn Balance   Σ settled money an accountant has approved
--                              (the spendable / owed figure)
--       3. Estimated Revenue   Σ PROJECTED payout of orders that have not
--                              settled yet — status ∈ (confirmed, wfd, dip),
--                              finance_managed = 1
--
-- ─────────────────────────────────────────────────────────────────────────────
-- WHAT THIS IS NOT
-- ─────────────────────────────────────────────────────────────────────────────
--   • NOT a second money ledger. `order_ledger` (016) stays THE place money
--     exists. Every figure below is a projection of it or a workflow flag on
--     top of it — never a competing record of what an order paid.
--   • NOT multi-currency storage. `order_ledger.amount` is in the order's own
--     country currency and always was. This migration adds ONE derived column,
--     `base_amount`, that is that same money in USD, converted ONCE at
--     settlement via the order's snapshotted `exchange_rate` and then frozen —
--     the only figure that is summable across a wallet holding orders from
--     twenty countries. `exchange_rate` is "units of local per 1 USD" (see
--     admin.catalog.service usdPerUnit = 1 / exchange_rate), so the conversion
--     is  base = amount / exchange_rate.
--   • NOT a payout / cash-out system. That is a later migration. `wallet_txn`
--     carries a `kind` column with 'payout' reserved so it can arrive without
--     reshaping this table, but nothing writes it yet.
--
-- ─────────────────────────────────────────────────────────────────────────────
-- THE MONEY-MOVES-ON-DELIVERED RULE
-- ─────────────────────────────────────────────────────────────────────────────
-- Nothing is owed to a user before an order is DELIVERED (or RETURNED, which
-- settles fees only). `confirmed / wfd / dip` produce NOTHING real — they feed
-- card 3, the estimate, and that is all. The instant `settleFinance` writes the
-- `order_ledger` rows for a delivered order, this migration's `wallet_txn` row
-- is written in the SAME transaction with status 'approved', and card 2 goes
-- up. An accountant may then move that one row to 'pending' (→ card 1) or
-- 'rejected' (→ neither); the `order_ledger` rows never move, because what the
-- order economically produced did not change — only whether we are paying it.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- HANDLING SCALE (×100 → ~200k orders/day)
-- ═════════════════════════════════════════════════════════════════════════════
--   • Cards 1 & 2 are read from `wallet_rollup` — ONE row per user, one PK
--     lookup, no aggregation. It is delta-maintained by the four rare events
--     that can move a settled figure (settle, reverse/reset, accountant
--     approve/hold/reject) — never by an order edit, of which there are many.
--   • Card 3 is  SUM(orders.projected_payout_base)  over ONE merchant's OPEN
--     finance orders — a bounded set (hundreds–low thousands, it drains as
--     orders deliver) behind idx_orders_merchant. Cached ~5 min. The per-order
--     projection is a STORED column, refreshed when the order's totals or
--     status change, so the SUM never re-runs the settlement formula per row.
--   • The transaction grid is keyset pagination on idx_wtxn_list
--     (user_id, created_at, id). Never an OFFSET, never a scan.
--   • Nightly reconciliation compares `wallet_rollup` against a fresh SUM over
--     `wallet_txn`, and that against `order_ledger`, for users touched since a
--     watermark — the drift alarm, not a read path.
--
-- ═════════════════════════════════════════════════════════════════════════════


-- ═════════════════════════════════════════════════════════════════════════════
-- 1. order_ledger.base_amount — the same money, in USD, frozen at write
-- ═════════════════════════════════════════════════════════════════════════════
--
-- DECIMAL(14,2): one ledger row is DECIMAL(12,2) of local currency; divided by
-- a rate that can be < 1 (a currency stronger than the dollar) it needs a
-- little more head-room, and 14 digits is $999,999,999,999.99 per row — far
-- past any single settlement.
--
-- Written by `settleFinance` / `reverseFinance` alongside `amount`, in the same
-- createMany. NEVER recomputed on read: a rate edit tomorrow must not restate a
-- wallet that was already paid. This mirrors INVARIANT 1 on `orders` — every
-- money input is snapshotted, never joined.
ALTER TABLE `order_ledger`
  ADD COLUMN `base_amount` DECIMAL(14,2) NOT NULL DEFAULT 0.00 AFTER `amount`;

-- Backfill existing rows. `amount <> 0` is guaranteed by ck_ledger_amount, so
-- `base_amount = 0.00` reliably means "not yet converted" and the guard makes
-- this safe to re-run after a fix. NULLIF guards the (impossible-but-cheap)
-- zero rate; a USD country's rate is 1.000000 and converts to itself.
UPDATE `order_ledger` l
  JOIN `orders` o ON o.`id` = l.`order_id`
   SET l.`base_amount` = ROUND(l.`amount` / NULLIF(o.`exchange_rate`, 0), 2)
 WHERE l.`base_amount` = 0.00;


-- ═════════════════════════════════════════════════════════════════════════════
-- 2. orders.projected_payout_base — card 3's per-order input, in USD
-- ═════════════════════════════════════════════════════════════════════════════
--
-- The `settle()` payout this order WOULD produce if it delivered right now,
-- converted to USD. Meaningful only while the order is an open finance order
-- (status ∈ confirmed/wfd/dip, finance_managed = 1); NULL otherwise, and the
-- card 3 SUM reads NULL as "not counted".
--
-- A STORED column and not a live formula because card 3 is a SUM across a
-- merchant's whole open book — re-deriving the settlement math per row on every
-- wallet load is the §5 violation. It is refreshed by the orders module when
-- the lines lock, when totals change, and on entry to / exit from the open
-- set. Slightly stale between a mid-flight edit and the next status move is
-- acceptable for a figure literally labelled "estimated"; the nightly
-- reconcile makes it exact.
ALTER TABLE `orders`
  ADD COLUMN `projected_payout_base` DECIMAL(14,2) NULL DEFAULT NULL
  AFTER `company_lift_net`;

-- No backfill: left NULL, populated lazily by the next totals/status write on
-- each open order and swept exact by the reconcile job. A cold card 3 reading
-- low for the first few minutes after deploy is self-healing and harmless.


-- ═════════════════════════════════════════════════════════════════════════════
-- 3. wallet_txn — one row per settled payout, and the accountant's workflow
-- ═════════════════════════════════════════════════════════════════════════════
--
-- The grain is "a user was settled for one order at one epoch" — which is
-- exactly what the grid shows as a transaction and what the detail drawer
-- expands (order ref, the fee lines from `order_fees`, the cost lines from
-- `order_items`, the marketer_primary / marketer_lift / fees split from
-- `order_ledger`, all at this row's epoch).
--
-- `gross_base` is Σ of THIS user's `order_ledger.base_amount` for (order,
-- epoch) — settle rows plus any reverse rows — so it already nets his fee
-- charge against his payout and a fully-reversed epoch nets to zero (and gets
-- no row). It is the ONLY figure the cards sum.
--
-- `status` is the accountant flag and the ONLY mutable column here:
--   approved  written on delivery, auto. Feeds card 2.
--   pending   accountant parked it. Feeds card 1.
--   rejected  accountant refused it. Feeds neither. `order_ledger` is NOT
--             touched — the economic fact stands, the payment is withheld.
--
-- `uq_wtxn_event (user_id, kind, order_id, epoch)` is the idempotency guard,
-- the same shape as `order_phase_applied`: a retried settlement, a
-- double-delivered webhook, a queue redelivery all collide on it. A Reset
-- re-settles under epoch N+1, a different key — legitimately a new row, while
-- the epoch-N row is flipped to 'rejected' with note 'reset'.
CREATE TABLE `wallet_txn` (
  `id`            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,

  -- The wallet owner. Soft reference to users(id) — resolved by the batched
  -- DataLoader in the resolver layer like every other user id in this schema.
  -- This is `orders.merchant_id` for a 'order' row: the marketer on a
  -- drop-shipping order, the merchant on every other type. The company's own
  -- ledger position (order_ledger.user_id IS NULL) is NOT a wallet and never
  -- gets a row here.
  `user_id`       BIGINT          NOT NULL,

  -- 'order'      settlement of one order at one epoch (the only writer today).
  -- 'adjustment' a manual correction — reserved, needs an admin + reason.
  -- 'payout'     a cash-out — reserved for the later payout migration.
  `kind`          ENUM('order','adjustment','payout') NOT NULL DEFAULT 'order',

  -- Set for 'order', NULL otherwise. ck_wtxn_order_shape holds the pairing.
  `order_id`      BIGINT UNSIGNED DEFAULT NULL,
  `epoch`         INT UNSIGNED    DEFAULT NULL,

  -- USD, signed. Negative is real: a returned drop-shipping order settles an
  -- RTO fee and nothing else, so the user's position for it is below zero.
  `gross_base`    DECIMAL(14,2)   NOT NULL,

  -- The order's own currency and the same money in it, for display only
  -- ("you were paid 4,300.00 EGP"). Historical fact, never reconverted.
  `currency_code` CHAR(3)         DEFAULT NULL,
  `gross_src`     DECIMAL(14,2)   DEFAULT NULL,

  `status`        ENUM('approved','pending','rejected') NOT NULL DEFAULT 'approved',

  -- Accountant trail. `note` also carries system reasons ('reset').
  `note`          VARCHAR(500)    DEFAULT NULL,
  `decided_by`    BIGINT          DEFAULT NULL,
  `decided_at`    TIMESTAMP       NULL DEFAULT NULL,

  `created_at`    TIMESTAMP       NOT NULL DEFAULT current_timestamp(),

  PRIMARY KEY (`id`),

  -- Idempotent settlement. For 'adjustment'/'payout' the NULL order_id/epoch
  -- make every row distinct (MySQL treats NULLs as unequal in a UNIQUE index),
  -- which is what we want — each manual entry is deliberate and singular.
  UNIQUE KEY `uq_wtxn_event` (`user_id`, `kind`, `order_id`, `epoch`),

  -- The grid: one user, newest first, keyset-paginated. Covering for the
  -- common case.
  KEY `idx_wtxn_list`   (`user_id`, `created_at`, `id`),
  -- The filter bar's status facet, and the rollup reconciliation sum.
  KEY `idx_wtxn_status` (`user_id`, `status`, `created_at`),
  -- Detail lookups and reverse-from-order-side (Reset flipping the epoch-N row).
  KEY `idx_wtxn_order`  (`order_id`, `epoch`),

  -- Money outlives everything. A force-delete of an order is already refused
  -- by fk_ledger_order while any ledger row stands; this refuses it while any
  -- wallet transaction stands too. Same RESTRICT, same reason.
  CONSTRAINT `fk_wtxn_order` FOREIGN KEY (`order_id`)
    REFERENCES `orders` (`id`) ON DELETE RESTRICT,

  -- A 'order' row without its order coordinates is unreadable in the drawer
  -- and unreconcilable. Enforced, not trusted.
  CONSTRAINT `ck_wtxn_order_shape` CHECK (
    `kind` <> 'order'
    OR (`order_id` IS NOT NULL AND `epoch` IS NOT NULL AND `currency_code` IS NOT NULL)
  ),
  -- A zero settlement is not a transaction. The writer skips it; this makes
  -- that structural.
  CONSTRAINT `ck_wtxn_gross` CHECK (`kind` <> 'order' OR `gross_base` <> 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ═════════════════════════════════════════════════════════════════════════════
-- 4. wallet_rollup — cards 1 & 2, one row per user, delta-maintained
-- ═════════════════════════════════════════════════════════════════════════════
--
-- The whole point of this table: a user refreshing the wallet page every
-- second costs ONE primary-key row read, not a SUM over five years of
-- `wallet_txn`. It is kept in sync inside the same transaction as every event
-- that can move a settled figure:
--
--   settleFinance         + gross_base  → withdrawn_base
--   reverseFinance/Reset   − gross_base  from whichever bucket it was in
--   accountant approve/hold/reject       move gross_base between buckets
--
-- Never touched by an order-total edit — those move card 3 only, which is not
-- stored here. `ver` increments on every mutation and is the cache-key version
-- for the wallet document, so a stale Redis copy is impossible to serve.
--
-- DECIMAL(16,2): a lifetime sum of DECIMAL(14,2) transactions. 16 digits is
-- $99 trillion — headroom that costs nothing.
--
-- Rows are created lazily (INSERT … ON DUPLICATE KEY UPDATE on first
-- settlement). A user with no row has an implicit all-zero wallet.
CREATE TABLE `wallet_rollup` (
  `user_id`        BIGINT          NOT NULL,
  `pending_base`   DECIMAL(16,2)   NOT NULL DEFAULT 0.00,
  `withdrawn_base` DECIMAL(16,2)   NOT NULL DEFAULT 0.00,
  `ver`            BIGINT UNSIGNED NOT NULL DEFAULT 0,
  `updated_at`     TIMESTAMP       NOT NULL DEFAULT current_timestamp()
                     ON UPDATE current_timestamp(),
  PRIMARY KEY (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ═════════════════════════════════════════════════════════════════════════════
-- 5. Backfill from history
-- ═════════════════════════════════════════════════════════════════════════════
--
-- Every already-settled (user, order, epoch) becomes one 'approved' wallet_txn.
-- Summing settle AND reverse rows together means a Reset-unwound epoch nets to
-- zero and the HAVING drops it — no row for money that was clawed back. The
-- created_at is the order's real settlement moment so the grid's history reads
-- true from day one.
INSERT INTO `wallet_txn`
  (`user_id`, `kind`, `order_id`, `epoch`, `gross_base`, `currency_code`, `gross_src`, `status`, `created_at`)
SELECT
  l.`user_id`,
  'order',
  l.`order_id`,
  l.`epoch`,
  ROUND(SUM(l.`amount` / NULLIF(o.`exchange_rate`, 0)), 2) AS gross_base,
  o.`currency_code`,
  ROUND(SUM(l.`amount`), 2) AS gross_src,
  'approved',
  COALESCE(o.`finance_settled_at`, o.`updated_at`)
FROM `order_ledger` l
JOIN `orders` o ON o.`id` = l.`order_id`
WHERE l.`user_id` IS NOT NULL
GROUP BY l.`user_id`, l.`order_id`, l.`epoch`, o.`currency_code`,
         o.`finance_settled_at`, o.`updated_at`
HAVING ABS(ROUND(SUM(l.`amount` / NULLIF(o.`exchange_rate`, 0)), 2)) >= 0.01;

-- Seed the rollup from those rows. All backfilled transactions are 'approved',
-- so pending_base is 0 and only withdrawn_base needs filling.
INSERT INTO `wallet_rollup` (`user_id`, `withdrawn_base`)
SELECT `user_id`, SUM(`gross_base`)
FROM `wallet_txn`
WHERE `status` = 'approved'
GROUP BY `user_id`
ON DUPLICATE KEY UPDATE `withdrawn_base` = VALUES(`withdrawn_base`);
