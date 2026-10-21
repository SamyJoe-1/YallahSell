-- 084_store_layout.sql — the merchant store becomes a full storefront.
--
-- 083 gave a seller a one-screen shop window. 084 turns it into the layout a
-- seller moving off Shopify/Salla actually runs: announcement bar, hero
-- slider, trust strip, best sellers, category circles, one product row per
-- category, promo banners, testimonials, social links — plus category pages,
-- a product page, a cart and a checkout (no schema for those: the cart lives in
-- the visitor's browser and the checkout writes ordinary orders).
--
-- ONE JSON COLUMN, for the same reason `landing_pages.pixels` is one: the
-- layout is read WHOLE, with the store, on every render, and never queried by
-- its contents. Shape validated in `LandingStoreService.assertLayout` before it
-- is written; NULL = "use the generated default", which is what makes a brand-
-- new store look finished the moment it is saved.
ALTER TABLE `merchant_stores`
  ADD COLUMN `layout` JSON NULL AFTER `whatsapp`;
