-- 094_order_payment.sql — orders.paid (BOOLEAN) → orders.payment ENUM('unpaid','paid','refunded').
--
-- WHY
--   080 modelled "has the COD cash been confirmed" as one boolean. A delivered,
--   paid order can now be REFUNDED, which is a third state a boolean cannot hold:
--       unpaid ──Set as paid──► paid ──Refund──► refunded
--   Refund (bulk) moves a delivered + paid order to `returned` in ONE transaction:
--   a negative `wallet_txn` (kind 'refund') mirrors the payout that was pushed,
--   the original payout stays `approved` and untouched, the order_ledger gets
--   compensating rows, and the order's stock goes back on the shelf.
--
-- BACKFILL (production has live data)
--   paid = 1  →  payment = 'paid'
--   paid = 0  →  payment = 'unpaid'   (the column default)
--   No order is `refunded` yet — that state only exists from this migration on.
--
-- ALSO IN THIS FILE
--   • wallet_txn.kind gains 'refund'. The settlement row is (user, 'order',
--     order, epoch) UNIQUE, so the mirror row cannot reuse kind 'order'; its own
--     kind also keeps every existing `kind = 'order'` query (cards, purge,
--     recalc) blind to it by construction.
--   • order_ledger.reason gains 'refund' so a refund's compensating rows are
--     distinguishable from a Reset's ('reverse') — a Reset flips the txn to
--     rejected, a refund deliberately does not.
--   • ck_wtxn_refund_shape: a refund row carries its order coordinates and is
--     never zero (same rule ck_wtxn_gross applies to 'order').
--
-- NO INDEX on `payment`: the queue narrows by merchant/status first, and the
-- Refunded / Paid filters only ever AND onto that. Add one only if a
-- payment-only listing becomes a hot path.
--
-- DEPLOY ORDER: this DROPS `orders.paid`. Run it, then restart the backend in
-- the same window — the previous build still selects `paid`.
--
-- NOT re-runnable (plain ADD COLUMN) — the runner applies it once.

ALTER TABLE `orders`
  ADD COLUMN `payment` ENUM('unpaid','paid','refunded') NOT NULL DEFAULT 'unpaid' AFTER `finance_settled_at`;

UPDATE `orders`
   SET `payment` = 'paid'
 WHERE `paid` = 1;

ALTER TABLE `orders`
  DROP COLUMN `paid`;

ALTER TABLE `wallet_txn`
  MODIFY COLUMN `kind` ENUM('order','adjustment','payout','refund') NOT NULL DEFAULT 'order';

ALTER TABLE `order_ledger`
  MODIFY COLUMN `reason` ENUM('settle','reverse','refund') NOT NULL;

ALTER TABLE `wallet_txn`
  ADD CONSTRAINT `ck_wtxn_refund_shape` CHECK (
    `kind` <> 'refund'
    OR (`order_id` IS NOT NULL AND `epoch` IS NOT NULL
        AND `currency_code` IS NOT NULL AND `gross_base` <> 0)
  );
