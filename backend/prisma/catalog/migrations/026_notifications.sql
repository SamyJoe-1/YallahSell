-- 026_notifications.sql — the notification system.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- THE ONE DECISION THIS FILE ENCODES: THE AUDIENCE IS NEVER MATERIALISED
-- ═════════════════════════════════════════════════════════════════════════════
--
-- The obvious build is fan-out-on-write: an event happens, we resolve every
-- user allowed to see it, and we write one inbox row each. It is wrong twice.
--
--   COST     A product created for a merchant base of ~400k is 400k rows for
--            one click. Multiply by every product, banner, collection and
--            order and the notification table outgrows `orders` in a month.
--
--   TRUTH    Permissions MOVE. Unassign an agent from an order and their
--            materialised row sits in their inbox forever. Grant somebody
--            `products.view` tomorrow and they see nothing from today. A
--            written-down audience is a snapshot of an access rule, and access
--            rules are not snapshots.
--
-- So the audience is stored as a DESCRIPTOR and resolved at READ time, against
-- the same permission set the guards already read from Redis. Two arms:
--
--   `audience_key`  a permission key. UNBOUNDED audience, zero rows. "Everyone
--                   holding products.view" is one VARCHAR, not 400k inserts.
--
--   notification_targets  explicit user ids. BOUNDED audience, few rows. An
--                   order names its merchant and its agent — two rows, not two
--                   hundred thousand.
--
-- The feed is the OR of the two, which is deliberately the same shape as the
-- order visibility predicate in orders.service.ts:
--
--     audience_key IN (<viewer's permissions>)  OR  targets.user_id = viewer
--
-- An agent assigned tomorrow sees the order's history; unassigned, it leaves
-- their feed. Nothing is backfilled and nothing is cleaned up, because nothing
-- was ever written down.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHERE KAFKA SITS, AND WHERE IT DOES NOT
-- ═════════════════════════════════════════════════════════════════════════════
--
-- These tables are the SOURCE OF TRUTH. The event row is written inside the
-- same transaction as the business change that caused it, so "the order was
-- confirmed but the notification never existed" is unstorable rather than
-- unlikely. Kafka (`notifications.v1`) carries DELIVERY only: each API instance
-- consumes and pushes to the browsers connected to IT over SSE. Losing a Kafka
-- message costs a live toast; the notification is still in the feed on the next
-- open. That is the correct blast radius for a broker, and it is why this does
-- NOT ride `activity.v1` — ActivityService drops events under saturation by
-- design (activity.service.ts, rule B), which is right for an audit line and
-- unacceptable for "your order was delivered".
-- ═════════════════════════════════════════════════════════════════════════════


-- ─────────────────────────────────────────────────────────────────────────────
-- 1. notification_events — ONE row per thing that happened
-- ─────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS `notification_events` (
  `id`            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  -- Stable across the Kafka hop. The SSE consumer dedupes on it, so a
  -- re-delivered message paints the bell once, not twice.
  `event_id`      CHAR(36) NOT NULL,
  -- `section.thing_happened`. The prefix IS the section — the panel's tab
  -- filter is `LIKE 'order.%'`, and the per-user mute list in
  -- notification_prefs stores these verbatim. VARCHAR and not an ENUM for the
  -- same reason ActivityAction is a string union: adding a notification must be
  -- a one-line code change, never a migration.
  `type`          VARCHAR(60) NOT NULL,
  -- ARM 1 — the unbounded audience. A permission key from prisma/permissions.mjs,
  -- or NULL when this event has no permission arm at all (a merchant's own order
  -- update, which reaches him through `notification_targets` and nobody else).
  `audience_key`  VARCHAR(60) NULL DEFAULT NULL,
  -- Scoping WITHIN the permission arm. Non-zero means "…and only if this is
  -- your own row": a wholesale merchant's low-stock alert carries his id here
  -- so `products.stock` holders platform-wide do not receive one alert per
  -- merchant per SKU. 0 = the permission alone decides.
  --
  -- NOT NULL DEFAULT 0, the same NULL-collapse `product_skus`.`owner_key` and
  -- `merchant_key` use, and for a read-path version of the same reason. The
  -- feed's predicate is `audience_owner_id IN (0, :viewer)`, which is one clean
  -- range on the second column of idx_notif_audience. With NULLs it would have
  -- to be `(... IS NULL OR ... = ?)`, and an OR on an indexed column is how a
  -- range scan quietly becomes a table scan once this table is millions of rows.
  `audience_owner_id` BIGINT NOT NULL DEFAULT 0,
  `entity_type`   VARCHAR(40) NOT NULL,
  `entity_id`     VARCHAR(64) NULL DEFAULT NULL,
  -- THE BULK COLLAPSE. A sheet import of 900 orders is ONE row with
  -- `batch_id` set and `item_count` = 900 — never 900 notifications. Same
  -- vocabulary as `deletion_batches`, on purpose: one word for one idea.
  `batch_id`      CHAR(36) NULL DEFAULT NULL,
  `item_count`    INT UNSIGNED NOT NULL DEFAULT 1,
  -- Rendered when the event is created, not at read time. The feed must still
  -- read correctly after the product is renamed or the order is archived —
  -- resolving labels on read makes history change retroactively.
  `title`         VARCHAR(191) NOT NULL,
  `body`          VARCHAR(500) NULL DEFAULT NULL,
  -- Deep-link parameters and the few numbers the row renders. Never queried BY
  -- its contents: a key that needs filtering has earned a column.
  `data_json`     JSON NULL DEFAULT NULL,
  `actor_id`      BIGINT NULL DEFAULT NULL,
  `actor_label`   VARCHAR(120) NULL DEFAULT NULL,
  `created_at`    TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_notif_event_id` (`event_id`),
  -- THE FEED INDEX, arm 1. The query is
  --   WHERE audience_key IN (...) [AND audience_owner_id ...] ORDER BY id DESC
  -- so the permission leads and `id` closes it: a pure index range scan walked
  -- backwards, no filesort, no row lookups until LIMIT has already cut it. This
  -- column is written once and read on every bell open — inserts << selects, so
  -- it earns the index (doctrine §5).
  KEY `idx_notif_audience` (`audience_key`, `audience_owner_id`, `id`),
  -- Retention sweep and the per-section tab filter.
  KEY `idx_notif_type_created` (`type`, `created_at`),
  KEY `idx_notif_created` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ─────────────────────────────────────────────────────────────────────────────
-- 2. notification_targets — ARM 2, the bounded audience
-- ─────────────────────────────────────────────────────────────────────────────
-- Named recipients, and ONLY where the count is small and known: an order's
-- merchant and its assigned agent. This is fan-out-on-WRITE, used deliberately
-- for the one case where the audience is two people rather than a population.
--
-- No FK to `users`: this table must survive a user being hard-purged without
-- taking the event (which other people can still see) down with it. The read
-- path joins on user_id and an orphan row simply matches nobody.
CREATE TABLE IF NOT EXISTS `notification_targets` (
  `event_id`  BIGINT UNSIGNED NOT NULL,
  `user_id`   BIGINT NOT NULL,
  -- (user_id, event_id) and not the reverse: the hot query is "this user's
  -- feed", so the user must lead the key or every bell open scans the table.
  PRIMARY KEY (`user_id`, `event_id`),
  KEY `idx_notif_targets_event` (`event_id`),
  CONSTRAINT `fk_notif_targets_event` FOREIGN KEY (`event_id`)
    REFERENCES `notification_events` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ─────────────────────────────────────────────────────────────────────────────
-- 3. notification_reads — per-user state, written ONLY on interaction
-- ─────────────────────────────────────────────────────────────────────────────
-- The absence of a row means unread. That is the whole design: an event visible
-- to 400k people that nobody opens costs ZERO rows here, and the table only
-- grows with actual human clicks.
--
-- `dismissed_at` is separate from `read_at` because "I have seen this" and "get
-- this off my screen" are different acts, and the unread COUNT must not change
-- when somebody clears a row they had already read.
CREATE TABLE IF NOT EXISTS `notification_reads` (
  `user_id`      BIGINT NOT NULL,
  `event_id`     BIGINT UNSIGNED NOT NULL,
  `read_at`      TIMESTAMP(0) NULL DEFAULT NULL,
  `dismissed_at` TIMESTAMP(0) NULL DEFAULT NULL,
  PRIMARY KEY (`user_id`, `event_id`),
  KEY `idx_notif_reads_event` (`event_id`),
  CONSTRAINT `fk_notif_reads_event` FOREIGN KEY (`event_id`)
    REFERENCES `notification_events` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ─────────────────────────────────────────────────────────────────────────────
-- 4. notification_prefs — the settings gear
-- ─────────────────────────────────────────────────────────────────────────────
-- One row per user who has ever touched the gear. No row = every type this user
-- is ELIGIBLE for is on, which is the correct default and costs nothing to
-- store for the 99% who never open it.
--
-- `muted_types` is a JSON array of `type` values. A DENYLIST and not an
-- allowlist on purpose: a new notification type must reach everybody by
-- default, or shipping one silently delivers it to nobody who ever saved
-- preferences.
--
-- `read_cursor_at` is the "mark all read" watermark. Marking 4,000 unread rows
-- read must not write 4,000 rows — it moves ONE timestamp, and anything older
-- counts as read. notification_reads then only ever holds INDIVIDUAL acts.
CREATE TABLE IF NOT EXISTS `notification_prefs` (
  `user_id`        BIGINT NOT NULL,
  `muted_types`    JSON NULL DEFAULT NULL,
  `read_cursor_at` TIMESTAMP(0) NULL DEFAULT NULL,
  `updated_at`     TIMESTAMP(0) NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ─────────────────────────────────────────────────────────────────────────────
-- 5. product_skus.stock_band — the anti-spam primitive
-- ─────────────────────────────────────────────────────────────────────────────
-- THE PROBLEM. "Notify when stock <= 15" is a COMPARISON, and stock is a number
-- that moves on every single confirmed order. 15 → 14 → 13 → 12 fires four
-- times for one shipment's worth of sales. Nobody reads the fifth one, and the
-- feature is dead within a week.
--
-- THE FIX. Store the BAND the SKU is currently in, and notify only when the
-- band CHANGES. The band is state; the stock is a reading.
--
--     ok        > 30
--     low       16..30
--     critical   1..15
--     out        0
--
-- 31 → 30 fires `low` once. 30 → 29 → 22 → 16 fires NOTHING — the band never
-- moved. 16 → 15 fires `critical`. Restock to 40 sets `ok` SILENTLY (no
-- notification: a restock is something you did on purpose and already know
-- about) and thereby RE-ARMS the alert, so the next slide to 15 fires again.
-- That re-arming is free, and it is the entire reason this is a stored column
-- rather than a comparison in application code.
--
-- CONCURRENCY. The band is flipped inside the order transaction, AFTER the
-- atomic conditional decrement in OrderApplyService.applyStock has already
-- taken an exclusive row lock on this SKU. Two orders crossing the boundary in
-- the same millisecond therefore serialise: the first moves the band and emits,
-- the second reads the moved band and emits nothing. No duplicate alert, and no
-- extra lock — the one already held does the work.
--
-- BACKFILL. Existing rows are stamped from their current stock, so the very
-- first movement after this migration compares against a true band rather than
-- firing a spurious alert for a level the SKU has been sitting at for months.
SET @band_col_exists := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'product_skus'
    AND COLUMN_NAME = 'stock_band'
);
SET @add_band_col := IF(@band_col_exists = 0,
  'ALTER TABLE `product_skus` ADD COLUMN `stock_band` ENUM(''out'',''critical'',''low'',''ok'') NOT NULL DEFAULT ''ok'' AFTER `virtual_stock`',
  'DO 0'
);
PREPARE stmt FROM @add_band_col;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Stamp the truth onto rows that predate the column. Runs on every apply and is
-- idempotent, but the WHERE keeps it from touching rows already correct — this
-- table is millions of rows and a blind full-table UPDATE is a lock event.
UPDATE `product_skus`
   SET `stock_band` = CASE
         WHEN `stock` = 0  THEN 'out'
         WHEN `stock` <= 15 THEN 'critical'
         WHEN `stock` <= 30 THEN 'low'
         ELSE 'ok'
       END
 WHERE `stock_band` <> CASE
         WHEN `stock` = 0  THEN 'out'
         WHEN `stock` <= 15 THEN 'critical'
         WHEN `stock` <= 30 THEN 'low'
         ELSE 'ok'
       END;
