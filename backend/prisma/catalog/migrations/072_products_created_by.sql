-- 072_products_created_by.sql — remember WHO created each product.
--
-- Soft reference to users(id), exactly like `deleted_by`: no FK (the Products
-- list resolves names per page in one batched lookup; an FK would only add a
-- lock on every product insert). Nullable — a row with no known creator reads
-- as a dash, never as a guess.
--
-- Written once by AdminProductService.save() on CREATE; edits never touch it.
-- No index: it is only ever read for the ≤ perPage rows already selected.
--
-- Backfill: every product created through the admin form already emitted a
-- `product.created` activity row carrying the actor. One-off, cold path; rows
-- whose activity partition was already dropped simply stay NULL.
--
-- NOT re-runnable (plain ADD COLUMN; production is MySQL) — the runner applies it once.

ALTER TABLE `products`
  ADD COLUMN `created_by` BIGINT UNSIGNED NULL AFTER `deleted_batch`;

UPDATE `products` p
  JOIN `activity_log` a
    ON a.`entity_type` = 'product'
   AND a.`action` = 'product.created'
   AND a.`entity_id` = p.`id`
   AND a.`actor_id` IS NOT NULL
   SET p.`created_by` = a.`actor_id`
 WHERE p.`created_by` IS NULL;
