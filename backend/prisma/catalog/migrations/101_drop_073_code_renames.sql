-- 101 — drop `_073_code_renames`. It was a one-time audit log written by 073
-- (old_code -> new_code for SKU codes that collided when `sku_list` was
-- introduced). Nothing in the app reads it and 073 has already run everywhere,
-- so it is dead weight. Re-runnable (IF EXISTS).
DROP TABLE IF EXISTS `_073_code_renames`;
