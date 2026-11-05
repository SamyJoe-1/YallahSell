-- 106_custom_platform_merchant.sql — Custom Platform: a platform BELONGS to a merchant.
--
-- The store (platform) is linked to its merchant when it is created, instead of
-- being picked later inside the webhook settings. The order-status webhook now
-- sends a fixed payload (reference, ext_reference, status_from, status_to) for
-- EVERY status change, so it needs no mapping; it is test-gated like the
-- products feed (tested_hash must equal the current config hash to enable).

ALTER TABLE `custom_platforms`
  ADD COLUMN `marketer_id` BIGINT UNSIGNED NULL AFTER `locale`,
  ADD KEY `idx_cp_marketer` (`marketer_id`);

-- Existing platforms: take the merchant already chosen in their webhook settings.
UPDATE `custom_platforms` p
  JOIN `custom_platform_webhooks` w ON w.platform_id = p.id
   SET p.marketer_id = w.marketer_id
 WHERE p.marketer_id IS NULL;

ALTER TABLE `custom_platform_webhooks`
  ADD COLUMN `tested_hash` CHAR(64)  NULL AFTER `enabled`,
  ADD COLUMN `tested_at`   TIMESTAMP NULL AFTER `tested_hash`;

-- The old mapping/status-map config is gone: fixed payload, every status.
UPDATE `custom_platform_webhooks` SET `config_json` = JSON_OBJECT(), `enabled` = 0;
