-- DRY RUN: changes no real data (only creates the helper table tp). Run on the CATALOG database.

DROP TABLE IF EXISTS tp;
-- Copies the column types/collation of the real tables.
CREATE TABLE tp AS
  SELECT s.code AS sku, c.code AS country, ps.trader_price AS price
    FROM sku_list s, countries c, product_skus ps LIMIT 0;
ALTER TABLE tp ADD PRIMARY KEY (sku, country);

-- >>> YOUR LIST: (sku, country, new price). Country = 'SA', 'AE'... or '' for every country.
--     Do not list one SKU both with '' and with a country.
INSERT INTO tp (sku, country, price) VALUES
  ('SKU-001', '', 100.00),
  ('SKU-002', '', 120.50);
-- <<< END OF LIST (use the same list in both files)

SELECT t.sku, c.code AS country, c.currency_code, ps.product_id, ps.sale_type,
       ps.trader_price AS old_price, t.price AS new_price,
       sp.sell_price, sp.up_sell_price,
       CASE
         WHEN ps.id IS NULL THEN 'NOT FOUND - will be skipped'
         WHEN ps.trader_price <=> t.price THEN 'no change'
         WHEN sp.sell_price < t.price OR sp.up_sell_price < t.price THEN 'UPDATE - selling price will be BELOW cost'
         ELSE 'UPDATE'
       END AS result
  FROM tp t
  LEFT JOIN (sku_list s
        JOIN countries c ON c.id = s.country_id
        JOIN product_skus ps ON ps.sku_list_id = s.id
         AND ps.owner_key = 0 AND ps.merchant_key = 0 AND ps.deleted_at IS NULL)
    ON s.code = t.sku AND (t.country = '' OR t.country = c.code)
  LEFT JOIN product_sell_prices sp
    ON sp.sku_id = ps.id AND sp.merchant_key = 0 AND sp.deleted_at IS NULL
 ORDER BY ps.id IS NOT NULL, result, t.sku, country;   -- NOT FOUND first
