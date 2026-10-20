-- 081_ledger_fees_index.sql — covering index for the wallet's "Total Fees" card.
--
-- WHY
--   The wallet page's Total Fees card is Σ order_ledger.base_amount over ONE
--   owner's `account = 'fees'` rows. The only owner index (idx_ledger_user =
--   user_id, created_at) would scan every ledger row of the merchant (3-4 per
--   order). (user_id, account, base_amount) makes the SUM an index-only range
--   scan over just the fee rows.
--
-- ONLINE: ALGORITHM=INPLACE LOCK=NONE — the ledger keeps taking writes while
-- it builds. Cost is one extra 3-column index on an insert-mostly table, paid
-- once per ledger row; the read it serves is on the wallet page every merchant
-- opens (inserts < selects, per the indexing rule).
--
-- NOT re-runnable (plain CREATE INDEX) — the runner applies it once.

CREATE INDEX `idx_ledger_user_account` ON `order_ledger` (`user_id`, `account`, `base_amount`)
  ALGORITHM = INPLACE LOCK = NONE;
