-- 134_integration_verify_pending.sql — live check before a new Shopify connection exists.
--
--   `verify_pending` = 1 marks a draft: hidden from lists, creates no orders, cleared only
--   when a signed test notification passes. Existing rows stay 0 (unchanged behaviour).
--   Not indexed: always filtered together with an already-indexed owner or id.
--   Run BEFORE deploying the backend that selects the column.

ALTER TABLE `integrations`
  ADD COLUMN `verify_pending` TINYINT(1) NOT NULL DEFAULT 0 AFTER `verified_at`;
