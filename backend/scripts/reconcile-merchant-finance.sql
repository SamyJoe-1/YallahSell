-- READ-ONLY reconciliation: Analytics (Reports) vs Wallet for ONE merchant.
-- Run against the catalog DB. Only SELECTs; nothing is written.
-- Set the merchant and the window. For a lifetime comparison with the wallet
-- cards use '1970-01-01' .. '2999-01-01'. Window is on delivered_at; if your
-- Reports page filters a different date field, change `o.delivered_at` below.
SET @m    = 47;
SET @from = '1970-01-01';
SET @to   = '2999-01-01';

-- 1) Delivered orders split by payment: COD, costs and the NEW margin formula.
--    paid + unpaid COD = Analytics Revenue. Margin counts only the paid bucket
--    (finance_managed + unpaid contributes 0).
SELECT o.payment,
       o.finance_managed,
       COUNT(*)                                        AS orders,
       SUM(o.grand_total)                              AS cod,
       SUM(o.primary_cost_total + o.lift_cost_total + o.free_gift_cost) AS product_cost,
       SUM(o.delivery_fee + o.callcenter_fee + o.rto_fee)               AS op_fees,
       SUM(COALESCE(ff.fees, 0))                       AS profile_fees,
       SUM(CASE WHEN o.finance_managed = 1 AND o.payment = 'unpaid' THEN 0 ELSE
             o.grand_total
             - o.primary_cost_total - o.lift_cost_total - o.free_gift_cost
             - o.delivery_fee - o.callcenter_fee - o.rto_fee
             - COALESCE(ff.fees, 0) END)               AS margin_new,
       SUM(o.grand_total
             - o.primary_cost_total - o.lift_cost_total - o.free_gift_cost
             - o.delivery_fee - o.callcenter_fee - o.rto_fee
             - COALESCE(ff.fees, 0))                   AS margin_old,
       SUM(o.finance_settled_at IS NOT NULL)           AS settled_orders
  FROM orders o
  LEFT JOIN (SELECT order_id, epoch, SUM(amount) AS fees FROM order_fees GROUP BY order_id, epoch) ff
         ON ff.order_id = o.id AND ff.epoch = o.epoch
 WHERE o.merchant_id = @m AND o.deleted_at IS NULL AND o.status = 'delivered'
   AND o.delivered_at >= @from AND o.delivered_at < @to
 GROUP BY o.payment, o.finance_managed
 ORDER BY o.payment, o.finance_managed;

-- 2) Wallet "Total Fees" pieces (lifetime, as wallet.service.ts totalFees()):
--    a) ledger fee rows (stored negative)
SELECT 'ledger_fees' AS part, o.currency_code, -SUM(l.amount) AS amount
  FROM order_ledger l JOIN orders o ON o.id = l.order_id
 WHERE l.user_id = @m AND l.account = 'fees'
 GROUP BY o.currency_code;

--    b) delivered drop-shipping, settled, no fee profile: costs inside commission
SELECT 'settled_dropship_costs' AS part, currency_code,
       SUM(delivery_fee + callcenter_fee + primary_cost_total + lift_cost_total
           + free_gift_cost + COALESCE(company_lift_net, 0)) AS amount
  FROM orders
 WHERE merchant_id = @m AND deleted_at IS NULL AND type = 'drop_shipping'
   AND fee_profile_id IS NULL AND status = 'delivered'
   AND finance_settled_at IS NOT NULL AND exchange_rate > 0
 GROUP BY currency_code;

--    c) store subscription fees (USD) — never part of Margin profit
SELECT 'store_fees' AS part, 'USD' AS currency_code, -SUM(gross_base) AS amount
  FROM wallet_txn
 WHERE user_id = @m AND kind = 'store_fee' AND status = 'approved';

-- 3) Delivered orders whose margin the wallet and Analytics could still treat
--    differently: finance_managed = 0 (wallet ignores them entirely).
SELECT COUNT(*) AS delivered_not_finance_managed, SUM(grand_total) AS cod
  FROM orders
 WHERE merchant_id = @m AND deleted_at IS NULL AND status = 'delivered'
   AND finance_managed = 0
   AND delivered_at >= @from AND delivered_at < @to;

-- 4) Delivered, paid, finance-managed orders that are NOT settled — a paid order
--    with no settlement would make wallet fees lower than Analytics costs.
SELECT COUNT(*) AS paid_but_unsettled, SUM(grand_total) AS cod
  FROM orders
 WHERE merchant_id = @m AND deleted_at IS NULL AND status = 'delivered'
   AND finance_managed = 1 AND payment = 'paid' AND finance_settled_at IS NULL;

-- HOW TO READ IT (lifetime window)
--   Analytics Revenue        = cod(paid) + cod(unpaid)          [query 1]
--   Wallet Total Orders      = cod(paid, finance_managed = 1)   [query 1]
--   Wallet Total Fees        = ledger_fees + settled_dropship_costs + store_fees
--   Analytics Margin (new)   = margin_new total                 [query 1]
--   Expected: Margin ≈ Wallet Total Orders − (Total Fees − store_fees)
--   Any remaining gap = rows in query 3 / 4, or fee_profile orders whose profile
--   fees sit in order_fees (Analytics) vs ledger rows (wallet).
