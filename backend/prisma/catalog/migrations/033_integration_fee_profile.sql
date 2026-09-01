-- 033_integration_fee_profile.sql — pin a fee profile to an integration, and
-- give `profile_fees.operation` a fourth value for the drop-shipping bundle.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHY
-- ═════════════════════════════════════════════════════════════════════════════
-- Stores → Integrations gets a "Profile Fees" picker beside the webhook URL. A
-- connection is set up once against ONE country and ONE side of the business,
-- so the price list its future leads bill against is a property of the
-- connection, decided at setup — exactly like `country_id` and `market` already
-- are (015, change 1).
--
-- Two schema moves, both additive:
--
--   1. `profile_fees.operation` gains `dropshipping`.
--
--      The existing three values are 1:1 with the three non-drop-shipping order
--      types (`order-create.service.ts` checks `profile.operation === type`).
--      Drop-shipping orders carry NO profile — `ck_orders_dropship` (016) makes
--      that unstorable and nothing here touches it. This value is for the
--      INTEGRATION picker only: a drop-shipping connection is still "the full
--      package" priced end to end, and the operator wants to attach a named
--      price list to it the same way a services connection attaches one.
--
--      Fee GROUPS for `dropshipping` are the same as `full_operation` (both
--      call-centre and logistics) — see GROUPS_FOR_OPERATION in
--      `src/finance/fee-options.ts`, the code half of this change.
--
--      `public_key` (GENERATED `IF(public=1, operation, NULL)`, VARCHAR(16)):
--      'dropshipping' is 12 chars, fits. `uq_pfees_public` then allows exactly
--      one public drop-shipping profile per country, same rule as the other
--      three operations. `idx_pfees_country_op` and `ck_pfees_callcenter` are
--      unaffected — a trailing enum value is a metadata-only change.
--
--   2. `integrations.fee_profile_id` — nullable FK to `profile_fees`.
--
--      NULLABLE: every existing connection predates this column and backfills
--      to NULL. The picker fills it going forward; a NULL simply means "no
--      price list pinned yet", which is the honest state for those rows.
--
--      ON DELETE SET NULL: deleting a fee profile clears it from any connection
--      that referenced it rather than blocking the delete. `profile_fees` has
--      no soft-delete (013) and deleting one is already a deliberate act; a
--      connection losing its pin is recoverable (re-pick), an un-deletable
--      profile is a support ticket. This is the OPPOSITE of `fk_orders_profile`
--      (ON DELETE RESTRICT), and correctly so: an order is settled history, a
--      connection is live configuration.
--
--      INDEXED (`idx_int_profile`): the read this enables is "which connections
--      pin profile X?", asked before a profile is deleted so the operator knows
--      what they are about to unpin. Inserts on `integrations` are a few
--      thousand a year (015 header); selects/updates on this column will
--      outnumber them — the indexing heuristic (§5) is not close.
--
-- NOT IN THIS FILE, on purpose:
--   • No change to `orders`. The webhook → lead → order path is not built yet
--     (`integration-ingest.service.ts` logs and holds). When it is, it reads
--     `integrations.fee_profile_id` and stamps `orders.fee_profile_id` through
--     the existing `resolveContext`; that is a code change, not a migration.
--   • No backfill. There is no prior signal for what each connection's price
--     list "should have been" — NULL until an operator picks one is correct.
-- ═════════════════════════════════════════════════════════════════════════════


-- ─────────────────────────────────────────────────────────────────────────────
-- 1. profile_fees.operation — add `dropshipping`
-- ─────────────────────────────────────────────────────────────────────────────
-- Idempotent: MODIFY to the same definition on a re-run is a no-op. Guard kept
-- anyway so `--status`'s checksum is the only thing that flags a re-edit, not a
-- hard error mid-script. `enum` order preserves the existing three so no stored
-- row's integer mapping shifts.
SET @op_has_dropshipping := (
  SELECT LOCATE('dropshipping', COLUMN_TYPE) > 0
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'profile_fees'
    AND COLUMN_NAME = 'operation'
);
SET @add_op_value := IF(@op_has_dropshipping = 0,
  'ALTER TABLE `profile_fees` MODIFY COLUMN `operation` enum(''call_center'',''logistic'',''full_operation'',''dropshipping'') COLLATE utf8mb4_unicode_ci NOT NULL',
  'DO 0'
);
PREPARE stmt FROM @add_op_value;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;


-- ─────────────────────────────────────────────────────────────────────────────
-- 2. integrations.fee_profile_id — the column
-- ─────────────────────────────────────────────────────────────────────────────
-- Guarded via information_schema + dynamic SQL, the idiom 018/025/027 settled
-- on: the runner applies each file as one non-transactional script (MySQL DDL
-- auto-commits), so a half-failed file must re-run clean, and
-- `ADD COLUMN IF NOT EXISTS` is MariaDB-only syntax MySQL rejects.
SET @fee_profile_col_exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'integrations'
    AND COLUMN_NAME = 'fee_profile_id'
);
SET @add_fee_profile_col := IF(@fee_profile_col_exists = 0,
  'ALTER TABLE `integrations` ADD COLUMN `fee_profile_id` INT UNSIGNED DEFAULT NULL AFTER `market`',
  'DO 0'
);
PREPARE stmt FROM @add_fee_profile_col;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- The index. Separate guard: the column add above may have been the no-op on a
-- re-run while this half never landed.
SET @fee_profile_idx_exists := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'integrations'
    AND INDEX_NAME = 'idx_int_profile'
);
SET @add_fee_profile_idx := IF(@fee_profile_idx_exists = 0,
  'ALTER TABLE `integrations` ADD KEY `idx_int_profile` (`fee_profile_id`)',
  'DO 0'
);
PREPARE stmt FROM @add_fee_profile_idx;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- The foreign key. Guarded on its own so a partial prior run can complete it.
SET @fee_profile_fk_exists := (
  SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS
  WHERE CONSTRAINT_SCHEMA = DATABASE()
    AND TABLE_NAME = 'integrations'
    AND CONSTRAINT_NAME = 'fk_int_profile'
);
SET @add_fee_profile_fk := IF(@fee_profile_fk_exists = 0,
  'ALTER TABLE `integrations` ADD CONSTRAINT `fk_int_profile` FOREIGN KEY (`fee_profile_id`) REFERENCES `profile_fees` (`id`) ON DELETE SET NULL ON UPDATE CASCADE',
  'DO 0'
);
PREPARE stmt FROM @add_fee_profile_fk;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
