-- 013_profile_fees.sql — the fee profiles the platform charges its clients.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHAT THIS TABLE IS
-- ═════════════════════════════════════════════════════════════════════════════
--
--     A named, per-country price list for the services we perform on an
--     order: confirming it, up-selling on it, calling about it, fulfilling it,
--     delivering it, taking it back.
--
-- It is set up once and read forever. Six countries × three operations = the
-- PUBLIC set (~18 rows), plus one PRIVATE row per client who negotiated
-- something different. This table will not exceed a few hundred rows in its
-- lifetime, which is why it has no partitioning, no rollups, and no archive
-- strategy — every read of it is served from cache anyway.
--
-- ─────────────────────────────────────────────────────────────────────────────
-- WHY THE FEE LINES LIVE IN JSON AND NOT IN A CHILD TABLE
-- ─────────────────────────────────────────────────────────────────────────────
-- The set of billable events GROWS. Today it is seven call-center events and
-- three logistics ones; tomorrow it is SMS, or a per-exchange fee, or a second
-- delivery attempt. Three ways to model that:
--
--   1. A column per event        → a migration per new fee. Rejected.
--   2. A `profile_fee_lines`     → correct-looking, and wrong here: every read
--      child table                 becomes a join, every write becomes a
--                                  diff-and-sync of N rows inside a
--                                  transaction, and the child rows are NEVER
--                                  queried independently. You cannot ask "which
--                                  profiles charge for up-sell?" often enough
--                                  to pay for that on every single read.
--   3. One JSON document         → the whole profile is one row, read whole,
--                                  written whole, atomic by construction.
--
-- (3), because the access pattern is total: nothing ever reads one fee line
-- without reading the profile it belongs to. Adding a new billable event is
-- then an entry in `src/finance/fee-options.ts` and nothing else — no
-- migration, no deploy coupling between the DB and the form.
--
-- THE KEYS INSIDE THE JSON ARE NOT FREE TEXT. They are validated on write
-- against that same code registry, which is what stops this column from
-- becoming the usual unqueryable JSON swamp: the document has a closed
-- vocabulary, it is just a vocabulary that lives in a file instead of in DDL.
--
-- Shape (see fee-options.ts for the authoritative key list):
--
--   {"call_center":{"order.confirmed":"12.00","order.upsell":"5.00"},
--    "logistic":{"order.delivered":"8.50"}}
--
-- A key PRESENT means the box is checked; ABSENT means unchecked. There is no
-- `{"enabled":false}` state, because "charged nothing" and "not charged" are
-- the same invoice line and two ways to write it is one way to get it wrong.
--
-- AMOUNTS ARE STRINGS, NOT JSON NUMBERS. JSON numbers are IEEE-754 doubles:
-- 12.10 round-trips through JSON.parse as 12.099999999999999, and these values
-- are multiplied by order volume. A string parsed into a Decimal is exact.
-- Labels are deliberately NOT stored — they are i18n keys owned by the code,
-- and copying them into every row makes renaming a fee a data migration.

-- ═════════════════════════════════════════════════════════════════════════════
-- THE TABLE
-- ═════════════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS `profile_fees` (
  `id`         int unsigned NOT NULL AUTO_INCREMENT,

  -- What the operator picks this profile by in a dropdown. `operation` is not
  -- a name: a country will hold several call-center profiles once private ones
  -- exist, and "call_center / call_center / call_center" is not a chooser.
  -- Deliberately NOT unique — two clients may each call their private profile
  -- whatever they like.
  `name`       varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,

  -- Fees are a per-country price list. RESTRICT rather than CASCADE: a country
  -- with a live price list is not something to delete by accident, and the
  -- refusal is the correct outcome.
  `country_id` int unsigned NOT NULL,

  -- Which side of the business this profile prices. `full_operation` is a
  -- FIRST-CLASS value here, not a UI label over two booleans (contrast
  -- `service_requests`, which records two independently-requested services):
  -- a profile IS one price list, and "the price list for clients who take both"
  -- is one thing to name, one thing to pick, and one row to edit.
  `operation`  enum('call_center','logistic','full_operation')
               COLLATE utf8mb4_unicode_ci NOT NULL,

  -- Capability flags. Meaningless for a call-center-only profile, and the
  -- CHECK below is what makes "meaningless" unstorable rather than merely
  -- unrendered — a disabled checkbox is not a constraint.
  `payment`    tinyint(1) NOT NULL DEFAULT 0,
  `inventory`  tinyint(1) NOT NULL DEFAULT 0,

  -- TRUE  = one of the standard price lists, offered to everybody.
  -- FALSE = negotiated for one client. Default TRUE: the standard case should
  --         not require remembering a checkbox.
  `public`     tinyint(1) NOT NULL DEFAULT 1,

  -- The fee lines. See the header. `JSON` on MariaDB implies a json_valid
  -- CHECK, so a truncated or hand-mangled document is refused by the server and
  -- not merely by the service that happened to write it.
  `details`    json NOT NULL,

  -- ───────────────────────────────────────────────────────────────────────────
  -- NOT A COLUMN ANYONE FILLS IN — it is how the unique key below is spelled.
  -- ───────────────────────────────────────────────────────────────────────────
  -- The rule is "at most ONE public profile per (country, operation)", and a
  -- plain UNIQUE(country_id, operation) would also forbid the private profiles,
  -- which are unlimited by design. MariaDB has no partial indexes, but it does
  -- treat NULLs in a UNIQUE key as distinct — so collapsing every private row
  -- to NULL leaves the key constraining exactly the public ones.
  --
  -- Same trick, same reason, as `owner_key` and `merchant_key` on product_skus.
  -- STORED (PERSISTENT) rather than VIRTUAL because MariaDB will not build a
  -- UNIQUE index over a virtual column.
  --
  -- Why this matters and is not tidiness: fee calculation looks up "the public
  -- profile for this country and operation". If two exist, the amount charged
  -- depends on which row the optimizer returned first — a pricing bug that is
  -- invisible until an invoice is disputed.
  `public_key` varchar(16) COLLATE utf8mb4_unicode_ci
               GENERATED ALWAYS AS (IF(`public` = 1, `operation`, NULL)) STORED,

  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pfees_public` (`country_id`, `public_key`),

  -- The one query the fee engine runs: profiles for a country, narrowed by
  -- operation and visibility. Covers the admin list (country filter) too.
  -- Selects vastly outnumber inserts on this table — the indexing heuristic is
  -- not close here.
  KEY `idx_pfees_country_op` (`country_id`, `operation`, `public`),

  -- A call-center profile does not collect payment and does not hold stock.
  -- The form disables both boxes; this is the copy of the rule that survives a
  -- direct SQL edit, a bad migration, or the next person who rewrites the form.
  CONSTRAINT `ck_pfees_callcenter` CHECK (
    `operation` <> 'call_center' OR (`payment` = 0 AND `inventory` = 0)
  ),

  CONSTRAINT `fk_pfees_country` FOREIGN KEY (`country_id`)
    REFERENCES `countries` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ═════════════════════════════════════════════════════════════════════════════
-- NOT IN THIS TABLE, ON PURPOSE
-- ═════════════════════════════════════════════════════════════════════════════
-- • No link to a user, product, or SKU. Which of those a profile attaches to is
--   an open decision, and guessing it wrong costs a column that other code
--   starts depending on. The link is added when the answer is known; nothing
--   here has to change to accept it.
-- • No timestamps, no soft-delete trio, no history table. This is a set-once
--   configuration table, not a section of the Archive. Consequence, stated
--   plainly: editing a fee changes it for everything priced afterwards, and
--   there is no record of what it was before.
