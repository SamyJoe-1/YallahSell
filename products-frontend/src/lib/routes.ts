import type { Metadata } from "next";
import type { Locale } from "@/lib/i18n";
import { SITE } from "@/lib/site";

/**
 * Locale routing for the storefront.
 *
 * English keeps the bare paths (`/product/x`) and Arabic gets a `/ar` prefix.
 * Nothing already linked or indexed moves, and the two locales are one file
 * apart rather than one deployment apart. See the marketing app's
 * `lib/marketing/routes.ts` for the full reasoning — the scheme is identical on
 * purpose, so a visitor crossing between the two properties stays in their
 * language and the two sitemaps describe the same shape.
 *
 * ── Russian ────────────────────────────────────────────────────────────────
 * `lib/i18n.tsx` ships a COMPLETE Russian dictionary, so `/ru` is exactly one
 * entry in `URL_LOCALES` plus its route files. It is deliberately not enabled
 * here: the marketing property has no Russian copy, so every cross-property
 * link would drop a Russian reader into English, and a locale whose pages half
 * exist is worse for both readers and crawlers than one that does not.
 */
export const URL_LOCALES = ["en", "ar"] as const;
export type UrlLocale = (typeof URL_LOCALES)[number];

const PREFIX: Record<UrlLocale, string> = { en: "", ar: "/ar" };

/**
 * Path shapes that exist in every locale.
 *
 * A prefix list rather than an exact set, because the catalog's paths are
 * dynamic — there is no enumerable list of product slugs to match against, and
 * a sitemap-sized `Set` rebuilt per request would be absurd. Anything not
 * matching is returned untouched, so an unrecognised link degrades to English
 * rather than to a 404.
 */
const LOCALIZED_PREFIXES = [
  "/all-products",
  "/category/",
  "/country/",
  "/collection/",
  "/product/",
];

export function isLocalized(path: string): boolean {
  return path === "/" || LOCALIZED_PREFIXES.some((p) => path.startsWith(p));
}

/** True for a locale that has URLs of its own. `ru` currently does not. */
export function isUrlLocale(locale: Locale): locale is UrlLocale {
  return (URL_LOCALES as readonly string[]).includes(locale);
}

/** The English form of a path, whatever locale it arrived in. */
export function stripLocale(pathname: string): string {
  if (pathname === "/ar") return "/";
  return pathname.startsWith("/ar/") ? pathname.slice(3) : pathname;
}

/** The locale a pathname belongs to. */
export function localeOf(pathname: string): UrlLocale {
  return pathname === "/ar" || pathname.startsWith("/ar/") ? "ar" : "en";
}

/**
 * Render `href` for `locale`. Accepts an href in either locale, preserves query
 * and hash, and leaves external URLs and unlocalized paths alone.
 *
 * A `ru` reader gets English URLs — the honest outcome while `/ru` does not
 * exist, and the reason `isUrlLocale` is a guard rather than a cast.
 */
export function localizedHref(href: string, locale: Locale): string {
  if (!href.startsWith("/")) return href;

  const cut = href.search(/[?#]/);
  const pathPart = cut === -1 ? href : href.slice(0, cut);
  const rest = cut === -1 ? "" : href.slice(cut);

  const canonical = stripLocale(pathPart);
  if (!isLocalized(canonical)) return href;

  const prefix = isUrlLocale(locale) ? PREFIX[locale] : "";
  const path = canonical === "/" ? prefix || "/" : `${prefix}${canonical}`;
  return `${path}${rest}`;
}

/** Absolute URL for a canonical (English-form) path in one locale. */
export function absoluteUrl(path: string, locale: UrlLocale): string {
  const p = localizedHref(path, locale);
  return p === "/" ? SITE.url : `${SITE.url}${p}`;
}

/** Every locale's absolute URL for one page, including `x-default`. */
export function languagesFor(path: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const l of URL_LOCALES) out[l] = absoluteUrl(path, l);
  out["x-default"] = absoluteUrl(path, "en");
  return out;
}

/**
 * `alternates` for a page: its own canonical plus the reciprocal hreflang set.
 *
 * The set INCLUDES this page — a cluster whose members do not list themselves
 * is discarded whole, and Next does not add the self-reference for you. The
 * canonical is per-locale and never cross-locale: pointing `/ar/x` at `/x`
 * would suppress the Arabic page outright, because a canonical outranks
 * hreflang wherever the two disagree.
 */
export function alternatesFor(path: string, locale: UrlLocale): Metadata["alternates"] {
  return {
    canonical: localizedHref(path, locale),
    languages: languagesFor(path),
  };
}
