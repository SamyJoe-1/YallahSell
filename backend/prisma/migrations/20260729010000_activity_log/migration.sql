-- Auth database (clickshare-v2) — ONE activity table for the entire dashboard.
--
-- Not one table per section. Countries, Products, SKUs, Users, Roles, Archive
-- and everything added later all write rows here, distinguished by
-- `entity_type` + `action`. A table per section would mean a new migration for
-- every feature, N queries to render one "recent activity" feed, and no way to
-- ask "what did this user do today" without a UNION across N tables that grows
-- every sprint.
--
-- ─────────────────────────────────────────────────────────────────────────────
-- SIZED FOR: ~402k dashboard users on a small VPS.
-- ─────────────────────────────────────────────────────────────────────────────
-- That combination — high write volume, modest hardware — drives three choices
-- that would all be over-engineering at nine users and are survival at 402k:
--
-- 1. PARTITIONED BY MONTH.
--    This becomes the largest table in the system. Retention therefore has to
--    be `ALTER TABLE ... DROP PARTITION`, which is a near-instant metadata
--    operation. The alternative every project reaches for first —
--    `DELETE FROM activity_log WHERE occurred_at < ?` — locks millions of rows,
--    bloats the undo log and saturates the disk of exactly the small VPS this
--    is running on. That is the classic midnight cron that takes production
--    down, and partitioning is how it is designed out rather than tuned later.
--
--    MySQL requires every UNIQUE key to contain the partitioning column, so the
--    PK is (id, occurred_at). Consequence: `event_id` gets NO unique index here.
--    Consumer-side dedupe is a Redis SET NX instead — which is the right place
--    anyway, since it rejects the duplicate BEFORE the write rather than making
--    the database absorb and reject it.
--
-- 2. NARROW, DENORMALIZED ROWS.
--    `actor_label` and `entity_label` are captured at write time instead of
--    joined at read time. Two reasons: the timeline must still read correctly
--    after the actor or the entity is archived (see 008_soft_delete.sql), and a
--    feed of 50 rows must not become 50 lookups across two databases. An audit
--    row is a statement about a moment; resolving it later against mutable rows
--    would make history change retroactively.
--
-- 3. EXACTLY TWO INDEXES.
--    Every index is a tax on the write path, and this table is write-heavy by
--    definition. Only the two questions actually asked get one; anything else
--    is answered by adding a partition-pruned scan, not another index.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS `activity_log` (
  `id`           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,

  -- Producer-generated UUID. Carries the event across the buffer, the broker
  -- and the consumer so a retry after a partial batch is detectable. Deduped in
  -- Redis, not by a constraint here — see note 1 above.
  `event_id`     CHAR(36)        NOT NULL,

  -- When the ACTION happened, not when the row landed. Under Kafka these differ
  -- by the broker lag, and an audit trail that timestamps its own write instead
  -- of the event would misreport every incident it exists to explain.
  -- Millisecond precision: bulk-inserted batches share a second, and ordering
  -- within a batch has to survive.
  --
  -- DATETIME, not TIMESTAMP, for two independent reasons. MySQL forbids
  -- partitioning an expression over a TIMESTAMP column at all, because TIMESTAMP
  -- is stored as UTC and rendered through the session timezone — the value is
  -- not stable enough to place a row in a partition. That same instability is
  -- why an audit trail should not use it regardless: changing the server's
  -- timezone would silently reinterpret every historical row. DATETIME stores
  -- exactly what was written.
  `occurred_at`  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

  -- NULL = the system acted (cron, consumer, migration), which is a real and
  -- distinct answer from "we don't know who".
  `actor_id`     BIGINT          NULL,
  `actor_label`  VARCHAR(191)    NULL,

  -- Dotted verb: 'product.status_changed', 'country.archived', 'role.updated'.
  -- The section is the prefix, so one LIKE 'product.%' filters a whole section
  -- without a second column to keep in sync.
  `action`       VARCHAR(60)     NOT NULL,

  -- Matches the EntityKey union in soft-delete/cascade-plan.ts so archive and
  -- activity speak about the same things by the same names.
  `entity_type`  VARCHAR(40)     NOT NULL,
  -- VARCHAR, not BIGINT: ids across these tables are INT, BIGINT and composite.
  -- One column that holds all of them beats three nullable typed columns.
  `entity_id`    VARCHAR(64)     NULL,
  `entity_label` VARCHAR(255)    NULL,

  -- Pre-rendered, human-readable. The feed renders this directly; it never
  -- reconstructs a sentence from `diff_json` at read time.
  `summary`      VARCHAR(255)    NULL,

  -- Changed fields only, {field: [before, after]}. TEXT rather than JSON: this
  -- is written on every mutation and never queried BY its contents, so the
  -- validation and storage overhead of a native JSON column buys nothing.
  -- Truncated by the producer — an audit row must not be able to carry a
  -- megabyte payload into a batch insert.
  `diff_json`    TEXT            NULL,

  `ip`           VARCHAR(45)     NULL,
  -- Ties an action to its request in the perf/app logs — one id joins the audit
  -- trail to the timing and error trail during an incident.
  `request_id`   CHAR(36)        NULL,

  PRIMARY KEY (`id`, `occurred_at`),

  -- Q1: "show me this product's history" — the entity timeline behind every
  -- view page, including the product approval trail. One range scan, already
  -- ordered, partition-pruned when the UI asks for a window.
  KEY `idx_activity_entity` (`entity_type`, `entity_id`, `occurred_at`),

  -- Q2: "what has this person been doing" — user audit and the global feed
  -- (actor_id IS NULL scans the same index prefix).
  KEY `idx_activity_actor` (`actor_id`, `occurred_at`)

  -- Deliberately NO index on `action` alone. It is low-cardinality and always
  -- asked alongside an entity or an actor, so it rides the two indexes above as
  -- a residual filter and costs the write path nothing.
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
-- No FK on actor_id. A FK here would make every audit insert take a shared lock
-- on `users`, on the hottest write path in the system, to protect a label that
-- is already denormalized above. It would also make deleting a user require
-- rewriting their history, which is the opposite of what an audit log is for.
-- RANGE COLUMNS over the bare column rather than RANGE over TO_DAYS(): no
-- function to evaluate per row, and the boundaries read as the dates they are.
PARTITION BY RANGE COLUMNS(`occurred_at`) (
  PARTITION p2026_07 VALUES LESS THAN ('2026-08-01 00:00:00.000'),
  PARTITION p2026_08 VALUES LESS THAN ('2026-09-01 00:00:00.000'),
  PARTITION p2026_09 VALUES LESS THAN ('2026-10-01 00:00:00.000'),
  PARTITION p2026_10 VALUES LESS THAN ('2026-11-01 00:00:00.000'),
  PARTITION p2026_11 VALUES LESS THAN ('2026-12-01 00:00:00.000'),
  PARTITION p2026_12 VALUES LESS THAN ('2027-01-01 00:00:00.000'),
  -- Catch-all so writes never fail once the named partitions run out. A row
  -- landing here is not an error, it is the signal that the monthly maintenance
  -- job (which SPLITs this partition forward) has stopped running.
  PARTITION p_future VALUES LESS THAN MAXVALUE
);
