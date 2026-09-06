-- 046_merchant_invoices.sql — Merchant bank accounts + invoice settlement.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHAT THIS IS
-- ═════════════════════════════════════════════════════════════════════════════
-- A "normal" drop-shipping merchant earns profit — his wallet's Withdrawn
-- Balance (031, `wallet_rollup.withdrawn_base`) is positive and we owe him. A
-- services-only merchant (call-centre orders, logistic-only fee profiles) never
-- earns: every settled order is an INVOICE against him (031 already writes
-- negative `wallet_txn.gross_base` for those), and his Withdrawn Balance runs
-- BELOW ZERO — that negative figure is money HE owes the platform.
--
-- This migration adds the two things needed to collect it:
--
--   1. `merchant_bank_account` — where a merchant is paid / pays from. One
--      "primary" per merchant. Plain CRUD, soft-deleted like every other
--      catalog table (008).
--
--   2. `wallet_invoice_payment` — one row per payment against a merchant's
--      negative balance. An admin records one directly (`source='admin'`,
--      straight to `approved`); a merchant SUBMITS one (`source='merchant'`,
--      `status='pending'`) and an admin approves or rejects it. On approval —
--      and ONLY on approval — a positive `wallet_txn` (`kind='payout'`, the
--      value 031 reserved for exactly this) is written and
--      `wallet_rollup.withdrawn_base` moves toward zero, in ONE transaction
--      under a row lock. Reject moves nothing.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHAT THIS IS NOT
-- ═════════════════════════════════════════════════════════════════════════════
--   • NOT a second money store. `order_ledger` (016) is still the only record
--     of what an order produced. `wallet_invoice_payment` records a CASH
--     MOVEMENT that is not tied to an order — the one case 031's `kind='payout'`
--     was carved out for — and its effect on the cards is the same signed
--     `wallet_rollup` delta every other settled event uses. `order_ledger` is
--     never touched.
--   • NOT a source of truth for the "how much is owed" decision. The
--     outstanding amount is re-read from `wallet_rollup` INSIDE the approval
--     transaction, under `SELECT ... FOR UPDATE`, and the payment is refused if
--     it now exceeds it. The list view's figure is a display.
--   • NOT auto-purged. 031's 30-day `wallet_txn` sweep is being narrowed (in
--     app code, `WalletPurgeService`) to `kind='order'` — a payout row carries
--     a payment's proof-of-transfer and is permanent.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- CURRENCY (owner's rule)
-- ═════════════════════════════════════════════════════════════════════════════
-- "If all the merchant's transactions are in one local currency, the invoice is
-- in that currency; otherwise USD." Resolved in app code
-- (`InvoiceService.resolveCurrency`) from the distinct `wallet_txn.currency_code`
-- of his rows. The payment row stores BOTH: `amount_src` + `currency_code` (what
-- was entered / what the proof shows) and `amount_base` (USD — the only figure
-- that moves `wallet_rollup`, which 031 keeps in USD). `blended_rate` is the
-- src-per-USD used for the conversion, frozen so a later FX edit cannot restate
-- a recorded payment (INVARIANT 1 on `orders`, same reasoning).
--
-- ═════════════════════════════════════════════════════════════════════════════
-- SCALE (CLAUDE.md §5 — ×100 ≈ 100k merchants, millions of wallet_txn)
-- ═════════════════════════════════════════════════════════════════════════════
--   • The Invoices list is `wallet_rollup WHERE withdrawn_base < 0` — a full
--     scan of a ONE-ROW-PER-USER table without help. `idx_rollup_invoice`
--     (withdrawn_base) turns it into a bounded range read. `wallet_rollup` is
--     written only by the four rare settled-money events (031) plus invoice
--     approval here, so the write tax of one more index is negligible and the
--     indexing heuristic (reads ≫ writes on this column) is satisfied.
--   • `merchant_bank_account` reads are almost always `WHERE user_id = ?` — a
--     merchant's handful of rows — behind `idx_mba_user`. The admin list
--     paginates over all rows, `ORDER BY id DESC`, behind `idx_mba_live`.
--   • `wallet_invoice_payment` history reads are `WHERE user_id = ?` behind
--     `idx_invpay_user`; the admin "pending requests" queue is
--     `WHERE status='pending'` behind `idx_invpay_status`.


-- ═════════════════════════════════════════════════════════════════════════════
-- 1. merchant_bank_account
-- ═════════════════════════════════════════════════════════════════════════════
--
-- `user_id` is a SOFT reference to users(id) — same pattern as every other user
-- id in the catalog schema (`orders.merchant_id`, `countries.deleted_by`):
-- resolved by the resolver-layer DataLoader, never a Prisma relation, because
-- the auth DB and the catalog DB keep separate connection pools on purpose.
--
-- `account_number` is stored in the clear and shown to STAFF only — the admin
-- needs it to send the transfer. It is redacted from any merchant-facing export
-- the same way `users` email/phone is (app layer). It is NOT a login credential
-- and is not hashed; a merchant's own bank account number is data they typed
-- and can see.
--
-- "One primary per merchant" is enforced by a UNIQUE index on a GENERATED
-- column that is the user_id only while the row is primary AND alive — the same
-- device 016 uses for `open_phone_key`. MySQL treats NULLs as distinct in a
-- UNIQUE index, so every non-primary / deleted row (NULL here) is free of the
-- constraint.
CREATE TABLE IF NOT EXISTS `merchant_bank_account` (
  `id`             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id`        BIGINT          NOT NULL,
  `bank_name`      VARCHAR(160)    NOT NULL,
  `account_number` VARCHAR(64)     NOT NULL,
  `holder_name`    VARCHAR(160)    DEFAULT NULL,
  -- Nullable soft ref to countries(id). NULL = "not stated" (a merchant may
  -- know only their IBAN). Not an FK: cross-pool, like every user id above, and
  -- a country being archived must not cascade into a merchant's banking detail.
  `country_id`     INT UNSIGNED    DEFAULT NULL,
  `is_primary`     TINYINT(1)      NOT NULL DEFAULT 0,

  `created_by`     BIGINT          DEFAULT NULL,
  `created_at`     TIMESTAMP       NOT NULL DEFAULT current_timestamp(),
  `updated_at`     TIMESTAMP       NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),

  -- Soft delete (008). NULL = live. Every read filters on this; restore keys on
  -- `deleted_batch` (see SoftDeleteService), CHAR(36) to match the rest.
  `deleted_at`     TIMESTAMP       NULL DEFAULT NULL,
  `deleted_by`     BIGINT          DEFAULT NULL,
  `deleted_batch`  CHAR(36)        DEFAULT NULL,

  -- user_id WHILE primary and alive, else NULL. The UNIQUE below then means
  -- "at most one live primary per merchant" and nothing else.
  `primary_key` BIGINT GENERATED ALWAYS AS (
    CASE WHEN `is_primary` = 1 AND `deleted_at` IS NULL THEN `user_id` END
  ) VIRTUAL,

  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_mba_primary` (`primary_key`),
  -- The merchant's own list, and the primary lookup for the Invoices table.
  KEY `idx_mba_user` (`user_id`, `deleted_at`, `is_primary`),
  -- The admin list: every live row, newest first.
  KEY `idx_mba_live` (`deleted_at`, `id`),
  KEY `idx_mba_batch` (`deleted_batch`),

  CONSTRAINT `ck_mba_bank_name`  CHECK (CHAR_LENGTH(TRIM(`bank_name`)) > 0),
  CONSTRAINT `ck_mba_acct`       CHECK (CHAR_LENGTH(TRIM(`account_number`)) > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ═════════════════════════════════════════════════════════════════════════════
-- 2. wallet_invoice_payment
-- ═════════════════════════════════════════════════════════════════════════════
--
-- The grain is "one payment against one merchant's negative balance".
--
-- `bank_account_id` is nullable and `ON DELETE SET NULL`: a payment OUTLIVES
-- the bank account it referenced (that account may be edited or deleted years
-- later), so `bank_name_snap` / `account_number_snap` are frozen at create and
-- are what the history view renders.
--
-- `wallet_txn_id` is the `kind='payout'` row written on approval — the thing
-- that actually moved `wallet_rollup`. NULL while `pending` or `rejected`.
-- `ON DELETE SET NULL` so 031's admin "delete transaction" (which moves no
-- balance) does not fail against this FK; the payment record and its proof
-- survive.
--
-- `status`:
--   pending    a merchant submitted it. Nothing has moved. Exactly one per
--              merchant at a time (uq_invpay_open).
--   approved   an admin recorded it (source='admin') or approved a request
--              (source='merchant'). `wallet_txn` written, `wallet_rollup` moved.
--   rejected   an admin refused a request. Nothing moved. Proof kept.
--
-- `uq_invpay_open` — one OPEN (pending) request per merchant. Generated-column
-- + UNIQUE, same device as `merchant_bank_account.primary_key` above. A second
-- submit while one is pending collides here and is turned into a friendly
-- "you already have a request awaiting review" in the service.
CREATE TABLE IF NOT EXISTS `wallet_invoice_payment` (
  `id`                  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id`             BIGINT          NOT NULL,

  `bank_account_id`     BIGINT UNSIGNED DEFAULT NULL,
  `bank_name_snap`      VARCHAR(160)    DEFAULT NULL,
  `account_number_snap` VARCHAR(64)     DEFAULT NULL,

  -- What was entered / what the proof shows, in `currency_code`.
  `amount_src`          DECIMAL(14,2)   NOT NULL,
  `currency_code`       CHAR(3)         NOT NULL,
  -- The same money in USD — the ONLY figure that moves `wallet_rollup` (031
  -- keeps every card in USD).
  `amount_base`         DECIMAL(14,2)   NOT NULL,
  -- src units per 1 USD, frozen. `amount_src = amount_base * blended_rate`.
  -- 1.00000000 when the invoice currency already is USD.
  `blended_rate`        DECIMAL(18,8)   NOT NULL DEFAULT 1.00000000,

  -- /uploads/invoice-proofs/<uuid>.<ext>. Optional — a payment may be recorded
  -- before the receipt is in hand.
  `proof_path`          VARCHAR(255)    DEFAULT NULL,

  `status`              ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  `source`              ENUM('admin','merchant')              NOT NULL,

  `wallet_txn_id`       BIGINT UNSIGNED DEFAULT NULL,

  `note`                VARCHAR(500)    DEFAULT NULL,
  `created_by`          BIGINT          NOT NULL,
  `decided_by`          BIGINT          DEFAULT NULL,
  `decided_at`          TIMESTAMP       NULL DEFAULT NULL,
  `created_at`          TIMESTAMP       NOT NULL DEFAULT current_timestamp(),

  -- user_id WHILE pending, else NULL → "one open request per merchant".
  `open_key` BIGINT GENERATED ALWAYS AS (
    CASE WHEN `status` = 'pending' THEN `user_id` END
  ) VIRTUAL,

  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_invpay_open` (`open_key`),
  -- One payout row ↔ one payment. NULLs are distinct in MySQL, so every
  -- pending / rejected row (NULL here) is exempt.
  UNIQUE KEY `uq_invpay_txn_link` (`wallet_txn_id`),
  -- The merchant's history grid + the admin per-merchant view.
  KEY `idx_invpay_user` (`user_id`, `created_at`, `id`),
  -- The admin "requests awaiting review" queue.
  KEY `idx_invpay_status` (`status`, `created_at`),

  CONSTRAINT `fk_invpay_bank` FOREIGN KEY (`bank_account_id`)
    REFERENCES `merchant_bank_account` (`id`) ON DELETE SET NULL,
  CONSTRAINT `fk_invpay_txn` FOREIGN KEY (`wallet_txn_id`)
    REFERENCES `wallet_txn` (`id`) ON DELETE SET NULL,

  -- A payment is a positive movement. Zero / negative is not a payment.
  CONSTRAINT `ck_invpay_amount` CHECK (`amount_src` > 0 AND `amount_base` > 0),
  CONSTRAINT `ck_invpay_rate`   CHECK (`blended_rate` > 0),
  -- Shape by status:
  --   approved   was decided — `decided_at` set.
  --   pending    not yet decided — `decided_at` NULL.
  --   rejected   decided (refused) — `decided_at` set.
  -- So the DB-level invariant is simply: approved ⇒ decided.
  --
  -- The "pending/rejected ⇒ `wallet_txn_id` IS NULL" half CANNOT be a CHECK:
  -- MySQL 8 forbids a column from appearing in both a CHECK and an FK
  -- referential action, and `wallet_txn_id` is `ON DELETE SET NULL` in
  -- `fk_invpay_txn` (err 3823). That half is enforced in the write layer
  -- instead — `InvoicesWriteService` is the ONLY writer of `wallet_txn_id`
  -- and sets it exclusively inside the approval transaction alongside
  -- `status='approved'`; `uq_invpay_txn_link` backs it at the DB.
  CONSTRAINT `ck_invpay_shape` CHECK (
    `status` <> 'approved' OR `decided_at` IS NOT NULL
  )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ═════════════════════════════════════════════════════════════════════════════
-- 3. wallet_rollup — index the Invoices list's predicate
-- ═════════════════════════════════════════════════════════════════════════════
-- `CREATE INDEX` is not `CREATE INDEX IF NOT EXISTS` in MySQL 8, so guard it
-- through information_schema + PREPARE, keeping this file re-runnable after a
-- partial apply (prod is MySQL, not MariaDB — see 044's note).
SET @c := (SELECT COUNT(*) FROM information_schema.statistics
            WHERE table_schema = DATABASE() AND table_name = 'wallet_rollup'
              AND index_name = 'idx_rollup_invoice');
SET @ddl := IF(@c = 0,
  'CREATE INDEX `idx_rollup_invoice` ON `wallet_rollup` (`withdrawn_base`)',
  'DO 0');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
