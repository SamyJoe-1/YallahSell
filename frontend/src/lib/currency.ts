/**
 * Currency label per UI language — the ONE place that decides what prints next
 * to an amount (dashboard copy; the storefront has its own in products-frontend).
 *
 * `countries.currency_symbol` is free-form DB data and holds the ARABIC form
 * ("د.ك"). In English the dashboard shows the 3-letter ISO code ("KWD");
 * Arabic is untouched. KSA keeps its riyal glyph in both languages.
 *
 * Two entry points because dashboard call sites differ:
 *  - `currencyLabel(code, symbol)` when the ISO code is at hand (preferred).
 *  - `symbolLabel(symbol)` for the many pure formatters that only receive the
 *    symbol string: looked up in EN_BY_SYMBOL, unknown symbols pass through
 *    unchanged (never a wrong label — worst case it stays Arabic).
 *
 * The UI language is read from `<html lang>`, which the provider keeps in sync
 * (pre-paint script + LocaleProviderBase), so pure functions need no hook.
 */
const KEEP_SYMBOL = new Set(["SAR"]);

/** Arabic/native symbol → ISO code. SAR is deliberately absent (kept as is). */
const EN_BY_SYMBOL: Record<string, string> = {
  "د.ك": "KWD",
  "د.إ": "AED",
  "ر.ق": "QAR",
  "د.ب": "BHD",
  "ر.ع": "OMR",
  "د.أ": "JOD",
  "ج.م": "EGP",
  "د.ع": "IQD",
  "ل.ل": "LBP",
  "د.ل": "LYD",
  "د.ت": "TND",
  "د.ج": "DZD",
  "د.م": "MAD",
  "ل.س": "SYP",
  "ر.ي": "YER",
  "ج.س": "SDG",
  "₺": "TRY",
  "$": "USD",
  "€": "EUR",
  "£": "GBP",
  "₹": "INR",
  "₽": "RUB",
};

function isArabicUi(): boolean {
  return typeof document !== "undefined" && document.documentElement.lang === "ar";
}

export function currencyLabel(
  code: string,
  symbol: string | null | undefined,
  locale?: string,
): string {
  const fallback = symbol || code;
  if ((locale ?? (isArabicUi() ? "ar" : "en")) === "ar") return fallback;
  if (KEEP_SYMBOL.has((code ?? "").toUpperCase())) return fallback;
  return code || fallback;
}

export function symbolLabel(symbol: string, locale?: string): string {
  if ((locale ?? (isArabicUi() ? "ar" : "en")) === "ar") return symbol;
  return EN_BY_SYMBOL[symbol.trim()] ?? symbol;
}
