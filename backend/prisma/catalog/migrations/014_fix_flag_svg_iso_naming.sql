-- ─────────────────────────────────────────────────────────────────────────────
-- Fix — database: e_global_trading
--
-- 004_seed_catalog_content.sql pointed flag_svg at filenames that only exist
-- in products-frontend/public/flags (ksa.png, kwait.png, uae.png, bahrain.png,
-- qatar.png, oman.png) and were missing from frontend/public/flags entirely —
-- so every flag in the admin dashboard (Countries, Shipping Lanes,
-- Exchange Rates, Users, Product Form) 404'd, while the storefront was fine.
--
-- Meanwhile frontend/public/flags already had proper hand-made SVGs for six
-- of these nine countries, under a plain ISO-code convention (sa.svg, kw.svg,
-- ae.svg, bh.svg, qa.svg, om.svg) — just never wired up. Iraq/Jordan/Libya had
-- no ISO-named SVG yet; their existing artwork is renamed to match (iq.svg,
-- jo.svg, ly.svg) and copied into both frontends' /public/flags, so the two
-- apps finally share one naming scheme instead of two incompatible ones.
-- ─────────────────────────────────────────────────────────────────────────────

SET NAMES utf8mb4;

UPDATE `countries` SET `flag_svg` = CASE `code`
  WHEN 'SA' THEN '/flags/sa.svg'
  WHEN 'KW' THEN '/flags/kw.svg'
  WHEN 'AE' THEN '/flags/ae.svg'
  WHEN 'BH' THEN '/flags/bh.svg'
  WHEN 'QA' THEN '/flags/qa.svg'
  WHEN 'OM' THEN '/flags/om.svg'
  WHEN 'LY' THEN '/flags/ly.svg'
  WHEN 'IQ' THEN '/flags/iq.svg'
  WHEN 'JO' THEN '/flags/jo.svg'
  ELSE `flag_svg` END
WHERE `code` IN ('SA','KW','AE','BH','QA','OM','LY','IQ','JO');
