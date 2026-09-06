-- 044_sku_free_gift.sql — a per-SKU "Free-Gift" flag, set from the Pricing dialog.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHAT THIS IS
-- ═════════════════════════════════════════════════════════════════════════════
-- `product_skus.is_free_gift` marks one buyable variant as giveaway stock. When
-- an order line lands on a flagged SKU it is added as `order_items.kind =
-- 'free_gift'` — priced 0, its cost snapshotted and charged against the
-- merchant's profit through the EXISTING `orders.free_gift_cost` rollup and
-- `settle()`. Nothing in the settlement path changes here.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHY IT LIVES ON THE SKU, AND WHY THAT IS PER-CHANNEL FOR FREE
-- ═════════════════════════════════════════════════════════════════════════════
-- Drop-shipping and Services are already SEPARATE `product_skus` rows for one
-- combination — different `merchant_key` / `sale_type`, kept apart by
-- `uq_sku_combo`. A boolean on the row is therefore independent per channel by
-- construction: flagging the drop-shipping SKU does not flag the merchant's
-- Services SKU, and vice versa. It is NOT on `product_sell_prices` because that
-- row is created lazily and deleted when a price is cleared — the flag has to
-- outlive a price clear.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- THE OLD POOL STAYS
-- ═════════════════════════════════════════════════════════════════════════════
-- `product_links (type = 'free_gift', source_product_id = NULL)` — the
-- product-level global pool, pinned to `merchant_key = 0` by
-- `ck_plinks_gift_global` — remains a live gift source ALONGSIDE this flag. The
-- order picker offers a product as a gift if it is in that pool OR has a flagged
-- SKU in the order's country + merchant pool. No pool data is migrated.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- NO INDEX (CLAUDE.md §5)
-- ═════════════════════════════════════════════════════════════════════════════
-- The only filtered read is the order picker's free-gift mode: a COLD path
-- (order editor, a handful of hits a day) already scoped by
-- `country_id + merchant_key`, served by `idx_sku_product_country` /
-- `idx_sku_merchant`. A near-zero-selectivity boolean does not earn an index
-- that would tax every SKU write. Every other reader already has the SKU row in
-- hand.


-- ═════════════════════════════════════════════════════════════════════════════
-- product_skus.is_free_gift
-- ═════════════════════════════════════════════════════════════════════════════
-- Guarded through information_schema + PREPARE so the file is safe to re-run in
-- any state (MySQL 8 rejects `ADD COLUMN IF NOT EXISTS`). `ADD COLUMN` with a
-- literal default is instant in MySQL 8 — no table rebuild on a large table.
SET @c := (SELECT COUNT(*) FROM information_schema.columns
            WHERE table_schema = DATABASE() AND table_name = 'product_skus'
              AND column_name = 'is_free_gift');
SET @ddl := IF(@c = 0,
  'ALTER TABLE `product_skus` ADD COLUMN `is_free_gift` TINYINT(1) NOT NULL DEFAULT 0 AFTER `show_price`',
  'DO 0');
PREPARE s FROM @ddl; EXECUTE s; DEALLOCATE PREPARE s;
