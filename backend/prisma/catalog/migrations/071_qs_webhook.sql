-- 071_qs_webhook.sql — QS Integration: inbound status webhook.
--
-- QS calls  POST {PUBLIC_API_URL}/webhook/qs?t=<token>  when a parcel's status
-- changes. Only the SHA-256 of the token is stored (like integrations'
-- `secret_hash`): a database read leaks no usable URL, and the token is shown
-- once, when it is generated from the QS Integration page.
--
-- NOT re-runnable (plain ADD COLUMN; production is MySQL) — the runner applies it once.

ALTER TABLE `qs_settings`
  ADD COLUMN `webhook_token_hash` CHAR(64) NULL;
