-- 045_order_callcenter_fee.sql — the call-center leg of a DELIVERED
-- drop-shipping order, beside the delivery fee.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHY
-- ═════════════════════════════════════════════════════════════════════════════
-- A drop-shipping order costs us TWO operations when it lands on the customer's
-- door: the shipment (already priced — `orders.delivery_fee`, resolved from
-- `country_fees.delivery_fee` at settlement) and the call centre that confirmed
-- it. Until now only the shipment leg was charged; the call-center leg for
-- drop-shipping had no home, because drop-shipping carries no fee profile
-- (we ARE the operation) and the only shipment column on the order was
-- `delivery_fee`.
--
-- The price for the call-center leg ALREADY EXISTS: `country_fees.callcenter_fee`,
-- edited on the same Shipping Lanes form as `delivery_fee` / `rto_fee`, and
-- already carried in `country_fee_history`. This migration adds nothing to
-- those tables — it only gives `orders` a snapshot column so the resolved rate
-- is frozen onto the order at the billing point, exactly the way
-- `delivery_fee` and `rto_fee` are.
--
--   orders.callcenter_fee — snapshot of `country_fees.callcenter_fee`, written
--                           once at settlement when a drop-shipping order is
--                           DELIVERED. 0.00 on a returned drop-shipping order
--                           (RTO is the return leg and prices its own way), and
--                           0.00 on every non-drop order (those itemise profile
--                           fees in `order_fees` instead).
--
-- There is deliberately NO `product_country_offers.callcenter_fee_override`:
-- the shipment legs are negotiated per product, the call-center rate is not —
-- it always rides the country rate. Mirroring `delivery_fee_override` here
-- would add a column nothing writes.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- orders.callcenter_fee
-- ═════════════════════════════════════════════════════════════════════════════
-- Guarded through information_schema + PREPARE so the file is safe to re-run in
-- any state (MySQL 8 rejects `ADD COLUMN IF NOT EXISTS`). `ADD COLUMN` with a
-- literal default is instant in MySQL 8 — no table rebuild.
SET @c := (SELECT COUNT(*) FROM information_schema.columns
            WHERE table_schema = DATABASE() AND table_name = 'orders'
              AND column_name = 'callcenter_fee');
SET @ddl := IF(@c = 0,
  'ALTER TABLE `orders` ADD COLUMN `callcenter_fee` DECIMAL(12,2) NOT NULL DEFAULT 0.00 AFTER `rto_fee`',
  'DO 0');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
