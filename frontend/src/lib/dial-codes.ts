import type { DialCode } from "@/lib/api/geo";

/**
 * The dial-code list, frozen into the bundle.
 *
 * The dashboard's order forms read this same set from GraphQL (`fetchDialCodes`,
 * `geo.resolver` → `country` table), but that query sits behind `GqlAuthGuard`
 * and sign-up runs unauthenticated. Rather than open the endpoint, the rows are
 * snapshotted here — it is nine records that change a handful of times a year,
 * the exact case the server itself caches at the 30-day reference tier.
 *
 * Snapshot source: `country` where `active = 1 AND deleted_at IS NULL AND
 * phone_code IS NOT NULL`, ordered by `sort_order, name_en` — identical to
 * `GeoService.dialCodes()`. Re-dump and replace this array if the country table
 * gains or loses a row.
 */
export const DIAL_CODES: DialCode[] = [
  { countryId: 1, code: "SA", phoneCode: "966", nameEn: "Saudi Arabia", nameAr: "السعودية", flagSvg: "/flags/sa.svg" },
  { countryId: 2, code: "KW", phoneCode: "965", nameEn: "Kuwait", nameAr: "الكويت", flagSvg: "/flags/kw.svg" },
  { countryId: 3, code: "AE", phoneCode: "971", nameEn: "United Arab Emirates", nameAr: "الإمارات", flagSvg: "/flags/ae.svg" },
  { countryId: 4, code: "BH", phoneCode: "973", nameEn: "Bahrain", nameAr: "البحرين", flagSvg: "/flags/bh.svg" },
  { countryId: 5, code: "QA", phoneCode: "974", nameEn: "Qatar", nameAr: "قطر", flagSvg: "/flags/qa.svg" },
  { countryId: 6, code: "OM", phoneCode: "968", nameEn: "Oman", nameAr: "عُمان", flagSvg: "/flags/om.svg" },
  { countryId: 7, code: "LY", phoneCode: "218", nameEn: "Libya", nameAr: "ليبيا", flagSvg: "/flags/ly.svg" },
  { countryId: 8, code: "IQ", phoneCode: "964", nameEn: "Iraq", nameAr: "العراق", flagSvg: "/flags/iq.svg" },
  { countryId: 9, code: "JO", phoneCode: "962", nameEn: "Jordan", nameAr: "الأردن", flagSvg: "/flags/jo.svg" },
];

/** Dial prefix (digits, no `+`) for an ISO-3166 alpha-2 code, or `""`. */
export const dialCodeFor = (code: string | undefined | null): string =>
  DIAL_CODES.find((d) => d.code === code)?.phoneCode ?? "";
