/**
 * ISO-3166 alpha-2 country → the IANA timezone we assign a user by default.
 *
 * One zone per country: the capital's / the majority's. A country that spans
 * several (US, RU, CA, BR, AU…) gets its most populous or its capital zone —
 * this is a STARTING value the user can change in their profile, not a claim
 * about where they are.
 *
 * KEEP IN SYNC with `prisma/catalog/migrations/063_users_timezone_by_country.sql`
 * (the bulk backfill for existing users). `country-timezone.spec.ts` parses that
 * file and fails if the two lists disagree.
 *
 * Anything absent — a missing, malformed or unlisted code — resolves to
 * DEFAULT_TIMEZONE, never to UTC.
 */
export const DEFAULT_TIMEZONE = 'Africa/Cairo';

export const COUNTRY_TIMEZONE: Readonly<Record<string, string>> = {
  // ── Arab world / MENA ──
  EG: 'Africa/Cairo',
  SA: 'Asia/Riyadh',
  AE: 'Asia/Dubai',
  KW: 'Asia/Kuwait',
  QA: 'Asia/Qatar',
  BH: 'Asia/Bahrain',
  OM: 'Asia/Muscat',
  YE: 'Asia/Aden',
  IQ: 'Asia/Baghdad',
  SY: 'Asia/Damascus',
  JO: 'Asia/Amman',
  LB: 'Asia/Beirut',
  PS: 'Asia/Gaza',
  LY: 'Africa/Tripoli',
  TN: 'Africa/Tunis',
  DZ: 'Africa/Algiers',
  MA: 'Africa/Casablanca',
  SD: 'Africa/Khartoum',
  MR: 'Africa/Nouakchott',
  SO: 'Africa/Mogadishu',
  DJ: 'Africa/Djibouti',
  KM: 'Indian/Comoro',
  // ── Rest of the Middle East / Central Asia ──
  TR: 'Europe/Istanbul',
  IR: 'Asia/Tehran',
  IL: 'Asia/Jerusalem',
  AF: 'Asia/Kabul',
  KZ: 'Asia/Almaty',
  UZ: 'Asia/Tashkent',
  AZ: 'Asia/Baku',
  GE: 'Asia/Tbilisi',
  AM: 'Asia/Yerevan',
  // ── South & South-East Asia ──
  PK: 'Asia/Karachi',
  IN: 'Asia/Kolkata',
  BD: 'Asia/Dhaka',
  LK: 'Asia/Colombo',
  NP: 'Asia/Kathmandu',
  MY: 'Asia/Kuala_Lumpur',
  SG: 'Asia/Singapore',
  ID: 'Asia/Jakarta',
  TH: 'Asia/Bangkok',
  VN: 'Asia/Ho_Chi_Minh',
  PH: 'Asia/Manila',
  // ── East Asia / Oceania ──
  CN: 'Asia/Shanghai',
  HK: 'Asia/Hong_Kong',
  JP: 'Asia/Tokyo',
  KR: 'Asia/Seoul',
  AU: 'Australia/Sydney',
  NZ: 'Pacific/Auckland',
  // ── Europe ──
  GB: 'Europe/London',
  IE: 'Europe/Dublin',
  FR: 'Europe/Paris',
  DE: 'Europe/Berlin',
  ES: 'Europe/Madrid',
  IT: 'Europe/Rome',
  NL: 'Europe/Amsterdam',
  BE: 'Europe/Brussels',
  CH: 'Europe/Zurich',
  AT: 'Europe/Vienna',
  SE: 'Europe/Stockholm',
  NO: 'Europe/Oslo',
  DK: 'Europe/Copenhagen',
  FI: 'Europe/Helsinki',
  PL: 'Europe/Warsaw',
  CZ: 'Europe/Prague',
  RO: 'Europe/Bucharest',
  BG: 'Europe/Sofia',
  GR: 'Europe/Athens',
  PT: 'Europe/Lisbon',
  UA: 'Europe/Kyiv',
  RU: 'Europe/Moscow',
  BY: 'Europe/Minsk',
  // ── Africa ──
  NG: 'Africa/Lagos',
  KE: 'Africa/Nairobi',
  ET: 'Africa/Addis_Ababa',
  GH: 'Africa/Accra',
  ZA: 'Africa/Johannesburg',
  // ── Americas ──
  US: 'America/New_York',
  CA: 'America/Toronto',
  MX: 'America/Mexico_City',
  BR: 'America/Sao_Paulo',
  AR: 'America/Argentina/Buenos_Aires',
  CL: 'America/Santiago',
  CO: 'America/Bogota',
  PE: 'America/Lima',
};

/** The default zone for a country code. Total: never throws, never returns UTC. */
export function timezoneForCountry(code: string | null | undefined): string {
  if (!code) return DEFAULT_TIMEZONE;
  return COUNTRY_TIMEZONE[code.trim().toUpperCase()] ?? DEFAULT_TIMEZONE;
}
