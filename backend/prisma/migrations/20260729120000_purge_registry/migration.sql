-- Auth database (clickshare-v2) — the PURGE half of the archive.
--
-- Until now a batch had exactly one exit: restore. "Force delete" had no
-- representation at all, which is why the Archive screen could only ever grow.
--
-- A purged batch is KEPT, like a restored one, and for the same reason: the
-- registry is the deletion audit log. "Archived on the 3rd, destroyed on the
-- 9th by Sara" is precisely the question an audit asks, and it is the ONLY
-- surviving record once the rows themselves are gone — `root_label` and
-- `summary_json` were captured at archive time exactly so this row can still
-- describe what was destroyed after nothing is left to read.
--
-- Three states, not a flag: restored_at IS NULL AND purged_at IS NULL = still
-- archived (actionable); restored_at set = came back; purged_at set = gone
-- forever. They are mutually exclusive by application rule — a purge refuses a
-- restored batch (nothing carries the stamp any more) and a restore refuses a
-- purged one (nothing exists to un-stamp).
ALTER TABLE `deletion_batches`
  ADD COLUMN `purged_at` TIMESTAMP NULL DEFAULT NULL AFTER `restored_by`,
  ADD COLUMN `purged_by` BIGINT    NULL DEFAULT NULL AFTER `purged_at`,
  -- Rows actually destroyed, which is NOT necessarily `total_rows`: a hard
  -- delete also takes down whatever the database's own ON DELETE CASCADE edges
  -- reach (a product's collection memberships, a user's sessions). Recording
  -- the real number keeps the receipt honest.
  ADD COLUMN `purged_rows` INT UNSIGNED NOT NULL DEFAULT 0 AFTER `purged_by`;

-- The Archive list's default view is "still actionable", i.e. neither restored
-- nor purged. idx_del_batches_open leads with restored_at and no longer answers
-- that alone, so the open set gets its own covering order.
CREATE INDEX `idx_del_batches_state` ON `deletion_batches` (`purged_at`, `restored_at`, `created_at`);
