-- 112_integration_disabled.sql — Integrations: a hard "disabled" (blocked) state.
--
-- Disabled is NOT paused. Paused = the merchant switched it off (the server still reads the request
-- and answers "ignored"). Disabled = the webhook token is DEAD at the door: WebhookShield drops the
-- request before any body read or database query, no log line. It is set by an operator, or
-- automatically (15+ failed intakes in 48h, or a sustained request flood). Enabling returns the
-- integration to unverified (pending): it must prove itself again with a fresh request.

ALTER TABLE `integrations`
  ADD COLUMN `blocked_at`     TIMESTAMP       NULL AFTER `verified_at`,
  ADD COLUMN `blocked_reason` VARCHAR(20)     NULL AFTER `blocked_at`,
  ADD COLUMN `blocked_by`     BIGINT UNSIGNED NULL AFTER `blocked_reason`,
  ADD KEY `idx_int_blocked` (`blocked_at`);

-- A blocked integration can never be live (same spirit as ck_int_verified).
ALTER TABLE `integrations`
  ADD CONSTRAINT `ck_int_blocked` CHECK (`blocked_at` IS NULL OR `status` = 0);
