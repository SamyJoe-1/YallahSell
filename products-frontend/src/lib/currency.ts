/**
 * Currency label per UI language — the ONE place that decides what prints next
 * to an amount.
 *
 * `countries.currency_symbol` is free-form DB data and holds the ARABIC form
 * ("د.ك"). English (and Russian) readers get the 3-letter ISO code instead
 * ("KWD"). Arabic is untouched. KSA is the exception: its riyal glyph (U+20C1,
 * drawn by the repair font) reads the same in every language, so SAR keeps its
 * symbol. Derived from `currencyCode` — a new country needs no edit here.
 */
const KEEP_SYMBOL = new Set(["SAR"]);

export function currencyLabel(
  code: string,
  symbol: string | null | undefined,
  locale: string,
): string {
  const fallback = symbol || code;
  if (locale === "ar") return fallback;
  if (KEEP_SYMBOL.has((code ?? "").toUpperCase())) return fallback;
  return code || fallback;
}
