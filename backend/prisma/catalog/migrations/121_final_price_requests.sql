-- 121_final_price_requests.sql — "Send to Review" for the order FINAL price.
--
-- WHY
--   Only supervisors may change `orders.final_total` directly
--   (`orders.finalTotal.edit`). An agent holding `orders.finalTotal.request`
--   files a REQUEST instead; a supervisor approves or rejects it. Approval goes
--   through the very same OrderItemsService.setFinalTotal path as a direct edit
--   — one rule, one code path.
--
-- SHAPE
--   One row per request. Filing a new request DELETES the order's previous
--   pending/rejected one in the same transaction ("the new one is the king"),
--   so at most one live row exists per order; an approved row stays as history.
--   old_total is frozen at request time (what the customer would have paid).
--
-- INDEXES (hot path = the orders queue, which looks up the page's order ids):
--   idx_fpr_order (order_id, status)  list flag + latest-for-order lookup.
--
-- ▲ RE-RUNNABLE. Apply with `npm run catalog:migrate` — NEVER with --baseline.

CREATE TABLE IF NOT EXISTS `order_final_price_requests` (
  `id`            bigint unsigned NOT NULL AUTO_INCREMENT,
  `order_id`      bigint unsigned NOT NULL,
  `requested_by`  bigint unsigned NOT NULL,
  `old_total`     decimal(12,2) NOT NULL,
  `new_total`     decimal(12,2) NOT NULL,
  `status`        enum('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  `reject_reason` varchar(500) NULL DEFAULT NULL,
  `decided_by`    bigint unsigned NULL DEFAULT NULL,
  `decided_at`    datetime(3) NULL DEFAULT NULL,
  `created_at`    datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  KEY `idx_fpr_order` (`order_id`, `status`),
  CONSTRAINT `fk_fpr_order` FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`) ON DELETE CASCADE,
  CONSTRAINT `ck_fpr_new_nonneg` CHECK (`new_total` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
