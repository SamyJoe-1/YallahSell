-- ═════════════════════════════════════════════════════════════════════════════
-- `users.account_manager_id` — who manages this account
-- ═════════════════════════════════════════════════════════════════════════════
--
-- Mirrors `orders.agent_id`: a plain BIGINT pointer, NOT a self-referential FK.
-- A FK here would make `users` reference itself and feed the same cycle the
-- `deleted_by` column is a bare scalar to avoid. A dangling id (the manager was
-- later archived) simply renders as `#<id>` until the user is reassigned.
--
-- Written only by the Users list's bulk "Assign / Unassign account manager"
-- action (`adminAssignAccountManager`). NULL = nobody assigned.
--
-- NOT INDEXED (doctrine §5): displayed as a column, never filtered / sorted /
-- joined on. Writes happen on a rare bulk action; an index would be pure write
-- tax for zero read benefit.
--
-- No backfill — every existing row is correctly NULL.

ALTER TABLE `users`
  ADD COLUMN `account_manager_id` BIGINT NULL DEFAULT NULL AFTER `phone`;
