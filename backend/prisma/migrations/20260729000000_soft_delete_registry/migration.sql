-- Auth database (clickshare-v2) — the soft-delete REGISTRY plus tombstones for
-- the two access entities that were still hard-deletable.
--
-- Companion to catalog migration 008_soft_delete.sql. Read that file first: it
-- carries the full reasoning for why restore is keyed on a batch id rather than
-- on the parent's own id.
--
-- The registry lives here, not in the catalog database, for one reason: a
-- deletion is an ACT BY A PERSON, and people live in this database. `actor_id`
-- is a real FK to users(id) here; it could only ever have been a soft
-- reference in e_global_trading. Catalog rows carry the batch id as a bare
-- CHAR(36) precisely because a FK cannot cross databases.

-- ─────────────────────────────────────────────────────────────────────────────
-- deletion_batches — one row per delete ACTION, however many rows it touched.
--
-- This is what turns "restore" from a guess into a replay. Deleting a country
-- that owns 40 products and 300 SKUs writes ONE row here and stamps 341 rows
-- with its id; restoring reverses exactly those 341 and nothing else.
--
-- `summary_json` records the per-table counts at delete time. It is the
-- confirmation dialog's source ("this will archive 40 products, 300 SKUs") and
-- the restore receipt's expectation — if a replay restores fewer rows than the
-- batch claims, something else touched them in between and that discrepancy is
-- worth surfacing rather than swallowing.
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS `deletion_batches` (
  `id`            CHAR(36)        NOT NULL,
  -- The entity the user actually clicked delete on. Everything else in the
  -- batch is collateral of the cascade.
  `root_type`     VARCHAR(40)     NOT NULL,
  `root_id`       VARCHAR(64)     NOT NULL,
  -- Denormalized label, captured at delete time. The archive list must be able
  -- to say "Morocco" without reaching into a row that is itself archived — and
  -- must keep saying it even after a later hard purge.
  `root_label`    VARCHAR(255)    NULL,
  `summary_json`  TEXT            NULL,
  `total_rows`    INT UNSIGNED    NOT NULL DEFAULT 0,
  `actor_id`      BIGINT          NULL,
  `created_at`    TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  -- Set when the batch is replayed. A restored batch is kept, not deleted:
  -- "this was archived on the 3rd and restored on the 5th" is exactly the
  -- question an audit asks, and a deleted row cannot answer it.
  `restored_at`   TIMESTAMP       NULL DEFAULT NULL,
  `restored_by`   BIGINT          NULL,
  PRIMARY KEY (`id`),
  -- The Archive screen: still-archived batches, newest first.
  KEY `idx_del_batches_open` (`restored_at`, `created_at`),
  KEY `idx_del_batches_root` (`root_type`, `root_id`),
  CONSTRAINT `fk_del_batches_actor` FOREIGN KEY (`actor_id`)
    REFERENCES `users` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ─────────────────────────────────────────────────────────────────────────────
-- Tombstones on the access entities.
--
-- `roles` and `permissions` were hard-deletable (adminDeleteRole /
-- adminDeletePermission). That is the "deleted a role with 100 users and the
-- application fell down" case: the DELETE either cascaded user_roles away —
-- destroying the membership list restore would need — or was refused by the FK.
-- Soft delete removes the dilemma entirely. user_roles rows are never touched,
-- so a restored role still has its 100 users, because nothing ever severed
-- them.
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE `roles`
  ADD COLUMN IF NOT EXISTS `deleted_at`    TIMESTAMP       NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `deleted_by`    BIGINT          NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `deleted_batch` CHAR(36)        NULL DEFAULT NULL,
  ADD INDEX IF NOT EXISTS `idx_roles_deleted` (`deleted_at`),
  ADD INDEX IF NOT EXISTS `idx_roles_batch` (`deleted_batch`);

ALTER TABLE `permissions`
  ADD COLUMN IF NOT EXISTS `deleted_at`    TIMESTAMP       NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `deleted_by`    BIGINT          NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `deleted_batch` CHAR(36)        NULL DEFAULT NULL,
  ADD INDEX IF NOT EXISTS `idx_permissions_deleted` (`deleted_at`),
  ADD INDEX IF NOT EXISTS `idx_permissions_batch` (`deleted_batch`);

-- `users.deleted_at` already exists; it just never belonged to a batch, so a
-- user archived as collateral of some larger cascade could not be told apart
-- from one archived on their own.
ALTER TABLE `users`
  ADD COLUMN IF NOT EXISTS `deleted_by`    BIGINT          NULL DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS `deleted_batch` CHAR(36)        NULL DEFAULT NULL,
  ADD INDEX IF NOT EXISTS `idx_users_deleted` (`deleted_at`),
  ADD INDEX IF NOT EXISTS `idx_users_batch` (`deleted_batch`);
