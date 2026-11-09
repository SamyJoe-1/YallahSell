-- 113_landing_templates_more.sql — one more landing-page layout.
--
-- `landing_pages.template` gains: minimal. It renders through the same
-- card engine as `card` (variety picker, offers, COD form) with their own structure/skin, so no
-- column other than this ENUM changes. Existing rows keep their value; the default stays 'card'.
-- Additive widening of an ENUM (new members appended at the END) is a metadata-only change in
-- MySQL 8 / MariaDB — no table rebuild.

ALTER TABLE `landing_pages`
  MODIFY COLUMN `template`
    ENUM('card','flyer','editorial','minimal') NOT NULL DEFAULT 'card';
