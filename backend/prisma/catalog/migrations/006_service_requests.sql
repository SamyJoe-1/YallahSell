-- ─────────────────────────────────────────────────────────────────────────────
-- 006 — service_requests (the "Services" tab lead form)
-- database: e_global_trading
--
-- STRICTLY ADDITIVE. One new table, nothing existing is touched.
--
--     mysql -u <user> -p e_global_trading < 006_service_requests.sql
-- ─────────────────────────────────────────────────────────────────────────────

SET NAMES utf8mb4;

-- ═════════════════════════════════════════════════════════════════════════════
-- service_requests — a seller asking for wholesale pricing / operations
-- ═════════════════════════════════════════════════════════════════════════════
--
-- This is a WRITE table on a public, unauthenticated surface, which makes it the
-- opposite of everything else in this database. Its shape follows from that:
--
--   • `user_id` NULL means guest. Not "unknown" — guest. The form is usable
--     without an account by design, and forcing a login here would lose the lead
--     the page exists to capture.
--   • Ops flags are two BOOLEANS, not one enum. "Full Operation" is a LABEL the
--     UI renders when both are set — storing it as a third state would make
--     "which services did they ask for?" unanswerable without decoding, and
--     would need a migration the day a third service is added.
--   • The write path is append-only. Nothing here is ever read on a page render,
--     so there is no cache to invalidate and no rollup to maintain.
--
CREATE TABLE IF NOT EXISTS `service_requests` (
  `id`         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,

  -- Which product the request came from. NULL-able and ON DELETE SET NULL: a
  -- lead outlives the listing that produced it, and losing the contact because
  -- an admin unpublished a product would be the wrong trade every time.
  `product_id` INT UNSIGNED NULL,
  `country_id` INT UNSIGNED NULL,

  -- NULL = guest. Real cross-database FK, same deployment constraint as the
  -- seller columns in 005 §9 (both schemas must share a server instance).
  -- ON DELETE SET NULL, not RESTRICT: unlike stock, a lead has no invariant to
  -- protect — it simply becomes an anonymous one.
  `user_id`    BIGINT NULL,

  `name`       VARCHAR(120) NOT NULL,
  `phone`      VARCHAR(32)  NOT NULL,
  `email`      VARCHAR(191) NULL,

  `wants_logistics`  TINYINT(1) NOT NULL DEFAULT 0,
  `wants_callcenter` TINYINT(1) NOT NULL DEFAULT 0,

  `note`       VARCHAR(1000) NULL,

  `status`     ENUM('new','contacted','closed') NOT NULL DEFAULT 'new',
  `source`     VARCHAR(40) NOT NULL DEFAULT 'product_page',
  `locale`     CHAR(2) NOT NULL DEFAULT 'en',

  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
                 ON UPDATE CURRENT_TIMESTAMP,

  PRIMARY KEY (`id`),

  -- The operator's queue: "new requests, newest first". The only hot read this
  -- table will ever have, and it is an admin screen, not a public page.
  KEY `idx_sr_status_created` (`status`, `created_at`),
  -- "my requests" on a seller dashboard. Sparse — guests are NULL.
  KEY `idx_sr_user` (`user_id`, `created_at`),
  -- "which products generate leads" — a cold, monthly report (CLAUDE.md §5:
  -- cold paths may be slow, but this one is free to index because product_id is
  -- written once per row and never updated).
  KEY `idx_sr_product` (`product_id`, `created_at`),

  -- NOT indexed: name, phone, email. Operators search leads a handful of times
  -- a day over a table that takes a write per submission; three secondary
  -- indexes to save a scan on a few thousand rows is a bad trade. Revisit if
  -- this ever passes ~1M rows.

  CONSTRAINT `fk_sr_product` FOREIGN KEY (`product_id`)
    REFERENCES `products` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_sr_country` FOREIGN KEY (`country_id`)
    REFERENCES `countries` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,

  -- A request that asks for neither service is a form-validation failure that
  -- reached the database. The UI blocks it; this makes it impossible.
  CONSTRAINT `ck_sr_service` CHECK (
    `wants_logistics` = 1 OR `wants_callcenter` = 1
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Cross-database FK — see 005 §9 for the full reasoning and the environment
-- caveat. The schema name below is LOCAL (`clickshare-v2`, hyphen); production
-- ships `clickshare_v2` (underscore) in .env.example. Verify against the target
-- server before running this anywhere else.
ALTER TABLE `service_requests`
  ADD CONSTRAINT `fk_sr_user` FOREIGN KEY (`user_id`)
    REFERENCES `clickshare-v2`.`users` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;
