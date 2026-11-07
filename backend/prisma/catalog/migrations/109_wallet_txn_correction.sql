-- 109_wallet_txn_correction.sql — admin "Edit transaction" (wallet-only correction).
--
-- A correction REJECTS the wrong wallet_txn row (with a mandatory note) and
-- writes a replacement row carrying the corrected numbers. Nothing on the
-- order side moves: orders, order_items, order_fees and order_ledger are not
-- read or written by a correction.
--
--   revision         0 for every original row; a replacement is predecessor+1.
--                    Joins uq_wtxn_event so the replacement may share the
--                    (user, kind, order, epoch) coordinates of the row it
--                    replaces.
--   replaces_txn_id  The row this one replaced. UNIQUE: a row can be corrected
--                    once — the database, not a SELECT, decides a double-click
--                    or two admins racing (NULLs stay distinct, so the common
--                    case is unaffected).
--   correction       The admin's edited breakdown (fee rows, cost lines, the
--                    settle math) — what the details pop-up and the print page
--                    render for a corrected row instead of re-deriving it from
--                    the order. NULL on every non-corrected row.
--
-- Hot-path cost: none. No new index is read by the grid; `uq_wtxn_replaces`
-- is write-only in practice. Online ALTER on a ~30-day-window table.

ALTER TABLE `wallet_txn`
  ADD COLUMN `revision`        SMALLINT UNSIGNED NOT NULL DEFAULT 0 AFTER `epoch`,
  ADD COLUMN `replaces_txn_id` BIGINT UNSIGNED NULL AFTER `revision`,
  ADD COLUMN `correction`      JSON NULL AFTER `note`,
  DROP INDEX `uq_wtxn_event`,
  ADD UNIQUE KEY `uq_wtxn_event` (`user_id`, `kind`, `order_id`, `epoch`, `revision`),
  ADD UNIQUE KEY `uq_wtxn_replaces` (`replaces_txn_id`);
