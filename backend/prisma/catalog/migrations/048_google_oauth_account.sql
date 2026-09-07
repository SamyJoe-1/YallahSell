-- 048_google_oauth_account.sql — a reusable Google authorization, per user.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHY A SEPARATE TABLE INSTEAD OF THE TOKEN COLUMNS ON integration_google_sheet
-- ═════════════════════════════════════════════════════════════════════════════
-- The owner's requirement: after connecting a Google account once, the next
-- sheet integration should let him PICK that account from a list instead of
-- running the consent screen again. That means the credential belongs to the
-- USER, not to one sheet connection — so it lives here, and a sheet connection
-- points at it.
--
--   google_oauth_account   one row per (user, Google account). Holds the
--                          offline refresh token, sealed by SecretBox. Re-
--                          consenting the same account UPDATES the row.
--
--   integration_google_sheet.oauth_account_id   which stored account this sheet
--                          connection reads through. NULL = not linked yet
--                          (the connection exists but cannot poll). ON DELETE
--                          SET NULL — disconnecting an account must not delete
--                          the sheet connections built on it, only stop them.
--
-- The pre-existing token columns on integration_google_sheet
-- (access_token_enc, refresh_token_enc, google_account_email, token_expires_at)
-- are left in place but unused by the new poller — a later migration can drop
-- them once nothing reads them.

CREATE TABLE `google_oauth_account` (
  `id`                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  -- Soft reference to users(id): the auth tables share this database but this
  -- schema does not model them, exactly like `integrations.user_id`.
  `user_id`           BIGINT UNSIGNED NOT NULL,
  `email`             VARCHAR(255)    NOT NULL,
  -- Offline refresh token, AES-256-GCM sealed before it reaches the driver.
  -- The access token is short-lived and derived on demand — never stored.
  `refresh_token_enc` VARBINARY(2048) NOT NULL,
  -- Space-delimited granted scopes, so a later scope addition can detect that
  -- an old grant needs re-consent rather than failing mid-poll.
  `scopes`            VARCHAR(512)    NOT NULL DEFAULT '',
  `last_used_at`      TIMESTAMP       NULL,
  `created_at`        TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`        TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_goauth_user_email` (`user_id`, `email`),
  KEY `idx_goauth_user` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE `integration_google_sheet`
  ADD COLUMN `oauth_account_id` BIGINT UNSIGNED NULL AFTER `user_id`,
  ADD KEY `idx_gsheet_oauth` (`oauth_account_id`),
  ADD CONSTRAINT `fk_gsheet_oauth` FOREIGN KEY (`oauth_account_id`)
    REFERENCES `google_oauth_account` (`id`) ON DELETE SET NULL ON UPDATE RESTRICT;
