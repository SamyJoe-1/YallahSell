-- ═════════════════════════════════════════════════════════════════════════════
-- The public profile: `users.username` + `user_socials`
-- ═════════════════════════════════════════════════════════════════════════════
--
-- Two things the profile page needs that the schema could not answer.
--
-- 1. A STABLE PUBLIC HANDLE. Every screen that names a user without showing an
--    email address was reading `user_profiles.store_name`, falling back to
--    `user#<id>` (AdminUsersService.toRow). Neither is an identity: store names
--    are free text and collide, and a user with no profile row rendered as an
--    opaque number. `username` is UNIQUE, NOT NULL, and never derived.
--
--    It is DISPLAY ONLY — sign-in stays email + password. A public handle that
--    is also a login identifier hands an attacker half of every credential pair
--    for free, and buys nothing the email address does not already do.
--
-- 2. SOCIAL LINKS, one row per network rather than one column per network. See
--    the model comment in schema.prisma for why the wide shape was rejected.
--
-- Ordering matters below: the column is added NULLable, backfilled, and only
-- then constrained. Adding it NOT NULL UNIQUE in one statement fails on the
-- first existing row.

-- ── 1. username ──────────────────────────────────────────────────────────────

ALTER TABLE `users` ADD COLUMN `username` VARCHAR(60) NULL AFTER `last_name`;

-- Backfill from the email's local part: it is the handle people already
-- recognise, and it is the only per-user string guaranteed to exist.
--
-- Capped at 40 characters, not 60, so the de-duplicating suffix in the next
-- statement always fits inside the column.
UPDATE `users`
SET `username` = LEFT(
      COALESCE(
        NULLIF(
          LOWER(REGEXP_REPLACE(SUBSTRING_INDEX(`email`, '@', 1), '[^a-zA-Z0-9._-]', '')),
          ''
        ),
        'user'
      ),
      40
    )
WHERE `username` IS NULL;

-- De-duplicate. Two people at different domains share a local part often
-- enough that this is the normal case, not an edge one; the row id is appended
-- because it is the one value that cannot itself collide.
--
-- ROW_NUMBER keeps the FIRST holder of each base handle unsuffixed, so the
-- oldest account keeps the clean name rather than everyone getting a number.
UPDATE `users` u
JOIN (
  SELECT `id`, `username`,
         ROW_NUMBER() OVER (PARTITION BY `username` ORDER BY `id`) AS `rn`
  FROM `users`
) d ON d.`id` = u.`id`
SET u.`username` = CONCAT(d.`username`, d.`id`)
WHERE d.`rn` > 1;

-- Constrain only now, once every row holds a distinct value.
ALTER TABLE `users` MODIFY COLUMN `username` VARCHAR(60) NOT NULL;
CREATE UNIQUE INDEX `users_username_key` ON `users` (`username`);

-- ── 2. user_socials ──────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS `user_socials` (
  `id`         BIGINT NOT NULL AUTO_INCREMENT,
  `user_id`    BIGINT NOT NULL,
  -- A key from SOCIAL_PLATFORMS, validated in the service. Deliberately NOT a
  -- MySQL ENUM: the allowed set is owned by the UI that draws the icons, and
  -- an ENUM would make "we support Telegram now" an ALTER on a table that
  -- grows with the user count.
  `platform`   VARCHAR(32) NOT NULL,
  `url`        VARCHAR(255) NOT NULL,
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),

  PRIMARY KEY (`id`),
  -- The upsert key AND the read path. "This user's links" is a leftmost-prefix
  -- range scan on it, so no second index on `user_id` is justified — the write
  -- tax would buy a duplicate of something that already exists (doctrine §5).
  UNIQUE KEY `user_socials_user_id_platform_key` (`user_id`, `platform`),

  CONSTRAINT `user_socials_user_id_fkey` FOREIGN KEY (`user_id`)
    REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
