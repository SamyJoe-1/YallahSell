-- RESTORE PREVIEW: changes no real data (only fills the helper table restore_old). CATALOG database.
DROP TABLE IF EXISTS restore_old;
CREATE TABLE restore_old (sku_id BIGINT UNSIGNED PRIMARY KEY, old_price DECIMAL(12,2) NOT NULL);

-- 1) Last cost recorded on an order before the wrong update.
INSERT INTO restore_old (sku_id, old_price)
SELECT k.id,
       (SELECT i.unit_cost FROM order_items i
         WHERE i.sku_id = k.id AND i.created_at < '2026-12-20 09:00:00'
         ORDER BY i.created_at DESC, i.id DESC LIMIT 1)
  FROM product_skus k
 WHERE k.updated_at = '2026-12-20 09:00:36'
   AND EXISTS (SELECT 1 FROM order_items i WHERE i.sku_id = k.id AND i.created_at < '2026-12-20 09:00:00');

-- 2) Never ordered, but old_price is visible in your first dry run screenshot.
INSERT IGNORE INTO restore_old (sku_id, old_price)
SELECT k.id, CASE s.code WHEN 'SA-CD-1CPI1T1-388' THEN 28.00 WHEN 'SA-CD-2ANCAP-315' THEN 11.00
                         WHEN 'SA-CD-2DEM-199' THEN 16.00 WHEN 'SA-CD-2DMBMG-400' THEN 22.00
                         ELSE 91.00 END
  FROM product_skus k JOIN sku_list s ON s.id = k.sku_list_id
 WHERE k.updated_at = '2026-12-20 09:00:36'
   AND s.code IN ('SA-CD-1CPI1T1-388','SA-CD-2ANCAP-315','SA-CD-2DEM-199','SA-CD-2DMBMG-400','SA-CD-2RHECDWSB-915');

SELECT s.code, k.id AS sku_id, k.trader_price AS wrong_now, r.old_price AS will_restore
  FROM product_skus k
  JOIN sku_list s ON s.id = k.sku_list_id
  LEFT JOIN restore_old r ON r.sku_id = k.id
 WHERE k.updated_at = '2026-12-20 09:00:36'
 ORDER BY r.old_price IS NOT NULL, s.code;   -- still missing first
