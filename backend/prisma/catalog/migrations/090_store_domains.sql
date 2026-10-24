-- 090_store_domains.sql — a merchant store on the seller's OWN domain.
--
-- Every store already answers on `<slug>.<STORE_ROOT_DOMAIN>` (a wildcard DNS
-- record, no row needed). This table is only for the seller's own hostname,
-- e.g. `shop.brand.com`, connected from My Store → Domain:
--
--   1. he types the hostname          → row `pending` (+ Cloudflare custom
--                                        hostname when CF is configured)
--   2. he adds ONE CNAME at his DNS   → `<host>` → `STORE_CNAME_TARGET`
--   3. he clicks Check (or the cron)  → `active` once DNS + SSL are live
--
-- The CNAME points at a NAME, never at our IP: traffic is visitor → Cloudflare
-- → origin, so the VPS address is never published.
--
-- ONE domain per store (`uq_sd_store`). A separate table rather than columns
-- on `merchant_stores` so the hostname is unique across ALL stores
-- (`uq_sd_host` — two shops can never claim the same domain) and so a second
-- domain per store later is dropping one unique key, not a migration of the
-- store row.
--
-- `idx_sd_recheck` serves the background re-check (status + last check time).
-- Selects far outnumber inserts here (the storefront resolves every request's
-- Host through it — cached, but the miss path must be an index probe), so
-- `uq_sd_host` is the hot index; the other two are tiny.
CREATE TABLE IF NOT EXISTS `store_domains` (
  `id`          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `store_id`    BIGINT UNSIGNED NOT NULL,
  `hostname`    VARCHAR(253)    NOT NULL,
  -- Cloudflare for SaaS custom-hostname id. NULL when CF is not configured
  -- (local/dev, or a self-terminated TLS setup): DNS check alone decides.
  `cf_id`       VARCHAR(64)     NULL,
  `status`      ENUM('pending','active','failed') NOT NULL DEFAULT 'pending',
  -- Cloudflare's own SSL state word, shown to the seller as-is in the tooltip.
  `ssl_status`  VARCHAR(32)     NULL,
  `last_error`  VARCHAR(300)    NULL,
  `checked_at`  TIMESTAMP       NULL,
  `verified_at` TIMESTAMP       NULL,
  `created_at`  TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at`  TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_sd_host` (`hostname`),
  UNIQUE KEY `uq_sd_store` (`store_id`),
  KEY `idx_sd_recheck` (`status`, `checked_at`),
  CONSTRAINT `fk_sd_store` FOREIGN KEY (`store_id`) REFERENCES `merchant_stores` (`id`)
    ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
