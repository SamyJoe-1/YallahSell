-- 115_store_landing_mode_default.sql — new stores start in landing-page mode.
--
-- `merchant_stores.landing_mode` defaulted to 0. A NEW store now defaults to 1 (products open as
-- one-page landing pages); the seller can switch it off while creating the store or later.
-- Only the column DEFAULT changes — every existing store keeps the value it has.

ALTER TABLE `merchant_stores`
  MODIFY COLUMN `landing_mode` TINYINT(1) NOT NULL DEFAULT 1;
