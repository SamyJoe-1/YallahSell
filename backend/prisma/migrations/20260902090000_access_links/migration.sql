-- ═════════════════════════════════════════════════════════════════════════════
-- access_links — one-time "log in as this user" URL (admin impersonation)
-- ═════════════════════════════════════════════════════════════════════════════
--
-- An operator holding `users.accessLink` (seeded onto `developer` +
-- `super-admin` ONLY) mints a 5-minute, single-use URL from the Users list.
-- Redeeming it signs the holder straight into `target_user_id` — no password,
-- no 2FA, no new-device gate. It does NOT bypass the kill-switch: redemption
-- refuses a target that is disabled / banned / suspended.
--
-- WHY A TABLE AND NOT REDIS-ONLY (cf. legacy_link, which is Redis GETDEL):
-- this row is the AUDIT record — who impersonated whom, from what IP, when —
-- and must survive a cache flush. A parallel `access:link:<token>` Redis key
-- does the fast single-use check; this table is the tiebreaker and the
-- history. Single use is enforced atomically by the app:
--   UPDATE access_links SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL
-- affected_rows = 0 ⇒ already redeemed. No read-then-write race.
--
-- `token_hash` is the sha-256 hex of the raw 32-byte token. The raw value is
-- returned once from the mint call and never stored — same rule as
-- `user_sessions.refresh_token_hash` and `otp_codes.code_hash`.
--
-- `created_by` is a bare scalar, not an FK — mirrors `users.deleted_by`: an FK
-- back into `users` adds a self-cycle for nothing, and an audit pointer must
-- not disappear if that operator is later archived.
--
-- COLD PATH: a handful of mints a day, one redeem each. No cache, no rollups.
-- The two indexes cover "the live link for this user" (mint revokes any prior
-- unconsumed one) / "this user's history", and the expiry sweep. `token_hash`
-- UNIQUE makes redeem a single indexed lookup.

CREATE TABLE IF NOT EXISTS `access_links` (
  `id`             BIGINT NOT NULL AUTO_INCREMENT,
  `target_user_id` BIGINT NOT NULL,
  `created_by`     BIGINT NOT NULL,
  `token_hash`     VARCHAR(64) NOT NULL,
  `expires_at`     DATETIME(3) NOT NULL,
  `consumed_at`    DATETIME(3) NULL,
  `consumed_ip`    VARCHAR(64) NULL,
  `consumed_ua`    VARCHAR(512) NULL,
  `session_id`     VARCHAR(191) NULL,
  `created_at`     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  PRIMARY KEY (`id`),
  UNIQUE KEY `access_links_token_hash_key` (`token_hash`),
  KEY `access_links_target_user_id_consumed_at_idx` (`target_user_id`, `consumed_at`),
  KEY `access_links_expires_at_idx` (`expires_at`),

  CONSTRAINT `access_links_target_user_id_fkey` FOREIGN KEY (`target_user_id`)
    REFERENCES `users` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
