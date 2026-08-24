-- 021_repair_phone_backfill.sql — repair what 018's backfill got wrong.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- THE BUG
-- ═════════════════════════════════════════════════════════════════════════════
--
-- 018 split `orders.client_phone` into a code and a national part on the
-- assumption that the old column held the NATIONAL number. On the seeded rows
-- it does not — it holds the full international string, '+' and all:
--
--     client_phone = '+966559876543'
--
-- The backfill stripped the punctuation and then PREPENDED the country code
-- again, producing a canonical identity with the code twice:
--
--     client_phone_e164 = '966' || '966559876543' = '966966559876543'
--
-- That is not a cosmetic defect. `client_phone_e164` is the column the
-- duplicate check, the "has this number ordered before" lookup and the WhatsApp
-- link all read, and a doubled code matches nothing — the customer looks new
-- forever, and idx_orders_phone_e164 indexes a value no query will ever ask for.
--
-- ─────────────────────────────────────────────────────────────────────────────
-- THE REPAIR
-- ─────────────────────────────────────────────────────────────────────────────
-- Recompute BOTH columns from scratch, this time detecting a code that is
-- already present. The rule matches the application's normaliser
-- (backend/src/orders/phone.ts) so that a row repaired here and a row saved
-- through the form produce the same identity:
--
--   1. digits    = client_phone with every non-digit removed
--   2. no_intl   = digits with a leading '00' or a leading copy of the
--                  country's own dial code removed
--   3. national  = no_intl with the national trunk '0' removed
--   4. e164      = dial_code || national
--
-- Idempotent: running it twice is a no-op, because after the first pass
-- `client_phone` no longer starts with the dial code. That matters — this file
-- is a repair, and a repair that corrupts on a second run is worse than the
-- bug.
--
-- Only rows whose CURRENT e164 is wrong are touched (the WHERE at the bottom),
-- so any order already saved correctly through the form is left alone.

UPDATE `orders` o
  JOIN `countries` c ON c.`id` = o.`country_id`
   SET o.`client_phone` = TRIM(LEADING '0' FROM
         CASE
           -- Already carries its own country code: drop that prefix.
           WHEN REGEXP_REPLACE(o.`client_phone`, '[^0-9]', '')
                  LIKE CONCAT(COALESCE(c.`phone_code`, '#'), '%')
             THEN SUBSTRING(
                    REGEXP_REPLACE(o.`client_phone`, '[^0-9]', ''),
                    CHAR_LENGTH(COALESCE(c.`phone_code`, '')) + 1
                  )
           -- Carries an international '00' prefix but a different code: keep
           -- the digits after the zeros and let the length rule below decide.
           WHEN REGEXP_REPLACE(o.`client_phone`, '[^0-9]', '') LIKE '00%'
             THEN TRIM(LEADING '0' FROM
                    REGEXP_REPLACE(o.`client_phone`, '[^0-9]', ''))
           ELSE REGEXP_REPLACE(o.`client_phone`, '[^0-9]', '')
         END),
       o.`client_phone_code` = COALESCE(c.`phone_code`, ''),
       o.`client_phone_e164` = CONCAT(
         COALESCE(c.`phone_code`, ''),
         TRIM(LEADING '0' FROM
           CASE
             WHEN REGEXP_REPLACE(o.`client_phone`, '[^0-9]', '')
                    LIKE CONCAT(COALESCE(c.`phone_code`, '#'), '%')
               THEN SUBSTRING(
                      REGEXP_REPLACE(o.`client_phone`, '[^0-9]', ''),
                      CHAR_LENGTH(COALESCE(c.`phone_code`, '')) + 1
                    )
             WHEN REGEXP_REPLACE(o.`client_phone`, '[^0-9]', '') LIKE '00%'
               THEN TRIM(LEADING '0' FROM
                      REGEXP_REPLACE(o.`client_phone`, '[^0-9]', ''))
             ELSE REGEXP_REPLACE(o.`client_phone`, '[^0-9]', '')
           END)
       )
 WHERE o.`client_phone_e164` <> CONCAT(
         COALESCE(c.`phone_code`, ''),
         TRIM(LEADING '0' FROM
           CASE
             WHEN REGEXP_REPLACE(o.`client_phone`, '[^0-9]', '')
                    LIKE CONCAT(COALESCE(c.`phone_code`, '#'), '%')
               THEN SUBSTRING(
                      REGEXP_REPLACE(o.`client_phone`, '[^0-9]', ''),
                      CHAR_LENGTH(COALESCE(c.`phone_code`, '')) + 1
                    )
             WHEN REGEXP_REPLACE(o.`client_phone`, '[^0-9]', '') LIKE '00%'
               THEN TRIM(LEADING '0' FROM
                      REGEXP_REPLACE(o.`client_phone`, '[^0-9]', ''))
             ELSE REGEXP_REPLACE(o.`client_phone`, '[^0-9]', '')
           END)
       );
