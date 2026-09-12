-- ═════════════════════════════════════════════════════════════════════════════
-- `referral_codes` + `users.referred_by` — locally-resolved referral tracking
-- ═════════════════════════════════════════════════════════════════════════════
--
-- Rows in `referral_codes` are inserted by hand, directly in the database, by
-- the owner for specific people only — there is no admin UI and no generator.
-- Registration matches `?ref=CODE` against `code` (exact, case-sensitive) and
-- copies the owning `owner_user_id` onto the new row's `users.referred_by`.
--
-- Only consulted while the legacy bridge is disabled (`legacyLink.enabled ===
-- false`, i.e. LEGACY_LINK_ENABLED unset/false) — see AuthService.register.
-- While the bridge is enabled, `?ref=` keeps flowing to the old Laravel app's
-- own `referrals` table exactly as before; this table is not read on that path.
--
-- `users.referred_by` is a plain BIGINT, NOT a self-referential FK — mirrors
-- `account_manager_id` / `deleted_by`: a FK back into `users` creates a cycle
-- on the table those columns exist to avoid. An unknown/missing code simply
-- leaves it NULL; that is a normal outcome, not an error.
--
-- NOT INDEXED on `users.referred_by` (doctrine §5): display-only today, no
-- listing filters/joins on it yet. `referral_codes.code` gets its lookup index
-- for free from the UNIQUE constraint below.

CREATE TABLE `referral_codes` (
  `id`             BIGINT NOT NULL AUTO_INCREMENT,
  `code`           VARCHAR(64) NOT NULL,
  `owner_user_id`  BIGINT NOT NULL,
  `created_at`     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  PRIMARY KEY (`id`),
  UNIQUE INDEX `referral_codes_code_key` (`code`),

  CONSTRAINT `referral_codes_owner_user_id_fkey`
    FOREIGN KEY (`owner_user_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4;

ALTER TABLE `users`
  ADD COLUMN `referred_by` BIGINT NULL DEFAULT NULL AFTER `deleted_by`;
