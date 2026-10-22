-- 087_store_theme.sql — the merchant store gets a choice of themes.
--
-- A theme is PRESENTATION ONLY: the same layout JSON (084), the same sections,
-- the same products — rendered by a different header, card, section heading,
-- category block and footer. So the seller can switch themes without losing a
-- single banner or row, exactly like a Salla/Shopify theme switch.
--
-- A short key, not a FK to a themes table: themes are code (components + CSS
-- shipped with the storefront), not data a seller can create. The allowed
-- keys live in `landing.store.themes.ts`; an unknown key read back (a theme
-- retired in a later release) falls back to 'classic' instead of 404-ing a
-- live shop.
--
-- No index: read with the store row by its unique slug, never filtered on.
ALTER TABLE `merchant_stores`
  ADD COLUMN `theme` VARCHAR(16) NOT NULL DEFAULT 'classic' AFTER `brand_color`;
