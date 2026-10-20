-- 080_order_paid.sql — COD "Set as paid": a delivered, finance-managed order no longer pays out on delivery.
--
-- WHY
--   A profile with Payment ON means WE collect the customer's cash. Until now
--   the wallet moved (profit in, fees out) the instant the courier marked the
--   order delivered — before the cash had actually reached us. Now delivery
--   alone moves NOTHING; an accountant confirms receipt in BULK ("Set as paid")
--   and only then is the order settled (profit − fees lands in the wallet).
--
-- SHAPE
--   orders.paid — 1 = the order's money has been settled into the wallet (or
--   never needed to be), 0 = not yet. It only MEANS something for
--   `finance_managed = 1 AND status = 'delivered'`. Everything else is left 0
--   and ignored. Reset puts it back to 0 in the same transaction as the wallet
--   reversal.
--
-- BACKFILL (production has live data)
--   Every order that is ALREADY delivered with finance_managed = 1 was settled
--   under the old rule, so it is stamped paid = 1 and keeps behaving exactly as
--   before. Only orders that reach `delivered` AFTER this migration use the new
--   flow. Orders mid-flight at deploy time (confirmed / wfd / dip) default to
--   paid = 0, i.e. they follow the new flow when they deliver.
--
-- NO INDEX: the bulk action addresses orders by primary key (an id list), and
-- nothing filters on this column alone. Add one only if a "Unpaid" queue filter
-- ever becomes a hot path.
--
-- NOT re-runnable (plain ADD COLUMN) — the runner applies it once.

ALTER TABLE `orders`
  ADD COLUMN `paid` TINYINT(1) NOT NULL DEFAULT 0 AFTER `finance_settled_at`;

UPDATE `orders`
   SET `paid` = 1
 WHERE `status` = 'delivered'
   AND `finance_managed` = 1;
