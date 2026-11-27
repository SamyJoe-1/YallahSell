-- 127 — Agencies (spec: docs/agency/). A third dashboard kind: an account created
-- by staff that sees only its own merchants. Membership is `users.agency_id`
-- (independent of `users.referred_by`, which stays affiliate commission).
-- `users` / `roles` live in the same database as the catalog, so this rides the
-- catalog runner (precedent: 100). Fully re-runnable.

-- users.agency_id + member-lookup index
SET @c := (SELECT COUNT(*) FROM information_schema.COLUMNS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'agency_id');
SET @s := IF(@c = 0, 'ALTER TABLE `users` ADD COLUMN `agency_id` BIGINT NULL', 'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @c := (SELECT COUNT(*) FROM information_schema.STATISTICS
           WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND INDEX_NAME = 'idx_users_agency');
SET @s := IF(@c = 0, 'CREATE INDEX `idx_users_agency` ON `users` (`agency_id`, `id`)', 'DO 0');
PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- One row per agency account. Signed BIGINT to match users.id.
CREATE TABLE IF NOT EXISTS `agencies` (
  `user_id`           BIGINT       NOT NULL,
  `active`            TINYINT(1)   NOT NULL DEFAULT 1,
  `billing_on_agency` TINYINT(1)   NOT NULL DEFAULT 0,
  `logo_path`         VARCHAR(255) NULL,
  `contact_dial`      VARCHAR(8)   NULL,
  `contact_phone`     VARCHAR(20)  NULL,
  `created_by`        BIGINT       NOT NULL,
  `created_at`        DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at`        DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`user_id`),
  CONSTRAINT `fk_agencies_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- New role scope.
ALTER TABLE `roles` MODIFY `scope` ENUM('admin','user','agency') NOT NULL DEFAULT 'user';
