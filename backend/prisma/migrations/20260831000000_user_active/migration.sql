-- ═════════════════════════════════════════════════════════════════════════════
-- `users.active` — the admin account kill-switch
-- ═════════════════════════════════════════════════════════════════════════════
--
-- A reversible on/off an operator flips from the Users list. `false` means the
-- account cannot sign in AND every authenticated request it makes is refused.
-- Enforced in four places:
--   • login              (AuthService.login / verifyLoginOtp / loginWithGoogle)
--   • refresh rotation   (TokenService.rotate — a disabled user cannot mint a
--                         fresh access token)
--   • the auth guards    (Gql/HttpAuthGuard — a cache-backed check so a user who
--                         is already signed in loses the dashboard on their next
--                         request, not 15 minutes later)
--   • the toggle itself  (revokes every refresh session immediately)
--
-- ORTHOGONAL TO `status`. `status` is a lifecycle (draft → active →
-- suspended/banned); `active` is a separate switch, so a suspended account and
-- a disabled one stay different facts that filter and report separately. This
-- mirrors the old Laravel app's `users.active` boolean + `IsDisabled`
-- middleware.
--
-- DEFAULT true, NO BACKFILL: nobody is disabled today, so every existing row is
-- correct as it stands.
--
-- INDEXED (unlike `users.banner`): the Users list gets an "Access:
-- enabled/disabled" filter, so this column IS filtered on. It is written only
-- when an admin toggles it — far rarer than it is read — so it clears the
-- doctrine §5 bar for an index. The auth hot path reads `active` from Redis,
-- never through this index.

ALTER TABLE `users` ADD COLUMN `active` BOOLEAN NOT NULL DEFAULT true AFTER `status`;

CREATE INDEX `users_active_idx` ON `users`(`active`);
