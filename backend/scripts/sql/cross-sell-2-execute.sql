-- CROSS-SELL 2/2: EXECUTE. Run cross-sell-1-dryrun.sql first, with the same JSON.
-- Catalog DB, MySQL 8+. Run the whole file at once. Drop-shipping SKUs only.
-- For each SKU: Opened is switched to Selective, then its links are added.
-- Links it already has are kept with their price. Safe to run twice.
-- Afterwards flush the cache group "pricing.sellPicker" and "catalog", or the
-- order picker can show the old list for up to 6 hours.
-- As shipped it runs for ALL SKUs in the JSON. For some only: 'LIST' + @only_skus.

-- 1) THE CLEAN JSON (same as cross-sell-clean.json): one entry per SKU,
--    with the product ids to cross-sell beside it.
SET @cross_json = '[
  {"sku": "KW-AS-LABBEDP-471", "cross_sell": [788, 995, 996]},
  {"sku": "KW-AS-LABEDPFM-841", "cross_sell": [788, 789]},
  {"sku": "SA-17-IA-85", "cross_sell": [714, 740, 856]},
  {"sku": "SA-17-KC-791", "cross_sell": [759, 1032, 1064, 1072, 1090]},
  {"sku": "SA-17-PR-80", "cross_sell": [678, 919, 1092, 1118]},
  {"sku": "SA-17-VG-121", "cross_sell": [86, 654, 960]},
  {"sku": "SA-A-17-SF-821", "cross_sell": [778, 852, 925, 1065]},
  {"sku": "SA-A-CBSC-53588", "cross_sell": [107, 641, 764, 785, 801]},
  {"sku": "SA-A-SC-1776", "cross_sell": [709, 778, 852, 925, 1065]},
  {"sku": "SA-ASDW-395", "cross_sell": [714, 856, 1092]},
  {"sku": "SA-CD-1AVSMD-365", "cross_sell": [801, 926, 936]},
  {"sku": "SA-CD-1RFCSVPH-328", "cross_sell": [642, 694, 848, 909, 1116]},
  {"sku": "SA-CD-2RFHRFW-123", "cross_sell": [830, 846, 946, 1064, 1090]},
  {"sku": "SA-CD-4ARSC-297", "cross_sell": [83, 85, 86]},
  {"sku": "SA-CD-5HFLMTS-256", "cross_sell": [701, 902, 954]},
  {"sku": "SA-CD-AKPTSWSL-242", "cross_sell": [86, 917, 918, 932]},
  {"sku": "SA-CD-AMPPCSWAP-970", "cross_sell": [662, 860, 1046]},
  {"sku": "SA-CD-AOBSC-932", "cross_sell": [722, 748, 850, 918]},
  {"sku": "SA-CD-BHPSH-896", "cross_sell": [903, 918, 932]},
  {"sku": "SA-CD-BRCVMW6LL-191", "cross_sell": [848, 1030, 1116]},
  {"sku": "SA-CD-C5ESS-623", "cross_sell": [794, 815, 917]},
  {"sku": "SA-CD-CHAMB-879", "cross_sell": [682, 1064, 1090]},
  {"sku": "SA-CD-CPRCK-760", "cross_sell": [642, 716, 905, 955, 1030, 1116]},
  {"sku": "SA-CD-CTBBTG-352", "cross_sell": [662, 749, 860]},
  {"sku": "SA-CD-DRKCHM-117", "cross_sell": [684, 896, 923]},
  {"sku": "SA-CD-EEAFHRP-145", "cross_sell": [822, 830, 1064, 1114]},
  {"sku": "SA-CD-EEFMCM-544", "cross_sell": [759, 864, 948]},
  {"sku": "SA-CD-EHHSB-704", "cross_sell": [840, 891, 896]},
  {"sku": "SA-CD-ETSRAP-419", "cross_sell": [689, 814, 879]},
  {"sku": "SA-CD-FPPBWLS-477", "cross_sell": [743, 767, 768, 909, 1092]},
  {"sku": "SA-CD-HGIS-293", "cross_sell": [822, 830, 946]},
  {"sku": "SA-CD-KSIEPM-373", "cross_sell": [654, 714, 860]},
  {"sku": "SA-CD-LRTWK-311", "cross_sell": [814, 879, 897]},
  {"sku": "SA-CD-MACSB-211", "cross_sell": [907, 1069, 1092]},
  {"sku": "SA-CD-MCHEFB-469", "cross_sell": [715, 846, 946]},
  {"sku": "SA-CD-MPBWBC-745", "cross_sell": [743, 887, 909, 1069, 1092]},
  {"sku": "SA-CD-MPESFM-791", "cross_sell": [664, 675, 1064]},
  {"sku": "SA-CD-MRCCW-607", "cross_sell": [662, 733, 860]},
  {"sku": "SA-CD-MTFG-886", "cross_sell": [662, 733, 748, 749, 860]},
  {"sku": "SA-CD-MWFPBWLD-292", "cross_sell": [661, 743, 887, 909, 1069, 1092]},
  {"sku": "SA-CD-NAHNVO-490", "cross_sell": [684, 891, 1116]},
  {"sku": "SA-CD-PHGS-156", "cross_sell": [728, 781, 797]},
  {"sku": "SA-CD-PHGS-236", "cross_sell": [728, 781, 797]},
  {"sku": "SA-CD-RACOJ-991", "cross_sell": [764, 801, 949]},
  {"sku": "SA-CD-RBEBG-959", "cross_sell": [85, 86, 1073]},
  {"sku": "SA-CD-SHWST-341", "cross_sell": [748, 749]},
  {"sku": "SA-CD-SSBS-386", "cross_sell": [785, 802, 959]},
  {"sku": "SA-CD-SSECSG-402", "cross_sell": [764, 801, 949]},
  {"sku": "SA-CD-SWTE2L-269", "cross_sell": [768, 887, 909]},
  {"sku": "SA-CD-VELANRC-712", "cross_sell": [738, 830, 1008]},
  {"sku": "SA-CD-VGRFS-552", "cross_sell": [107, 1064, 1114]},
  {"sku": "SA-CD-WEGVC-432", "cross_sell": [676, 1045, 1116]},
  {"sku": "SA-MG-17-BO-936", "cross_sell": [664, 675, 1068]},
  {"sku": "SA-MG-17-KC-791", "cross_sell": [682, 759, 948, 1032, 1064, 1090]},
  {"sku": "SA-MG-17-PH-966", "cross_sell": [709, 852, 925]},
  {"sku": "SA-MG-17-RS-935", "cross_sell": [669, 758, 775, 799, 943, 945, 1068, 1071]},
  {"sku": "SA-MG-17-SG-941", "cross_sell": [742, 853, 891]},
  {"sku": "SA-MG-CBSC-496", "cross_sell": [106, 107, 108]},
  {"sku": "SA-MG-DP-256", "cross_sell": [664, 856, 1028, 1033, 1064, 1227]},
  {"sku": "SA-MG-EC-324-3L", "cross_sell": [801, 926, 937]},
  {"sku": "SA-MG-ECM-204", "cross_sell": [796, 801, 871]},
  {"sku": "SA-MG-FD-975", "cross_sell": [715, 1037, 1052]},
  {"sku": "SA-MG-M2UW-210", "cross_sell": [642, 767, 1035]},
  {"sku": "SA-MG-MC-465", "cross_sell": [767, 1041, 1092]},
  {"sku": "SA-MG-PEIB-625", "cross_sell": [744, 856, 1040]},
  {"sku": "SA-MG-PWT-236", "cross_sell": [814, 894, 897]},
  {"sku": "SA-MG-TBO-213", "cross_sell": [107, 1072, 1116]},
  {"sku": "SA-MG-TWP-210", "cross_sell": [689, 814, 897]},
  {"sku": "SA-MG-WASITE-487", "cross_sell": [1035, 1092, 1152]},
  {"sku": "SA-SC-1778", "cross_sell": [106, 107, 108]},
  {"sku": "SA-SC-1779", "cross_sell": [108, 641, 1090]},
  {"sku": "SA-SC-1792", "cross_sell": [107, 709, 852, 925]},
  {"sku": "SA-SC-1797", "cross_sell": [778, 852, 925, 1064, 1068]},
  {"sku": "SA-UP-17-1U-944", "cross_sell": [642, 1030, 1148]},
  {"sku": "SA-UP-17-CP-945", "cross_sell": [723, 848, 905]}
]';

-- 2) WHICH SKUs: 'ALL'  = every SKU in the JSON
--                'LIST' = only the SKUs written in @only_skus
SET @run_for   = 'ALL';
SET @only_skus = '[]';   -- example: '["SA-MG-DP-256", "SA-17-PR-80"]'

-- ───────────── nothing to edit below this line ─────────────

DROP TEMPORARY TABLE IF EXISTS tmp_xs_pair;
CREATE TEMPORARY TABLE tmp_xs_pair (
  src VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  tgt INT UNSIGNED NOT NULL,
  PRIMARY KEY (src, tgt)
);
INSERT IGNORE INTO tmp_xs_pair (src, tgt)
SELECT TRIM(j.src), j.tgt
  FROM JSON_TABLE(@cross_json, '$[*]' COLUMNS (
         src VARCHAR(64) PATH '$.sku',
         NESTED PATH '$.cross_sell[*]' COLUMNS (tgt INT UNSIGNED PATH '$')
       )) j
 WHERE j.src IS NOT NULL AND j.tgt IS NOT NULL
   AND (@run_for = 'ALL'
        OR (@run_for = 'LIST' AND JSON_CONTAINS(@only_skus, JSON_QUOTE(TRIM(j.src)))));

-- One row per (drop-shipping source SKU, drop-shipping SKU of the wanted product in
-- the same country), with what will happen to it. A product with sizes gives one row each.
-- Price = the target's saved up-sell price, else cost + auto uplift; never below
-- the minimum (cost + merchant profit + system fee). Same rules as the dashboard.
DROP TEMPORARY TABLE IF EXISTS tmp_xs_plan;
CREATE TEMPORARY TABLE tmp_xs_plan (
  source_code VARCHAR(64) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
  source_id   BIGINT UNSIGNED NOT NULL,
  source_mode VARCHAR(16) NOT NULL,
  country_id  INT UNSIGNED NOT NULL,
  target_product_id INT UNSIGNED NOT NULL,
  target_id   BIGINT UNSIGNED NULL,
  price       DECIMAL(12,2) NULL,
  result      VARCHAR(60) NOT NULL,
  KEY (source_id), KEY (source_code)
);
INSERT INTO tmp_xs_plan
SELECT sl.code, s.id, s.cross_sell_mode, s.country_id, p.tgt, t.id,
       IF(e.active = 1 AND e.deleted_at IS NULL, e.unit_price,
          GREATEST(COALESCE(sp.up_sell_price, t.trader_price + m.auto_uplift),
                   t.trader_price + m.merchant_profit + m.system_fee)),
       CASE
         WHEN tp.id IS NULL                                   THEN 'SKIP: product does not exist'
         WHEN tp.id = s.product_id                            THEN 'SKIP: same product'
         WHEN t.id IS NULL                                    THEN 'SKIP: no drop-shipping SKU in this country'
         WHEN t.active = 0                                    THEN 'SKIP: SKU is inactive'
         WHEN e.active = 1 AND e.deleted_at IS NULL           THEN 'ALREADY LINKED'
         WHEN t.trader_price IS NULL                          THEN 'SKIP: SKU has no product price'
         WHEN m.merchant_profit IS NULL OR m.system_fee IS NULL
           OR COALESCE(sp.up_sell_price, m.auto_uplift) IS NULL THEN 'SKIP: country has no margin profile'
         ELSE 'ADD'
       END
  FROM tmp_xs_pair p
  JOIN sku_list sl      ON sl.code = p.src
  JOIN product_skus s   ON s.sku_list_id = sl.id AND s.sale_type = 'dropshipping'
                       AND s.merchant_key = 0 AND s.deleted_at IS NULL
  JOIN products spr     ON spr.id = s.product_id AND spr.deleted_at IS NULL
  LEFT JOIN products tp     ON tp.id = p.tgt AND tp.deleted_at IS NULL
  LEFT JOIN product_skus t  ON t.product_id = tp.id AND t.country_id = s.country_id
                           AND t.sale_type = 'dropshipping' AND t.merchant_key = 0
                           AND t.deleted_at IS NULL AND tp.is_dropshipping = 1
  LEFT JOIN product_sell_prices sp ON sp.merchant_key = 0 AND sp.sku_id = t.id
                                  AND sp.active = 1 AND sp.deleted_at IS NULL
  LEFT JOIN margin_profiles m ON m.country_id = s.country_id
                             AND m.merchant_key = 0 AND m.agency_key = 0
  LEFT JOIN sku_cross_sells e ON e.merchant_key = 0 AND e.source_sku_id = s.id
                             AND e.target_sku_id = t.id;

START TRANSACTION;

UPDATE product_skus s
  JOIN (SELECT DISTINCT source_id FROM tmp_xs_plan) p ON p.source_id = s.id
   SET s.cross_sell_mode = 'selective'
 WHERE s.cross_sell_mode = 'opened';
SET @modes_changed = ROW_COUNT();

INSERT INTO sku_cross_sells
       (source_sku_id, target_sku_id, merchant_id, merchant_key, country_id, unit_price, active)
SELECT source_id, target_id, NULL, 0, country_id, price, 1
  FROM tmp_xs_plan
 WHERE result = 'ADD'
ON DUPLICATE KEY UPDATE   -- the link existed but was switched off or deleted
  unit_price = VALUES(unit_price), active = 1,
  deleted_at = NULL, deleted_by = NULL, deleted_batch = NULL;

COMMIT;

-- Read back from the real table: still_missing and still_opened must both be 0.
SELECT @run_for AS run_for,
       COUNT(DISTINCT p.source_id) AS skus_done,
       @modes_changed AS opened_disabled,
       COALESCE(SUM(p.result = 'ADD'), 0) AS links_added,
       COALESCE(SUM(p.result = 'ALREADY LINKED'), 0) AS already_linked,
       COALESCE(SUM(p.result NOT LIKE 'SKIP%' AND e.id IS NULL), 0) AS still_missing,
       COUNT(DISTINCT IF(s.cross_sell_mode = 'opened', s.id, NULL)) AS still_opened
  FROM tmp_xs_plan p
  JOIN product_skus s ON s.id = p.source_id
  LEFT JOIN sku_cross_sells e ON e.merchant_key = 0 AND e.source_sku_id = p.source_id
                             AND e.target_sku_id = p.target_id
                             AND e.active = 1 AND e.deleted_at IS NULL;
