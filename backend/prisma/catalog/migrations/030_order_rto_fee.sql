-- 030_order_rto_fee.sql — the return-to-origin fee, beside the delivery fee.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHY
-- ═════════════════════════════════════════════════════════════════════════════
-- A drop-shipping order that comes back (`status = returned`) still costs us a
-- shipment — the leg from the customer's door back to the warehouse. Until now
-- that cost had no home: drop-shipping carries no fee profile (we ARE the
-- operation), the only money column on the order was `delivery_fee`, and
-- `is_billing_point('drop_shipping','returned')` was false, so a returned
-- drop-shipping order settled nothing at all.
--
-- This adds `rto_fee` everywhere `delivery_fee` already lives, so it is priced
-- per country, overridable per product, and snapshotted onto the order at the
-- billing point exactly the way `delivery_fee` is. The two are mutually
-- exclusive on any one order: `delivery_fee` is charged when it is DELIVERED,
-- `rto_fee` when it is RETURNED — opposite outcomes of the same journey.
--
--   country_fees.rto_fee                  — the price, keyed on destination.
--   country_fee_history.rto_fee           — audit column (NOT NULL, like its
--                                           siblings) so a fee edit's history
--                                           row is always complete.
--   product_country_offers.rto_fee_override — NULL = inherit CountryFee.
--                                           Populated only on a negotiated
--                                           rate, mirroring
--                                           delivery_fee_override.
--   orders.rto_fee                        — snapshot of the resolved rate,
--                                           written once at settlement when a
--                                           drop-shipping order is returned.
--                                           0.00 on every other order.

ALTER TABLE `country_fees`
  ADD COLUMN `rto_fee` DECIMAL(12,2) NOT NULL DEFAULT 0.00 AFTER `delivery_fee`;

ALTER TABLE `country_fee_history`
  ADD COLUMN `rto_fee` DECIMAL(12,2) NOT NULL DEFAULT 0.00 AFTER `delivery_fee`;

ALTER TABLE `product_country_offers`
  ADD COLUMN `rto_fee_override` DECIMAL(12,2) NULL DEFAULT NULL
  AFTER `delivery_fee_override`;

ALTER TABLE `orders`
  ADD COLUMN `rto_fee` DECIMAL(12,2) NOT NULL DEFAULT 0.00 AFTER `delivery_fee`;
