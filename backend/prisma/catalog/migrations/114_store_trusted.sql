-- 114_store_trusted.sql — a store can be marked "full access" (trusted).
--
-- 0 (default) = every new landing page and every edit to a live page goes through review.
-- 1 = the merchant's own saves publish straight away; no review step for new products or edits.
-- Set by staff (`landing-pages.review`) on /stores. Additive column, existing stores stay at 0.

ALTER TABLE `merchant_stores`
  ADD COLUMN `trusted` TINYINT(1) NOT NULL DEFAULT 0 AFTER `active`;
