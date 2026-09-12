import type { Locale, Localized } from "@/content/types";

export const LOCALES: Locale[] = ["en", "ar"];
export const DEFAULT_LOCALE: Locale = "en";

export function isLocale(value: string): value is Locale {
  return value === "en" || value === "ar";
}

export function dirOf(locale: Locale): "ltr" | "rtl" {
  return locale === "ar" ? "rtl" : "ltr";
}

/**
 * Read one side of a `Localized`.
 *
 * There is no fallback to English on a missing Arabic string, because the type
 * makes that state unreachable — both keys are required. If a value ever
 * arrives empty, showing the empty string is correct: it is a content bug, and
 * silently substituting English is how a half-translated site ships and nobody
 * notices for a year.
 */
export function tr(value: Localized, locale: Locale): string {
  return value[locale];
}

/** The same page in the other language. Preserves the path after the locale. */
export function swapLocale(pathname: string, next: Locale): string {
  const parts = pathname.split("/").filter(Boolean);
  if (parts.length === 0) return `/${next}`;
  if (isLocale(parts[0])) parts[0] = next;
  else parts.unshift(next);
  return `/${parts.join("/")}`;
}

/** Absolute URL of a doc page, for canonical / hreflang / sitemap. */
export function docUrl(locale: Locale, slug: string): string {
  return slug ? `/${locale}/${slug}` : `/${locale}`;
}
