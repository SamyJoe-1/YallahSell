-- 085_store_hub.sql — the "My Store" hub: store-level tracking and categories.
--
-- `pixels` — the seller's ad pixels for the WHOLE store (`/s/<slug>/*`), same
-- shape and validation as `landing_pages.pixels` (041, `landing.pixels.ts`).
-- Until now the store fired none at all: a seller running ads to his store
-- had no conversion tracking. Landing pages keep their own (an ad for one
-- product may target a different ad account).
--
-- `category_prefs` — ordered `[{ "id": 12, "visible": true }, ...]`: which of
-- the catalogue categories his products fall in show on the store, and in
-- what order. NULL = all, in catalogue order. Categories themselves stay the
-- catalogue's (a product has exactly one); the seller curates, he does not
-- re-classify — re-classifying would let two sellers file one product under
-- two different trees in the platform's own catalogue.
--
-- JSON for the same reason as `layout` (084): read whole with the store,
-- never queried by contents.
ALTER TABLE `merchant_stores`
  ADD COLUMN `pixels`         JSON NULL AFTER `layout`,
  ADD COLUMN `category_prefs` JSON NULL AFTER `pixels`;
