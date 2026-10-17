-- 077_invoice_payment_balance_snapshot.sql — remember the balance around a payment.
--
-- WHY
--   A merchant's Withdrawn Balance cannot be rebuilt afterwards from the wallet
--   rows (it is a projection of the order ledger, not a sum of wallet_txn), so
--   "what was my balance before this withdrawal?" has to be RECORDED at the
--   moment the money moves. `commitApproved` already reads the balance under
--   `SELECT … FOR UPDATE`; it now stamps it here, in the same transaction.
--
-- Both are USD (the unit the rollup holds), signed: negative = he owed us.
-- Nullable: every payment approved BEFORE this migration has no snapshot, and
-- showing "unknown" is the only honest value for them — nothing is guessed.
--
-- NOT re-runnable (plain ADD COLUMN; production is MySQL) — the runner applies it once.

ALTER TABLE `wallet_invoice_payment`
  ADD COLUMN `balance_before_base` DECIMAL(14,2) NULL AFTER `blended_rate`,
  ADD COLUMN `balance_after_base`  DECIMAL(14,2) NULL AFTER `balance_before_base`;
