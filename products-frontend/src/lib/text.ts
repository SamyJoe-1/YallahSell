/**
 * Descriptions are authored as HTML (see SpecPanel) but plain-text surfaces —
 * <meta description>, JSON-LD — need the prose without markup or they'd emit
 * literal tags, or truncate mid-tag.
 */
export function stripHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const ARABIC_INDIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";

/**
 * Arabic readers expect ٤٣٣, not 433 — quantities, countdowns, anything that
 * prints a number on an Arabic landing page. Pure and locale-only (not tied to
 * `lib/i18n`'s three-locale storefront set) so both landing-page templates
 * share one conversion instead of each keeping its own copy.
 */
export function localeDigits(v: string | number, locale: "ar" | "en"): string {
  const s = String(v);
  return locale === "ar" ? s.replace(/[0-9]/g, (d) => ARABIC_INDIC_DIGITS[Number(d)]) : s;
}
