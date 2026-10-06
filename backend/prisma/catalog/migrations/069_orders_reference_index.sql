-- 069_orders_reference_index.sql — the queue search now matches an order by its
-- integration's own number (`orders.reference`, 065). Exact-match lookups
-- (single term and pasted bulk lists) need an index or they scan the table.
--
-- Plain (non-unique): two stores may send the same number. NULLs (in-house
-- orders) are not matched by `=`/`IN`, so they cost the index almost nothing.
-- Guarded so the file re-runs clean.

SET @has_idx := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders'
    AND INDEX_NAME = 'idx_orders_reference'
);
SET @sql := IF(@has_idx = 0,
  'ALTER TABLE `orders` ADD INDEX `idx_orders_reference` (`reference`)', 'DO 0');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;
