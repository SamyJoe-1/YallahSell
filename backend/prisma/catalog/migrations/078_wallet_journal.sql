-- 078_wallet_journal.sql — a permanent, line-by-line history of every wallet's
-- available (Withdrawn) balance, so a statement can answer "what was the balance
-- on <any day, years ago>?" exactly.
--
-- WHY
--   `wallet_rollup` holds only TODAY's balance (one row per merchant) and
--   `wallet_txn` is a rolling window (order rows are purged after 30 days). A
--   past balance was therefore unknowable. The order ledger is not enough either:
--   it does not record approve / hold / reject decisions, withdrawals, invoice
--   payments or resets.
--
-- THE MODEL
--   One row per change to `wallet_rollup.withdrawn_base`, written by the SAME
--   transaction that changes it (WalletWriteService.applyRollupDelta and the
--   wallet reset), AFTER the rollup row is updated — the row is X-locked by then,
--   so `balance_after_base` is exact and changes for one merchant are strictly
--   ordered. Append-only: never updated, never deleted, never purged.
--
--     opening balance on day D = balance_after_base of the last row before D
--     closing balance on day D = balance_after_base of the last row on/before D
--   Each is ONE descending seek on `idx_wj_user_time`, whatever the row count.
--   And for any window: opening + SUM(delta_base) = closing (the statement
--   prints that check).
--
--   Pending-only moves (the on-hold card) are NOT journaled — the statement
--   tracks the available balance only (owner's decision).
--
--   No foreign keys on purpose: `wallet_txn` rows are purged and the journal
--   must outlive them; ids are kept as plain references.
--
-- HISTORY BEFORE THIS MIGRATION
--   Cannot be rebuilt exactly (see above). Every existing wallet gets ONE
--   'opening' row = its true balance right now ("Balance brought forward"),
--   which is also where its records begin. Owner's decision.
--
-- NOT re-runnable as a whole (the INSERT would duplicate openings) — the runner
-- applies it once. The CREATE is guarded.

CREATE TABLE IF NOT EXISTS `wallet_journal` (
  `id`                  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id`             BIGINT          NOT NULL,
  -- opening | order_settled | order_reversed | status_change | withdrawal |
  -- invoice_payment | reset | adjustment
  `event`               VARCHAR(24)     NOT NULL,
  -- Signed USD change to the available balance, and the balance after it.
  `delta_base`          DECIMAL(14,2)   NOT NULL,
  `balance_after_base`  DECIMAL(14,2)   NOT NULL,
  -- The same change in the row's own currency — display only.
  `delta_src`           DECIMAL(14,2)   DEFAULT NULL,
  `currency_code`       CHAR(3)         DEFAULT NULL,
  `wallet_txn_id`       BIGINT UNSIGNED DEFAULT NULL,
  `order_id`            BIGINT UNSIGNED DEFAULT NULL,
  `epoch`               INT UNSIGNED    DEFAULT NULL,
  `note`                VARCHAR(255)    DEFAULT NULL,
  `actor_id`            BIGINT          DEFAULT NULL,
  `created_at`          TIMESTAMP(3)    NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  PRIMARY KEY (`id`),
  -- Statements: a merchant's rows in time order, and the "last row before D"
  -- seek for an opening / closing balance.
  KEY `idx_wj_user_time` (`user_id`, `created_at`, `id`),
  -- One transaction's history (the details pop-up).
  KEY `idx_wj_txn` (`wallet_txn_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `wallet_journal`
  (`user_id`, `event`, `delta_base`, `balance_after_base`, `currency_code`, `note`)
SELECT `user_id`, 'opening', `withdrawn_base`, `withdrawn_base`, 'USD',
       'Balance brought forward'
  FROM `wallet_rollup`;
