-- 150: Order Purchases, the owner's rules of 2026-12-29. Purchase tables only.
-- Safe to run twice. Goes before the backend.

-- 1. A deleted order may stay counted in the wallets ("Delete, keep the money").
SET @s = IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'purchase_orders' AND COLUMN_NAME = 'finance_kept') = 0,
  'ALTER TABLE `purchase_orders` ADD COLUMN `finance_kept` TINYINT(1) NOT NULL DEFAULT 0 AFTER `deleted_at`',
  'DO 0');
PREPARE q FROM @s; EXECUTE q; DEALLOCATE PREPARE q;

-- 2. Prices start at 0.01.
ALTER TABLE `purchase_prices`
  DROP CONSTRAINT `ck_pprice_range`,
  ADD CONSTRAINT `ck_pprice_range` CHECK (
    (`buying` IS NULL OR `buying` BETWEEN 0.01 AND 999999.99)
    AND (`selling` IS NULL OR `selling` BETWEEN 0.01 AND 999999.99)
  );
ALTER TABLE `purchase_offers`
  DROP CONSTRAINT `ck_poffer_price`,
  ADD CONSTRAINT `ck_poffer_price` CHECK (`selling` BETWEEN 0.01 AND 999999.99);

-- 3. Units can go back out in parts (a corrected quantity, or fewer than were
-- added because some were sold), so a take-back no longer mirrors one add.
-- `purchase_order_items.added_qty` says what is still in stock from a line.
ALTER TABLE `purchase_stock_moves`
  DROP CONSTRAINT `ck_psm_shape`,
  ADD CONSTRAINT `ck_psm_shape` CHECK (
    (`kind` = 'add' AND `qty` > 0 AND `reverses_id` IS NULL)
    OR (`kind` = 'take_back' AND `qty` < 0)
  );

-- 4. A credit row says what is really left to pay.
UPDATE `purchase_payments` p
  JOIN `purchase_orders` o ON o.`id` = p.`order_id`
   SET p.`amount` = o.`buying_total` + o.`tax_total` + o.`delivery_fees` - o.`paid_total`,
       p.`currency_code` = o.`currency_code`
 WHERE p.`kind` = 'credit' AND p.`voided_at` IS NULL
   AND o.`payment_state` = 'credit'
   AND o.`buying_total` + o.`tax_total` + o.`delivery_fees` - o.`paid_total` > 0;

INSERT INTO `purchase_payments` (`order_id`, `kind`, `amount`, `currency_code`, `paid_at`, `created_by`)
SELECT o.`id`, 'credit', o.`buying_total` + o.`tax_total` + o.`delivery_fees` - o.`paid_total`,
       o.`currency_code`, o.`status_at`, o.`status_by`
  FROM `purchase_orders` o
 WHERE o.`payment_state` = 'credit'
   AND o.`buying_total` + o.`tax_total` + o.`delivery_fees` - o.`paid_total` > 0
   AND NOT EXISTS (SELECT 1 FROM (SELECT `order_id` FROM `purchase_payments`
                                   WHERE `kind` = 'credit' AND `voided_at` IS NULL) c
                    WHERE c.`order_id` = o.`id`);

-- 5. A cancelled order has no payment decision left.
UPDATE `purchase_payments` p
  JOIN `purchase_orders` o ON o.`id` = p.`order_id`
   SET p.`voided_at` = CURRENT_TIMESTAMP, p.`void_reason` = 'Cancelled'
 WHERE o.`status` = 'cancelled' AND p.`kind` = 'credit' AND p.`voided_at` IS NULL;
UPDATE `purchase_orders` SET `payment_state` = 'unset', `updated_at` = `updated_at`
 WHERE `status` = 'cancelled' AND `payment_state` = 'credit' AND `paid_total` = 0;
