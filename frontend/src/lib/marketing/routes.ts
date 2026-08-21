import type { Metadata } from "next";
import type { Locale } from "@/lib/i18n";
import { PUBLIC_ROUTES, SITE } from "@/lib/marketing/content";

/**
 * Locale routing for the public site.
 *
 * ── The shape, and why it is this shape ─────────────────────────────────────
 * English keeps the bare paths (`/about`) and Arabic gets a prefix
 * (`/ar/about`). English URLs are therefore UNCHANGED by the addition of a
 * second locale — no redirects, no rewrite table, nothing already linked or
 * indexed moves. The alternative (Next's documented `app/[lang]/**` layout)
 * would have turned `/about` into `/en/about` and required every one of the 60
 * dashboard and auth route files to move under the locale segment, because only
 * a root layout may render `<html>`.
 *
 * ── What that costs, stated plainly ─────────────────────────────────────────
 * `<html lang>` is emitted by the root layout, which cannot see the locale
 * segment, so the SERVER-rendered attribute on `/ar/*` says `en`; the pre-paint
 * script in `app/layout.tsx` corrects `lang` and `dir` from the pathname before
 * anything is painted. Google determines page language from visible content,
 * and the ranking signals that actually matter here — reciprocal `hreflang`,
 * self-canonicals, and fully translated content — are all correct either way.
 *
 * ── Why the localized set is a WHITELIST ────────────────────────────────────
 * `/login`, `/register` and the dashboard are NOT marketing routes and have no
 * Arabic twin. Prefixing them would 404. A whitelist fails closed: an unknown
 * path is left exactly as written, so the worst case of a missing entry is an
 * English page, never a broken link.
 */

export const LOCALE_PREFIX: Record<Locale, string> = { en: "", ar: "/ar" };

/** Every path that exists in both locales, English form. */
export const LOCALIZED_PATHS: ReadonlySet<string> = new Set(
  PUBLIC_ROUTES.map((r) => r.path),
);

/** True for a path this module is allowed to prefix. */
export function isLocalized(path: string): boolean {
  return LOCALIZED_PATHS.has(path);
}

/**
 * The English form of a path, whatever locale it arrived in.
 * `/ar/about` and `/about` both return `/about`; `/ar` returns `/`.
 */
export function stripLocale(pathname: string): string {
  if (pathname === "/ar") return "/";
  return pathname.startsWith("/ar/") ? pathname.slice(3) : pathname;
}

/** The locale a pathname belongs to. */
export function localeOf(pathname: string): Locale {
  return pathname === "/ar" || pathname.startsWith("/ar/") ? "ar" : "en";
}

/**
 * Render `href` for `locale`.
 *
 * Accepts an href in EITHER locale so a component can pass a literal
 * `"/about"` without knowing where it is being rendered. Anything not in the
 * whitelist — external URLs, hashes, `/login` — is returned untouched.
 */
export function localizedHref(href: string, locale: Locale): string {
  if (!href.startsWith("/")) return href;

  const [pathPart, rest] = splitPath(href);
  const canonical = stripLocale(pathPart);
  if (!isLocalized(canonical)) return href;

  const prefix = LOCALE_PREFIX[locale];
  const path = canonical === "/" ? prefix || "/" : `${prefix}${canonical}`;
  return `${path}${rest}`;
}

/** Split `/faq?x=1#y` into `["/faq", "?x=1#y"]` so query and hash survive. */
function splitPath(href: string): [string, string] {
  const i = href.search(/[?#]/);
  return i === -1 ? [href, ""] : [href.slice(0, i), href.slice(i)];
}

/** Absolute URL for a canonical (English-form) path in one locale. */
export function absoluteUrl(path: string, locale: Locale): string {
  const p = localizedHref(path, locale);
  return p === "/" ? SITE.url : `${SITE.url}${p}`;
}

/**
 * `alternates` for a page's metadata: its own canonical plus the reciprocal
 * `hreflang` set.
 *
 * THE SELF-REFERENCE IS DELIBERATE. A page must list ITSELF among its language
 * alternates; omit it and search engines discard the entire cluster, which is
 * the single most common way a correct-looking hreflang setup produces nothing.
 * Next does not add it for you.
 *
 * `x-default` points at English: it is the fallback for a visitor whose
 * language matches neither entry, and English is the broader of the two here.
 *
 * The canonical is per-locale and never cross-locale. `/ar/about` canonicals to
 * `/ar/about`. Pointing it at the English page would suppress the Arabic page
 * entirely — a canonical outranks hreflang when the two disagree.
 */
export function alternatesFor(path: string, locale: Locale): Metadata["alternates"] {
  return {
    canonical: localizedHref(path, locale),
    languages: {
      en: absoluteUrl(path, "en"),
      ar: absoluteUrl(path, "ar"),
      "x-default": absoluteUrl(path, "en"),
    },
  };
}
