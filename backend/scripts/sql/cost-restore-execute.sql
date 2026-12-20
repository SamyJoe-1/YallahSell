-- RESTORE EXECUTE: run after cost-restore-preview.sql. Restores only rows that have a value in restore_old
-- and are still untouched since the wrong update. CATALOG database.
START TRANSACTION;

DROP TEMPORARY TABLE IF EXISTS aff;
CREATE TEMPORARY TABLE aff AS
  SELECT DISTINCT k.product_id, k.country_id
    FROM product_skus k JOIN restore_old r ON r.sku_id = k.id
   WHERE k.sale_type = 'dropshipping';

UPDATE product_skus k JOIN restore_old r ON r.sku_id = k.id
   SET k.trader_price = r.old_price, k.updated_at = CURRENT_TIMESTAMP
 WHERE k.updated_at >= '2026-12-20 09:00:36' AND NOT (k.trader_price <=> r.old_price);

SELECT ROW_COUNT() AS skus_restored;

UPDATE product_country_offers o
  JOIN aff a ON a.product_id = o.product_id AND a.country_id = o.country_id
   SET o.min_trader_price = (SELECT MIN(k.trader_price) FROM product_skus k
         WHERE k.product_id = o.product_id AND k.country_id = o.country_id AND k.owner_key = 0
           AND k.sale_type = 'dropshipping' AND k.active = 1 AND k.deleted_at IS NULL),
       o.max_trader_price = (SELECT MAX(k.trader_price) FROM product_skus k
         WHERE k.product_id = o.product_id AND k.country_id = o.country_id AND k.owner_key = 0
           AND k.sale_type = 'dropshipping' AND k.active = 1 AND k.deleted_at IS NULL);

UPDATE products p
  JOIN (SELECT DISTINCT product_id FROM aff) a ON a.product_id = p.id
   SET p.price = (SELECT o.min_trader_price FROM product_country_offers o
         WHERE o.product_id = p.id AND o.active = 1 AND o.deleted_at IS NULL
         ORDER BY o.sort_order, o.country_id LIMIT 1),
       p.compare_at_price = (SELECT o.compare_at_price FROM product_country_offers o
         WHERE o.product_id = p.id AND o.active = 1 AND o.deleted_at IS NULL
         ORDER BY o.sort_order, o.country_id LIMIT 1);

COMMIT;
