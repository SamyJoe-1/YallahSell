-- 095_order_stage_timestamps.sql — the stage clocks Operation Performance reads.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHY
-- ═════════════════════════════════════════════════════════════════════════════
--   The Operation Performance page (`/operation-performance`) reports how long
--   each leg of an order took: call-centre handling, warehouse processing,
--   delivery, payment. `orders` already stamps the OUTCOMES (confirmed_at,
--   delivered_at, cancelled_at, returned_at) but not the moments in between,
--   and a duration needs both ends:
--
--     handled_at       first move OUT of `pending` — the call centre started.
--     wfd_at           entry to `wfd` — the order reached logistics.
--     ship_handled_at  first logistics move after `wfd` (a dispatch-stage
--                      advance, or leaving `wfd`) — logistics started.
--     dip_at           entry to `dip` — handed to the courier.
--     paid_at          `payment` flipped to `paid` (080/094 Set as paid).
--
--   The full transition history already lives in `activity_log`, but replaying
--   it per order on every report read is a scan of the audit table per page
--   view. These are columns for the same reason 028/050 were: the aggregate
--   becomes arithmetic on the row it is already reading.
--
-- WRITE PATH (all in OrderMutationsService / OrderApplyService):
--   • moveStatus(): handled_at on the first exit from pending (COALESCE-style,
--     only when NULL); wfd_at / dip_at on entry; ship_handled_at on leaving wfd.
--   • advanceDispatchStage(): ship_handled_at when still NULL.
--   • markPaid(): paid_at.
--   • Back-to-pending and Reset clear them with the other milestone columns —
--     a reset order starts its clocks over, exactly like confirmed_at. A
--     logistic Reset lands at `wfd`, so it re-stamps wfd_at = now.
--
-- NO INDEX: these are only ever read inside a window already narrowed by
--   idx_orders_report; nothing filters on them alone.
--
-- BACKFILL from activity_log, honouring resets: only events AFTER the order's
--   last Reset / Back-to-pending count. activity_log.occurred_at is written on
--   a different clock than the orders columns on some hosts (local server sees
--   a +3h skew from the old adapter timezone bug — see prisma-mariadb-timezone
--   memory), so the skew is MEASURED from rows where both sides recorded the
--   same moment (delivered/confirmed/cancelled), rounded to 15 min, and
--   applied. On a host with no skew it measures 0.
--
-- Re-runnable: guarded ADD COLUMNs, backfill only fills NULLs.
-- ═════════════════════════════════════════════════════════════════════════════


-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Columns
-- ─────────────────────────────────────────────────────────────────────────────
SET @col := (SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'handled_at');
SET @sql := IF(@col = 0,
  'ALTER TABLE `orders`
     ADD COLUMN `handled_at`      TIMESTAMP NULL DEFAULT NULL AFTER `confirmed_at`,
     ADD COLUMN `wfd_at`          TIMESTAMP NULL DEFAULT NULL AFTER `handled_at`,
     ADD COLUMN `ship_handled_at` TIMESTAMP NULL DEFAULT NULL AFTER `wfd_at`,
     ADD COLUMN `dip_at`          TIMESTAMP NULL DEFAULT NULL AFTER `ship_handled_at`,
     ADD COLUMN `paid_at`         TIMESTAMP NULL DEFAULT NULL AFTER `returned_at`',
  'DO 0');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;


-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Backfill — events since the last reset, per order
-- ─────────────────────────────────────────────────────────────────────────────
DROP TEMPORARY TABLE IF EXISTS `_op_ev`;
CREATE TEMPORARY TABLE `_op_ev` (
  `oid` BIGINT UNSIGNED NOT NULL,
  `action` VARCHAR(64) NOT NULL,
  `at` DATETIME(3) NOT NULL,
  `s_from` VARCHAR(16) NULL,
  `s_to` VARCHAR(16) NULL,
  KEY (`oid`, `at`)
) ENGINE = InnoDB
AS SELECT CAST(a.entity_id AS UNSIGNED) AS oid,
          a.action,
          a.occurred_at AS at,
          JSON_UNQUOTE(JSON_EXTRACT(a.diff_json, '$.status[0]')) AS s_from,
          JSON_UNQUOTE(JSON_EXTRACT(a.diff_json, '$.status[1]')) AS s_to
     FROM activity_log a
    WHERE a.entity_type = 'order'
      AND a.action IN ('order.status_changed', 'order.reset', 'order.dispatch_changed', 'order.paid')
      AND a.diff_json IS NOT NULL AND JSON_VALID(a.diff_json);

-- Clock skew between activity_log and orders, measured, 15-minute rounded.
SET @skew := COALESCE((
  SELECT ROUND(AVG(TIMESTAMPDIFF(SECOND, e.at,
           CASE e.s_to WHEN 'delivered' THEN o.delivered_at
                       WHEN 'confirmed' THEN o.confirmed_at
                       ELSE o.cancelled_at END)) / 900) * 900
    FROM `_op_ev` e
    JOIN `orders` o ON o.id = e.oid
   WHERE e.action = 'order.status_changed'
     AND ((e.s_to = 'delivered' AND o.delivered_at IS NOT NULL)
       OR (e.s_to = 'confirmed' AND o.confirmed_at IS NOT NULL)
       OR (e.s_to = 'cancelled' AND o.cancelled_at IS NOT NULL))
     AND ABS(TIMESTAMPDIFF(SECOND, e.at,
           CASE e.s_to WHEN 'delivered' THEN o.delivered_at
                       WHEN 'confirmed' THEN o.confirmed_at
                       ELSE o.cancelled_at END)) < 86400
), 0);

-- 2a. REPAIR a wrongly stamped `created_at`.
--     A restore/import script stamped whole batches of orders with ONE shared
--     creation time (e.g. 22 orders at the same second, weeks AFTER they were
--     confirmed or even delivered). The truth is still in the log: the order's
--     own `order.created` event. Repaired ONLY when ALL hold, so a normal order
--     is never touched:
--       • ten or more orders share that exact created_at (a batch stamp), and
--       • the order has an `order.created` / `order.imported` event, and
--       • that event is more than an hour EARLIER than the stored created_at.
--     The old value is kept in extra_json.created_at_before_095 — reversible.
--     Without this, every duration measured from creation reads 0s for them.
UPDATE `orders` o
  JOIN (SELECT CAST(entity_id AS UNSIGNED) AS oid, MAX(occurred_at) AS at
          FROM activity_log
         WHERE entity_type = 'order' AND action IN ('order.created', 'order.imported')
         GROUP BY entity_id) c ON c.oid = o.id
  JOIN (SELECT created_at AS ts FROM `orders` GROUP BY created_at HAVING COUNT(*) >= 10) b
    ON b.ts = o.created_at
   SET o.updated_at = o.updated_at,
       o.extra_json = JSON_SET(COALESCE(o.extra_json, JSON_OBJECT()), '$.created_at_before_095',
                               DATE_FORMAT(o.created_at, '%Y-%m-%d %H:%i:%s')),
       o.created_at = c.at + INTERVAL @skew SECOND
 WHERE c.at + INTERVAL @skew SECOND < o.created_at - INTERVAL 1 HOUR;

DROP TEMPORARY TABLE IF EXISTS `_op_since`;
CREATE TEMPORARY TABLE `_op_since` (PRIMARY KEY (`oid`)) ENGINE = InnoDB
AS SELECT oid, MAX(at) AS since
     FROM `_op_ev`
    WHERE action = 'order.reset'
       OR (action = 'order.status_changed' AND s_to = 'pending')
    GROUP BY oid;

DROP TEMPORARY TABLE IF EXISTS `_op_stamp`;
CREATE TEMPORARY TABLE `_op_stamp` (PRIMARY KEY (`oid`)) ENGINE = InnoDB
AS SELECT e.oid,
          MIN(CASE WHEN e.action = 'order.status_changed' AND e.s_from = 'pending' THEN e.at END) AS handled,
          MAX(CASE WHEN (e.action = 'order.status_changed' OR e.action = 'order.reset') AND e.s_to = 'wfd' THEN e.at END) AS wfd,
          MIN(CASE WHEN e.action = 'order.dispatch_changed'
                     OR (e.action = 'order.status_changed' AND e.s_from = 'wfd') THEN e.at END) AS ship_handled,
          MAX(CASE WHEN e.action = 'order.status_changed' AND e.s_to = 'dip' THEN e.at END) AS dip,
          MAX(CASE WHEN e.action = 'order.paid' THEN e.at END) AS paid
     FROM `_op_ev` e
     JOIN `orders` oo ON oo.id = e.oid
     LEFT JOIN `_op_since` s ON s.oid = e.oid
    -- An id can be reused after a hard delete + re-seed; an event older than the
    -- row it now points at belongs to the previous order with that id.
    WHERE e.at + INTERVAL @skew SECOND >= oo.created_at - INTERVAL 5 SECOND
      AND (s.since IS NULL OR e.at >= s.since)
    GROUP BY e.oid;

-- `updated_at` is ON UPDATE CURRENT_TIMESTAMP: without pinning it to itself,
-- a backfill would stamp every order as "modified just now" — breaking the
-- Modification date filter and the Open orders table's newest-first order.
UPDATE `orders` o
  JOIN `_op_stamp` t ON t.oid = o.id
   SET o.updated_at      = o.updated_at,
       o.handled_at      = COALESCE(o.handled_at,
                             IF(o.status <> 'pending', t.handled + INTERVAL @skew SECOND, NULL)),
       o.wfd_at          = COALESCE(o.wfd_at,
                             IF(o.status IN ('wfd','dip','delivered','returned','cancelled'), t.wfd + INTERVAL @skew SECOND, NULL)),
       o.ship_handled_at = COALESCE(o.ship_handled_at,
                             IF(t.wfd IS NOT NULL AND t.ship_handled >= t.wfd, t.ship_handled + INTERVAL @skew SECOND, NULL)),
       o.dip_at          = COALESCE(o.dip_at,
                             IF(o.status IN ('dip','delivered','returned','cancelled'), t.dip + INTERVAL @skew SECOND, NULL)),
       o.paid_at         = COALESCE(o.paid_at,
                             IF(o.payment IN ('paid','refunded'), t.paid + INTERVAL @skew SECOND, NULL));

DROP TEMPORARY TABLE IF EXISTS `_op_stamp`;
DROP TEMPORARY TABLE IF EXISTS `_op_since`;
DROP TEMPORARY TABLE IF EXISTS `_op_ev`;


-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Fallback for orders with NO activity_log history (seeded / imported /
--    audit rows lost). Derived from the milestone columns the order already
--    has, only into slots still NULL — a measured value is never overwritten.
--
--    APPROXIMATIONS, deliberately: with no first-touch event the call-centre
--    verdict moment stands in for it (handling reads ~0s), and the order's
--    entry to WFD/DIP is taken as its confirmation (created, for logistic —
--    born past the call centre). Better a visible estimate than a dash on a
--    delivered order; real traffic stamps the exact moments from now on.
-- ─────────────────────────────────────────────────────────────────────────────
UPDATE `orders` o
   SET o.updated_at      = o.updated_at,
       o.handled_at      = COALESCE(o.handled_at,
                             IF(o.status = 'pending', NULL,
                                COALESCE(o.confirmed_at, o.cancelled_at,
                                         IF(o.type = 'logistic', o.created_at, COALESCE(o.closed_at, o.created_at))))),
       o.wfd_at          = COALESCE(o.wfd_at,
                             IF(o.type <> 'call_center' AND o.status IN ('wfd','dip','delivered','returned'),
                                IF(o.type = 'logistic', o.created_at, COALESCE(o.confirmed_at, o.created_at)), NULL)),
       o.ship_handled_at = COALESCE(o.ship_handled_at,
                             IF(o.type <> 'call_center' AND o.status IN ('dip','delivered','returned'),
                                IF(o.type = 'logistic', o.created_at, COALESCE(o.confirmed_at, o.created_at)), NULL)),
       o.dip_at          = COALESCE(o.dip_at,
                             IF(o.type <> 'call_center' AND o.status IN ('dip','delivered','returned'),
                                IF(o.type = 'logistic', o.created_at, COALESCE(o.confirmed_at, o.created_at)), NULL))
 WHERE o.handled_at IS NULL OR o.wfd_at IS NULL OR o.ship_handled_at IS NULL OR o.dip_at IS NULL;
