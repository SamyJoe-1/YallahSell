-- 052_wallet_withdrawals.sql — the Invoices section becomes "Wallets": one
-- screen for every merchant balance, in either direction.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHAT CHANGES
-- ═════════════════════════════════════════════════════════════════════════════
-- 046 built a one-directional flow: a services-only merchant runs a NEGATIVE
-- `wallet_rollup.withdrawn_base` (money he owes us) and pays it down through
-- `wallet_invoice_payment`. A "normal" drop-shipping merchant runs a POSITIVE
-- balance (money we owe him) and, until now, had no way to draw it.
--
-- This migration adds the mirror. `wallet_invoice_payment` stays the single
-- request/decision table for BOTH sides; one new column says which:
--
--   direction = 'invoice'     he owes us. He pays; on approval a POSITIVE
--                             `wallet_txn (kind='payout')` is written and
--                             `withdrawn_base` moves toward zero. (046, unchanged.)
--
--   direction = 'withdrawal'  we owe him. He requests a cash-out; on approval a
--                             NEGATIVE `wallet_txn (kind='payout')` is written
--                             and `withdrawn_base` moves toward zero from the
--                             other side. Money still never touches
--                             `order_ledger` — a withdrawal is a cash movement
--                             not tied to an order, the exact case 031 carved
--                             `kind='payout'` out for.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHAT DOES NOT CHANGE
-- ═════════════════════════════════════════════════════════════════════════════
--   • No new table, no new index. Withdrawal reads ride the SAME predicates the
--     046 indexes already serve: the admin "requests awaiting review" queue is
--     `WHERE status='pending'` (`idx_invpay_status`), a merchant's own history
--     is `WHERE user_id=?` (`idx_invpay_user`).
--   • `wallet_rollup` is still the O(1) source of the now-balance — never a SUM
--     over history. A withdrawal folds one signed delta into it under the row
--     lock, exactly like every other settled-money event (031).
--   • `uq_invpay_open` — one OPEN request per merchant — still holds across both
--     directions, which is correct: a merchant's balance has one sign at a time.
--   • `ck_invpay_amount` (`amount_src > 0 AND amount_base > 0`) still holds. The
--     amount is always a positive magnitude; `direction` carries the meaning.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- BACKFILL
-- ═════════════════════════════════════════════════════════════════════════════
-- Every existing row is an invoice payment (that is all 046 could create), so
-- the column lands `NOT NULL DEFAULT 'invoice'` and every historical row is
-- already correct. `ADD COLUMN` with a literal default is instant in MySQL 8 —
-- no rebuild.
--
-- Guarded through information_schema + PREPARE so the file is safe to re-run in
-- any state (MySQL 8 rejects `ADD COLUMN IF NOT EXISTS`). prod is MySQL, not
-- MariaDB — see 044's note.

SET @c := (SELECT COUNT(*) FROM information_schema.columns
            WHERE table_schema = DATABASE() AND table_name = 'wallet_invoice_payment'
              AND column_name = 'direction');
SET @ddl := IF(@c = 0,
  'ALTER TABLE `wallet_invoice_payment` ADD COLUMN `direction` ENUM(''invoice'',''withdrawal'') NOT NULL DEFAULT ''invoice'' AFTER `user_id`',
  'DO 0');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
