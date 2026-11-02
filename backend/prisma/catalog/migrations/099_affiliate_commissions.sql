-- 099 — Affiliate commissions.
--
-- An affiliate (any user holding a `referral_codes` row) earns a FIXED amount
-- per DELIVERED order of every merchant who registered through his link
-- (`users.referred_by`, 20260912000000_referral_codes). The amount is set per
-- country, in that country's own currency, by staff.
--
-- WHAT IS NEW
--   1. affiliate_commission_rates — (affiliate, country) → amount. No row = no
--      commission in that country. Composite PK = the only lookup the settlement
--      hook performs, and the page's "list my rates" prefix scan.
--   2. wallet_txn.kind gains 'commission' — the affiliate's credit. Its own kind
--      because uq_wtxn_event is (user, kind, order, epoch): the merchant's
--      'order' row and the affiliate's 'commission' row are different users, but
--      a distinct kind also keeps every `kind = 'order'` query (cards, purge,
--      recalc, categories) blind to it by construction, exactly as 094 did for
--      'refund'.
--   3. wallet_txn.source_user_id — WHO produced the commission (the merchant).
--      The affiliate sees it in his wallet row; he is deliberately given no way
--      to open the order itself. NULL for every other kind.
--   4. ck_wtxn_commission_shape — a commission row carries its order
--      coordinates, its merchant, a currency, and is strictly positive. Nothing
--      is ever clawed back as a negative commission: Reset REJECTS the row
--      (status), Refund/Return leave it standing (owner's rule).
--
-- ADDITIVE. No existing row is rewritten; the enum gains a value at its end.
-- NO new index on wallet_txn: the affiliate's rows ride idx_wtxn_list (user_id
-- leads), and `source_user_id` is display-only.
--
-- Apply with `npm run catalog:migrate` — NEVER with --baseline. Then run
-- `npm run perms:sync` (affiliate.manage) and restart the backend (schema.gql).

CREATE TABLE IF NOT EXISTS `affiliate_commission_rates` (
  `affiliate_user_id` BIGINT       NOT NULL,
  `country_id`        INT UNSIGNED NOT NULL,
  -- In the COUNTRY's currency (the order's currency), per delivered order.
  `amount`            DECIMAL(12,2) NOT NULL,
  `updated_by`        BIGINT       NULL,
  `updated_at`        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`affiliate_user_id`, `country_id`),
  CONSTRAINT `fk_acr_country` FOREIGN KEY (`country_id`)
    REFERENCES `countries` (`id`) ON DELETE CASCADE,
  CONSTRAINT `ck_acr_amount` CHECK (`amount` > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE `wallet_txn`
  MODIFY COLUMN `kind` ENUM('order','adjustment','payout','refund','commission') NOT NULL DEFAULT 'order';

ALTER TABLE `wallet_txn`
  ADD COLUMN `source_user_id` BIGINT NULL AFTER `currency_code`;

ALTER TABLE `wallet_txn`
  ADD CONSTRAINT `ck_wtxn_commission_shape` CHECK (
    `kind` <> 'commission'
    OR (`order_id` IS NOT NULL AND `epoch` IS NOT NULL
        AND `currency_code` IS NOT NULL AND `source_user_id` IS NOT NULL
        AND `gross_base` > 0)
  );
