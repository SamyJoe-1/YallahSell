-- 107_integration_signing_secret.sql — request signing for Custom Platform webhooks.
--
-- Until now a Custom webhook was authenticated by the URL token alone, and a
-- URL ends up in proxy/CDN access logs. A signing secret lets the sender prove
-- it holds a key that never travels on the wire:
--   X-Timestamp: <unix seconds>
--   X-Signature: hex HMAC-SHA256(secret, "<timestamp>." + rawBody)
-- Requests older/newer than 5 minutes are rejected (replay window).
--
-- NULL = not enabled (legacy URL-token-only mode, kept so existing integrations
-- do not break). Once set, signing is MANDATORY for that integration. The value
-- is SEALED (secret-box), not hashed: the server must recompute the HMAC.

ALTER TABLE `integrations`
  ADD COLUMN `signing_secret_enc` VARBINARY(1024) NULL AFTER `secret_rotated_at`;
