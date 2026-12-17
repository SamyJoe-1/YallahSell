-- 142_trader_due_trader.sql — the trader a due amount is paid to.
--
-- 140 stored only the amount and worked the trader out again at every payment, so
-- linking a second trader to the product silently stopped paying the first one.
--
-- Existing amounts get the product's only live trader. A product that has several by
-- now gets the one its earlier orders were really paid to, when there is exactly one.
-- Anything else stays NULL and the Due Trader dialog asks for it.
--
-- Additive, re-runnable. Moves no money.
-- Rollback: ALTER TABLE trader_due DROP FOREIGN KEY fk_td_trader, DROP COLUMN trader_id;

SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'trader_due' AND COLUMN_NAME = 'trader_id');
SET @s := IF(@c = 0,
  'ALTER TABLE `trader_due` ADD COLUMN `trader_id` int unsigned DEFAULT NULL AFTER `country_id`, ADD KEY `idx_td_trader` (`trader_id`), ADD CONSTRAINT `fk_td_trader` FOREIGN KEY (`trader_id`) REFERENCES `traders` (`id`) ON DELETE SET NULL',
  'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

UPDATE `trader_due` d
  JOIN (SELECT pt.product_id, MIN(pt.trader_id) AS trader_id
          FROM `product_traders` pt
          JOIN `traders` t ON t.id = pt.trader_id AND t.deleted_at IS NULL
         GROUP BY pt.product_id
        HAVING COUNT(*) = 1) one ON one.product_id = d.product_id
   SET d.trader_id = one.trader_id
 WHERE d.trader_id IS NULL;

UPDATE `trader_due` d
  JOIN (SELECT pt.product_id, MIN(pt.trader_id) AS trader_id
          FROM `product_traders` pt
          JOIN `traders` t ON t.id = pt.trader_id AND t.deleted_at IS NULL
         WHERE EXISTS (SELECT 1 FROM `trader_wallet_txn` w
                        WHERE w.trader_id = pt.trader_id AND w.kind = 'order'
                          AND JSON_CONTAINS(w.`lines`, JSON_OBJECT('productId', pt.product_id)))
         GROUP BY pt.product_id
        HAVING COUNT(*) = 1) paid ON paid.product_id = d.product_id
   SET d.trader_id = paid.trader_id
 WHERE d.trader_id IS NULL;
