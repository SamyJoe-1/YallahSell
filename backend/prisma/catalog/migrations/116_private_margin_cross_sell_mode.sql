-- 116_private_margin_cross_sell_mode.sql
--
-- 1. margin_profiles gains a PUBLIC / PRIVATE split.
--      PUBLIC  (merchant_id NULL) = the drop-shipping policy — the one row per
--                                   country that exists today.
--      PRIVATE (merchant_id = M)  = a Services merchant's own policy, one per
--                                   (country, merchant).
--    merchant_key mirrors the `sku_cross_sells` convention (= COALESCE(merchant_id,0))
--    so the uniqueness can be a plain composite key instead of a functional one.
--
-- 2. product_skus.cross_sell_mode — per-SKU cross-sell mode.
--      selective (default) = hand-picked list in `sku_cross_sells`, price per link.
--      opened              = every same-pool, same-country SKU that resolves a
--                            price is offered beside this one; nothing stored.
--
-- Idempotent: information_schema + PREPARE guards (the runner re-runs a failed
-- file whole and DDL auto-commits).

-- ── 1. margin_profiles ──────────────────────────────────────────────────────
SET @c := (SELECT COUNT(*) FROM information_schema.columns
            WHERE table_schema = DATABASE() AND table_name = 'margin_profiles'
              AND column_name = 'merchant_id');
SET @ddl := IF(@c = 0,
  'ALTER TABLE `margin_profiles`
     ADD COLUMN `merchant_id`  BIGINT DEFAULT NULL AFTER `country_id`,
     ADD COLUMN `merchant_key` BIGINT NOT NULL DEFAULT 0 AFTER `merchant_id`',
  'DO 0');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;

SET @c := (SELECT COUNT(*) FROM information_schema.table_constraints
            WHERE table_schema = DATABASE() AND table_name = 'margin_profiles'
              AND constraint_name = 'ck_margin_merchant' AND constraint_type = 'CHECK');
SET @ddl := IF(@c = 0,
  'ALTER TABLE `margin_profiles`
     ADD CONSTRAINT `ck_margin_merchant` CHECK (`merchant_key` = COALESCE(`merchant_id`, 0))',
  'DO 0');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;

SET @c := (SELECT COUNT(*) FROM information_schema.table_constraints
            WHERE table_schema = DATABASE() AND table_name = 'margin_profiles'
              AND constraint_name = 'fk_margin_merchant' AND constraint_type = 'FOREIGN KEY');
SET @ddl := IF(@c = 0,
  'ALTER TABLE `margin_profiles`
     ADD CONSTRAINT `fk_margin_merchant` FOREIGN KEY (`merchant_id`)
       REFERENCES `users` (`id`) ON DELETE CASCADE',
  'DO 0');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;

-- New composite unique FIRST: its country_id prefix keeps `fk_margin_country`
-- indexed, so the old single-column unique can then be dropped.
SET @c := (SELECT COUNT(*) FROM information_schema.statistics
            WHERE table_schema = DATABASE() AND table_name = 'margin_profiles'
              AND index_name = 'uq_margin_country_merchant');
SET @ddl := IF(@c = 0,
  'ALTER TABLE `margin_profiles`
     ADD UNIQUE KEY `uq_margin_country_merchant` (`country_id`, `merchant_key`)',
  'DO 0');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;

SET @c := (SELECT COUNT(*) FROM information_schema.statistics
            WHERE table_schema = DATABASE() AND table_name = 'margin_profiles'
              AND index_name = 'uq_margin_country');
SET @ddl := IF(@c > 0,
  'ALTER TABLE `margin_profiles` DROP INDEX `uq_margin_country`',
  'DO 0');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;

-- ── 2. product_skus.cross_sell_mode ─────────────────────────────────────────
SET @c := (SELECT COUNT(*) FROM information_schema.columns
            WHERE table_schema = DATABASE() AND table_name = 'product_skus'
              AND column_name = 'cross_sell_mode');
SET @ddl := IF(@c = 0,
  'ALTER TABLE `product_skus`
     ADD COLUMN `cross_sell_mode` ENUM(''selective'',''opened'') NOT NULL DEFAULT ''selective''',
  'DO 0');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
