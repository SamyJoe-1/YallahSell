-- 063_users_timezone_by_country.sql — default timezone becomes Africa/Cairo, and
-- every existing user gets the timezone of their country.
--
-- ═════════════════════════════════════════════════════════════════════════════
-- WHY
-- ═════════════════════════════════════════════════════════════════════════════
-- 060 added users.timezone with DEFAULT 'UTC', and its comment promised
-- "detected on signup" — nothing ever detected anything, so every account sits
-- on 'UTC' (92 of 92 when this was written). The platform's users are in the
-- Arab world; UTC is the wrong default and Cairo is the owner's chosen one.
--
-- 1. Column default UTC → Africa/Cairo. Metadata-only; existing rows untouched.
-- 2. ONE backfill UPDATE: the country's zone, else Africa/Cairo.
--
-- Safe to re-run: the UPDATE only touches rows still on the old 'UTC' default,
-- so a zone a user (or admin) picked afterwards is never overwritten.
--
-- KEEP THE CASE LIST IN SYNC with COUNTRY_TIMEZONE in
-- backend/src/common/datetime/country-timezone.ts (a spec enforces it).
--
-- AFTER RUNNING: the profile / me() / Users-list snapshots are cached in Redis
-- for up to 24h and this bypasses the app, so flush them (npm run cache:flush).
-- ═════════════════════════════════════════════════════════════════════════════

ALTER TABLE `users` ALTER COLUMN `timezone` SET DEFAULT 'Africa/Cairo';

UPDATE `users`
   SET `timezone` = CASE UPPER(TRIM(`country_code`))
      WHEN 'EG' THEN 'Africa/Cairo'
      WHEN 'SA' THEN 'Asia/Riyadh'
      WHEN 'AE' THEN 'Asia/Dubai'
      WHEN 'KW' THEN 'Asia/Kuwait'
      WHEN 'QA' THEN 'Asia/Qatar'
      WHEN 'BH' THEN 'Asia/Bahrain'
      WHEN 'OM' THEN 'Asia/Muscat'
      WHEN 'YE' THEN 'Asia/Aden'
      WHEN 'IQ' THEN 'Asia/Baghdad'
      WHEN 'SY' THEN 'Asia/Damascus'
      WHEN 'JO' THEN 'Asia/Amman'
      WHEN 'LB' THEN 'Asia/Beirut'
      WHEN 'PS' THEN 'Asia/Gaza'
      WHEN 'LY' THEN 'Africa/Tripoli'
      WHEN 'TN' THEN 'Africa/Tunis'
      WHEN 'DZ' THEN 'Africa/Algiers'
      WHEN 'MA' THEN 'Africa/Casablanca'
      WHEN 'SD' THEN 'Africa/Khartoum'
      WHEN 'MR' THEN 'Africa/Nouakchott'
      WHEN 'SO' THEN 'Africa/Mogadishu'
      WHEN 'DJ' THEN 'Africa/Djibouti'
      WHEN 'KM' THEN 'Indian/Comoro'
      WHEN 'TR' THEN 'Europe/Istanbul'
      WHEN 'IR' THEN 'Asia/Tehran'
      WHEN 'IL' THEN 'Asia/Jerusalem'
      WHEN 'AF' THEN 'Asia/Kabul'
      WHEN 'KZ' THEN 'Asia/Almaty'
      WHEN 'UZ' THEN 'Asia/Tashkent'
      WHEN 'AZ' THEN 'Asia/Baku'
      WHEN 'GE' THEN 'Asia/Tbilisi'
      WHEN 'AM' THEN 'Asia/Yerevan'
      WHEN 'PK' THEN 'Asia/Karachi'
      WHEN 'IN' THEN 'Asia/Kolkata'
      WHEN 'BD' THEN 'Asia/Dhaka'
      WHEN 'LK' THEN 'Asia/Colombo'
      WHEN 'NP' THEN 'Asia/Kathmandu'
      WHEN 'MY' THEN 'Asia/Kuala_Lumpur'
      WHEN 'SG' THEN 'Asia/Singapore'
      WHEN 'ID' THEN 'Asia/Jakarta'
      WHEN 'TH' THEN 'Asia/Bangkok'
      WHEN 'VN' THEN 'Asia/Ho_Chi_Minh'
      WHEN 'PH' THEN 'Asia/Manila'
      WHEN 'CN' THEN 'Asia/Shanghai'
      WHEN 'HK' THEN 'Asia/Hong_Kong'
      WHEN 'JP' THEN 'Asia/Tokyo'
      WHEN 'KR' THEN 'Asia/Seoul'
      WHEN 'AU' THEN 'Australia/Sydney'
      WHEN 'NZ' THEN 'Pacific/Auckland'
      WHEN 'GB' THEN 'Europe/London'
      WHEN 'IE' THEN 'Europe/Dublin'
      WHEN 'FR' THEN 'Europe/Paris'
      WHEN 'DE' THEN 'Europe/Berlin'
      WHEN 'ES' THEN 'Europe/Madrid'
      WHEN 'IT' THEN 'Europe/Rome'
      WHEN 'NL' THEN 'Europe/Amsterdam'
      WHEN 'BE' THEN 'Europe/Brussels'
      WHEN 'CH' THEN 'Europe/Zurich'
      WHEN 'AT' THEN 'Europe/Vienna'
      WHEN 'SE' THEN 'Europe/Stockholm'
      WHEN 'NO' THEN 'Europe/Oslo'
      WHEN 'DK' THEN 'Europe/Copenhagen'
      WHEN 'FI' THEN 'Europe/Helsinki'
      WHEN 'PL' THEN 'Europe/Warsaw'
      WHEN 'CZ' THEN 'Europe/Prague'
      WHEN 'RO' THEN 'Europe/Bucharest'
      WHEN 'BG' THEN 'Europe/Sofia'
      WHEN 'GR' THEN 'Europe/Athens'
      WHEN 'PT' THEN 'Europe/Lisbon'
      WHEN 'UA' THEN 'Europe/Kyiv'
      WHEN 'RU' THEN 'Europe/Moscow'
      WHEN 'BY' THEN 'Europe/Minsk'
      WHEN 'NG' THEN 'Africa/Lagos'
      WHEN 'KE' THEN 'Africa/Nairobi'
      WHEN 'ET' THEN 'Africa/Addis_Ababa'
      WHEN 'GH' THEN 'Africa/Accra'
      WHEN 'ZA' THEN 'Africa/Johannesburg'
      WHEN 'US' THEN 'America/New_York'
      WHEN 'CA' THEN 'America/Toronto'
      WHEN 'MX' THEN 'America/Mexico_City'
      WHEN 'BR' THEN 'America/Sao_Paulo'
      WHEN 'AR' THEN 'America/Argentina/Buenos_Aires'
      WHEN 'CL' THEN 'America/Santiago'
      WHEN 'CO' THEN 'America/Bogota'
      WHEN 'PE' THEN 'America/Lima'
      ELSE 'Africa/Cairo'
    END
 WHERE `timezone` = 'UTC';
