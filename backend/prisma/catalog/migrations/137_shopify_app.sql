-- 137_shopify_app.sql — the OFFICIAL Shopify app (OAuth install) next to the legacy
-- "merchant pastes his own app secret" method.
--
-- An app-installed store is still one `integrations` row of type 'shopify' pointing at one
-- `integration_shopify` row, so the whole intake pipeline (webhook → HMAC → queue → adapter) is
-- unchanged. These columns only record HOW the store was connected and keep its token pair:
--
--   app_managed         1 = installed through our app; webhooks are signed with OUR client secret
--                       (env), so `api_secret_enc` stays NULL for these rows.
--   admin_token_enc     (existing column) = the 1-hour expiring offline access token, sealed.
--   refresh_token_enc   the 90-day rotating refresh token, sealed.
--   token_expires_at / refresh_expires_at   when each stops working (UTC).
--   scopes              what the merchant actually granted.
--
-- Guarded so a half-applied file re-runs clean (the 064 idiom). Existing rows get app_managed = 0.

SET @has_col := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'integration_shopify' AND COLUMN_NAME = 'app_managed');
SET @sql := IF(@has_col = 0,
  'ALTER TABLE `integration_shopify`
     ADD COLUMN `app_managed`        tinyint(1)     NOT NULL DEFAULT 0 AFTER `api_secret_enc`,
     ADD COLUMN `refresh_token_enc`  varbinary(1024) DEFAULT NULL       AFTER `app_managed`,
     ADD COLUMN `token_expires_at`   timestamp      NULL DEFAULT NULL   AFTER `refresh_token_enc`,
     ADD COLUMN `refresh_expires_at` timestamp      NULL DEFAULT NULL   AFTER `token_expires_at`,
     ADD COLUMN `scopes`             varchar(512)   DEFAULT NULL        AFTER `refresh_expires_at`',
  'DO 0');
PREPARE stmt FROM @sql; EXECUTE stmt; DEALLOCATE PREPARE stmt;
