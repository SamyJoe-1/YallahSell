-- 147 - Order Purchases: what we pay the supplier includes the delivery fees.
--
-- Owed was buying + VAT; it is now buying + VAT + delivery fees.
--   1. the "never pay over what we owe" check follows the new sum;
--   2. an order marked paid whose delivery was never paid goes back to credit;
--   3. a live "on credit" row still equal to the old sum gets the delivery.
--
-- Run it BEFORE the new backend starts: the old check refuses a payment that
-- covers the delivery. Purchase tables only.
-- Rollback: put the check back without `delivery_fees` (only possible while no
-- order has its delivery paid).
--
-- Re-runnable.

ALTER TABLE `purchase_orders`
  DROP CONSTRAINT `ck_po_paid`,
  ADD CONSTRAINT `ck_po_paid` CHECK (
    `paid_total` >= 0 AND `paid_total` <= `buying_total` + `tax_total` + `delivery_fees`
  );

UPDATE `purchase_orders`
   SET `payment_state` = 'credit', `updated_at` = `updated_at`
 WHERE `payment_state` = 'paid'
   AND `paid_total` < `buying_total` + `tax_total` + `delivery_fees`;

UPDATE `purchase_payments` p
  JOIN `purchase_orders` o ON o.`id` = p.`order_id`
   SET p.`amount` = o.`buying_total` + o.`tax_total` + o.`delivery_fees`
 WHERE p.`kind` = 'credit' AND p.`voided_at` IS NULL
   AND p.`currency_code` = o.`currency_code`
   AND o.`delivery_fees` > 0
   AND p.`amount` = o.`buying_total` + o.`tax_total`;
