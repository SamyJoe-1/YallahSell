-- 049_integration_label_optional.sql — the "Note" on an integration is now
-- optional, and the STORE NAME is the connection's identity.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHY
-- ═════════════════════════════════════════════════════════════════════════════
-- `integrations.label` was a REQUIRED, per-user-unique field the merchant had
-- to invent ("My main store", "Shopify EG"). The owner's decision: the store
-- name already identifies the connection, so `label` becomes a free-text note
-- that may be left blank and is no longer shown in the list.
--
--   • `label` → NULLABLE. A blank note stores NULL, not ''.
--   • `uq_int_label (user_id, label, deleted_key)` → DROPPED. It only made
--     sense while the note was mandatory and distinct; two connections with no
--     note, or the same note, are fine now. The duplicate that still matters —
--     the same store, country and market twice — is `uq_int_combo`, untouched.
--
-- The store-name columns on the platform tables (`integration_shopify.
-- store_name` etc.) stay NOT NULL and are enforced as required by the service
-- for shopify / easy_order / custom. google_sheet has no store name — its
-- identity is the spreadsheet.

ALTER TABLE `integrations`
  DROP INDEX `uq_int_label`,
  MODIFY COLUMN `label` VARCHAR(120) NULL;
