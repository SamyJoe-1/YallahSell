-- ═════════════════════════════════════════════════════════════════════════════
-- user_roles — a user holds N roles
-- ═════════════════════════════════════════════════════════════════════════════
--
-- Before this, `users.role_id` was a single FK and AuthzService resolved
-- permissions from exactly one role. RBAC was therefore "one role per user",
-- which is not RBAC as specified: an operator who is both Finance and Support
-- had to be given a third bespoke role that duplicates the other two, and the
-- duplicates drift the moment either original changes.
--
-- `users.role_id` SURVIVES, with a narrowed meaning: it is the PRIMARY role, a
-- distinguished member of the set, not a competing store. It exists for exactly
-- two consumers — the access token (a JWT cannot carry an unbounded set) and
-- "signed in as" in the UI. Permission resolution reads user_roles ONLY.
--
-- The invariant "role_id, when set, also exists in user_roles" is established by
-- the backfill below and maintained by AdminUsersService.setRoles().
--
CREATE TABLE IF NOT EXISTS `user_roles` (
  `user_id`     BIGINT NOT NULL,
  `role_id`     BIGINT NOT NULL,
  -- Who granted it. A privilege escalation with no record of who performed it
  -- is the one that cannot be investigated after the fact.
  `assigned_by` BIGINT NULL,
  `created_at`  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  PRIMARY KEY (`user_id`, `role_id`),
  -- "who holds this role": the Roles page user count, and the blast-radius
  -- check before anyone deletes a role.
  KEY `user_roles_role_id_idx` (`role_id`),

  CONSTRAINT `user_roles_user_id_fkey` FOREIGN KEY (`user_id`)
    REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `user_roles_role_id_fkey` FOREIGN KEY (`role_id`)
    REFERENCES `roles` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Backfill: every user's existing single role becomes their first membership.
-- INSERT IGNORE so re-running is a no-op rather than a duplicate-key failure.
INSERT IGNORE INTO `user_roles` (`user_id`, `role_id`, `assigned_by`, `created_at`)
SELECT `id`, `role_id`, NULL, COALESCE(`created_at`, CURRENT_TIMESTAMP(3))
FROM `users`
WHERE `role_id` IS NOT NULL;
