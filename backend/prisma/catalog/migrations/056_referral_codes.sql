-- 056_referral_codes.sql — locally-resolved referral tracking.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHY
-- ═════════════════════════════════════════════════════════════════════════════
--   Same physical database as the auth/Prisma schema (both configs read the
--   same DATABASE_URL — see prisma.catalog.config.ts), applied through this
--   runner instead: `prisma migrate deploy` needs the `prisma` CLI/engines
--   writable in node_modules, which the deploy container doesn't allow.
--   These two statements are otherwise byte-identical to
--   prisma/migrations/20260912000000_referral_codes/migration.sql — after this
--   runs, mark that Prisma migration resolved (don't let `prisma migrate
--   deploy` try to recreate the same table/column later):
--     npx prisma migrate resolve --applied 20260912000000_referral_codes
--
--   `referral_codes` is a hand-curated allow-list: the owner inserts a row for
--   a specific person directly in the database, no admin UI/generator.
--   Registration matches `?ref=CODE` against `code` (exact, case-sensitive)
--   and copies `owner_user_id` onto the new row's `users.referred_by`. Only
--   consulted while the legacy bridge is disabled (`legacyLink.enabled ===
--   false`) — see AuthService.register / AuthService.resolveReferrer. An
--   unknown/missing code is not an error, it just leaves `referred_by` NULL.
--
--   `users.referred_by` is a plain BIGINT, NOT a self-referential FK — mirrors
--   `account_manager_id` / `deleted_by`: a FK back into `users` creates a
--   cycle on the table those columns exist to avoid.
--
-- Guarded via information_schema + dynamic SQL — the runner applies each file
-- as one non-transactional script, so every statement must be safe to re-run.
-- ═════════════════════════════════════════════════════════════════════════════


-- ─────────────────────────────────────────────────────────────────────────────
-- 1. referral_codes
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS `referral_codes` (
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


-- ─────────────────────────────────────────────────────────────────────────────
-- 2. users.referred_by
-- ─────────────────────────────────────────────────────────────────────────────
SET @col := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users'
    AND COLUMN_NAME = 'referred_by'
);
SET @sql := IF(@col = 0,
  'ALTER TABLE `users` ADD COLUMN `referred_by` BIGINT NULL DEFAULT NULL AFTER `deleted_by`',
  'DO 0');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;
