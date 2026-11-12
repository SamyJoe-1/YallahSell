-- 118_api_key_bulk_orders.sql — API Access: opt-in toggle for the bulk order endpoints.
--
-- WHAT
--   POST /v1/orders/bulk/import and POST /v1/orders/bulk/find are available only
--   to keys staff have switched on, exactly like `can_marketplace` gates the
--   catalogue. Default OFF: every existing key keeps today's read-only behaviour.
--
-- SAFE
--   One additive NOT NULL column with a constant default — no data rewrite
--   worth the name on a table of one-row-per-merchant, no new index (the key is
--   found by `key_hash`, never filtered by this flag).

ALTER TABLE `api_access_keys`
  ADD COLUMN `can_bulk_orders` TINYINT(1) NOT NULL DEFAULT 0 AFTER `can_marketplace`;
