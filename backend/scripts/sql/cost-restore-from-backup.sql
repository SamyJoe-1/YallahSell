-- Fills restore_old from the backup loaded in database restore_bak. Changes no real data.
CREATE TABLE IF NOT EXISTS restore_old (sku_id BIGINT UNSIGNED PRIMARY KEY, old_price DECIMAL(12,2) NOT NULL);

-- The backup value wins over the order-history value.
INSERT INTO restore_old (sku_id, old_price)
SELECT k.id, b.trader_price
  FROM product_skus k
  JOIN restore_bak.product_skus b ON b.id = k.id
 WHERE (k.updated_at = '2026-12-20 09:00:36' OR k.id IN (SELECT x.sku_id FROM (SELECT sku_id FROM restore_old) x))
   AND b.trader_price IS NOT NULL
ON DUPLICATE KEY UPDATE old_price = VALUES(old_price);

SELECT s.code, k.id AS sku_id, k.trader_price AS live_now, r.old_price AS will_restore, b.updated_at AS backup_row_updated
  FROM restore_old r
  JOIN product_skus k ON k.id = r.sku_id
  JOIN sku_list s ON s.id = k.sku_list_id
  LEFT JOIN restore_bak.product_skus b ON b.id = k.id
 ORDER BY b.updated_at DESC, s.code;
