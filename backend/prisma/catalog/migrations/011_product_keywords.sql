-- 011: add `products.keywords` — suggested/editable search keywords.
--
-- JSON array of short tokens (category + title + description-derived, capped
-- to ~10 by the client), stored the same way `images`/`details`/`varieties`
-- already are: a JSON array serialized into a string column, parsed and
-- schema-checked in the service layer rather than trusted to MySQL's JSON
-- validation. VARCHAR(500), not LongText, because unlike those other columns
-- this one is never a user-uploaded blob — just a handful of short words, and
-- 500 bytes is already generous headroom over the ~10-keyword cap the client
-- enforces.
ALTER TABLE `products`
  ADD COLUMN IF NOT EXISTS `keywords` VARCHAR(500) NULL
  AFTER `images`;
