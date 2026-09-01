-- 034_drop_order_external_ref.sql — remove `orders.external_ref` entirely.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHY
-- ═════════════════════════════════════════════════════════════════════════════
-- An order carries ONE identifier we own — `orders.id` — and, when a marketer
-- supplied one, `orders.reference`. `external_ref` was a third string holding a
-- source store's own number (Shopify's #1042); the product decision is that we
-- no longer keep it. Nothing FK-references the column and it holds no unique
-- constraint, so the drop is mechanical. The paired lookup index it fed
-- (`idx_orders_external` on (integration_id, external_ref)) is dropped with it —
-- "every order from this store" is already served by `idx_orders_integration`
-- on (integration_id) alone (migration 016), so no replacement index is needed.
--
-- DATA LOSS: every stored store reference on existing orders is discarded. This
-- is intended and is not reversible from application state.
-- ═════════════════════════════════════════════════════════════════════════════

ALTER TABLE `orders`
  DROP INDEX `idx_orders_external`,
  DROP COLUMN `external_ref`;
