-- 079_wallet_journal_local_balance.sql — the running balance in the merchant's
-- OWN currency, beside the USD one, so a single-currency merchant's statement
-- can be printed in his currency (owner's decision) and still add up exactly.
--
-- WHY A STORED CHAIN, NOT A CONVERSION
--   Every order settles at its own frozen exchange rate, so "USD balance × one
--   rate" would not equal the sum of the local lines — the SAR column of a
--   statement would not add up. Instead each row carries
--     balance_after_src = previous row's balance_after_src + this row's delta_src
--   written by the same locked transaction as the USD figure (wallet-journal.ts).
--   A wallet that mixes currencies gets NULL from the first mismatch (its
--   statement falls back to USD); the chain restarts at 0 whenever the balance
--   is exactly zero again (a reset, a full withdrawal).
--
-- EXISTING ROWS
--   1. The 078 "brought forward" row of a wallet whose transactions are all in
--      ONE non-USD currency is restated in that currency at TODAY's rate
--      (countries.exchange_rate) — the only rate that exists for a balance with
--      no history. It is labelled so on the statement. A USD (or empty) wallet's
--      row simply carries its USD figure as its own local figure.
--   2. Then every wallet whose rows are all one currency with a local amount gets
--      its chain filled as a running SUM in (created_at, id) order. Others stay
--      NULL (USD-only statements), exactly as the live writer would leave them.
--
-- NOT re-runnable (plain ADD COLUMN; production is MySQL) — the runner applies it once.

ALTER TABLE `wallet_journal`
  ADD COLUMN `balance_after_src` DECIMAL(14,2) DEFAULT NULL AFTER `delta_src`;

-- 1a. Brought-forward rows of single-currency (non-USD) wallets → that currency.
UPDATE `wallet_journal` j
  JOIN (
    SELECT t.`user_id`, MIN(t.`currency_code`) AS cur
      FROM `wallet_txn` t
     WHERE t.`currency_code` IS NOT NULL
     GROUP BY t.`user_id`
    HAVING COUNT(DISTINCT t.`currency_code`) = 1 AND MIN(t.`currency_code`) <> 'USD'
  ) w ON w.`user_id` = j.`user_id`
  JOIN (
    SELECT `currency_code`, MAX(`exchange_rate`) AS rate
      FROM `countries` GROUP BY `currency_code`
  ) r ON r.`currency_code` = w.`cur`
   SET j.`currency_code` = w.`cur`,
       j.`delta_src`     = ROUND(j.`delta_base` * r.`rate`, 2),
       j.`note`          = CONCAT('Balance brought forward (converted at ', r.`rate`, ' ', w.`cur`, ' per USD on ', DATE(NOW()), ')')
 WHERE j.`event` = 'opening' AND j.`delta_src` IS NULL;

-- 1b. Every other brought-forward row: USD is its own local figure.
UPDATE `wallet_journal`
   SET `delta_src` = `delta_base`, `currency_code` = 'USD'
 WHERE `event` = 'opening' AND `delta_src` IS NULL;

-- 2. Fill the chain for wallets whose rows are ALL one currency with a local amount.
UPDATE `wallet_journal` j
  JOIN (
    SELECT x.`id`,
           SUM(x.`delta_src`) OVER (PARTITION BY x.`user_id` ORDER BY x.`created_at`, x.`id`) AS run
      FROM `wallet_journal` x
      JOIN (
        SELECT `user_id`
          FROM `wallet_journal`
         GROUP BY `user_id`
        HAVING COUNT(DISTINCT `currency_code`) = 1
           AND SUM(`delta_src` IS NULL) = 0
           AND SUM(`currency_code` IS NULL) = 0
      ) ok ON ok.`user_id` = x.`user_id`
  ) c ON c.`id` = j.`id`
   SET j.`balance_after_src` = c.`run`;
