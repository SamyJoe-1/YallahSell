-- 117_deduct_product_cost.sql — a fee profile may stop deducting product cost from the COD.
--
-- WHY
--   Payment ON means we collect the COD and pay the merchant the profit:
--       COD − fees − product cost.
--   Some contracts price only the WORK: the merchant's goods cost him nothing
--   we should net against his cash, so the profit is  COD − fees.
--
-- SHAPE
--   profile_fees.deduct_cost — the contract switch (default 1). Only meaningful
--     when `payment` = 1; the app stores 1 whenever payment is off.
--   orders.deduct_cost       — the FROZEN copy taken at creation, exactly like
--     `finance_managed`. Settlement, the wallet, the view page and the pop-up
--     read the ORDER's value, so editing a profile later never changes the
--     profit of an order that already exists.
--
-- HOW IT WORKS
--   orders.primary_cost_total / lift_cost_total / free_gift_cost are the only
--   cost figures anything downstream reads (wallet, reports, rollups). When
--   `deduct_cost` = 0 they are STORED AS 0 (rollUp(.., deductCost=false)), so
--   no SQL had to learn a new rule. The real per-unit cost stays on
--   order_items.unit_cost.
--
-- BACKFILL: DEFAULT 1 — every existing profile and order keeps today's
-- behaviour and nothing already settled is touched.
--
-- ▲ RE-RUNNABLE (guarded on information_schema). Apply with
--   `npm run catalog:migrate` — NEVER with --baseline.

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'profile_fees'
             AND COLUMN_NAME = 'deduct_cost');
SET @s := IF(@c = 0,
  'ALTER TABLE `profile_fees` ADD COLUMN `deduct_cost` tinyint(1) NOT NULL DEFAULT 1',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders'
             AND COLUMN_NAME = 'deduct_cost');
SET @s := IF(@c = 0,
  'ALTER TABLE `orders` ADD COLUMN `deduct_cost` tinyint(1) NOT NULL DEFAULT 1',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;
