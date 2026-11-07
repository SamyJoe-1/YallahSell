import type { Locale } from "@/lib/i18n";
import {
  GULF_COUNTRIES,
  SERVICE_SLUGS,
  type ServiceSlug,
} from "@/lib/marketing/content";
import { MARKETING } from "@/lib/marketing/content-data";

/**
 * Content layer for the Get Started page.
 *
 * This module deliberately owns almost NO copy of its own. Every service name,
 * tagline, CTA label and advantage already exists in `lib/marketing/content.ts`
 * in both locales, written for production and reviewed on the public site. A
 * second, parallel copy of that text inside the dashboard is how a brand ends
 * up promising "+1,800 products" on one page and "+2,000" on another.
 *
 * So: the marketing module stays the single source of truth for WHAT we say,
 * and this module owns only what is specific to a logged-in seller — the
 * time-of-day greeting, the market list, and the mapping from a service to its
 * page inside the dashboard.
 */

// ── Greeting ─────────────────────────────────────────────────────────────────

export type GreetingKey = "morning" | "afternoon" | "evening";

const GREETINGS: Record<GreetingKey, Record<Locale, string>> = {
  morning: { en: "Good morning", ar: "صباح الخير" },
  afternoon: { en: "Good afternoon", ar: "مساء الخير" },
  evening: { en: "Good evening", ar: "مساء الخير" },
};

/**
 * Time-of-day bucket from a local hour.
 *
 * Split out and pure so the boundaries are testable and so the caller decides
 * WHEN to read the clock. That matters: `new Date()` on the server and on the
 * client are different machines in different timezones, and a greeting computed
 * during SSR hydrates into a mismatch roughly twice a day. The page therefore
 * resolves this on the client only (see `useGreeting`).
 */
export function greetingKeyForHour(hour: number): GreetingKey {
  if (hour < 12) return "morning";
  if (hour < 17) return "afternoon";
  return "evening";
}

export function greetingText(key: GreetingKey, locale: Locale): string {
  return GREETINGS[key][locale];
}

// ── Markets ──────────────────────────────────────────────────────────────────

export interface Market {
  code: string;
  name: string;
  /** Short label for the chip; the full name still reaches AT via the flag alt. */
  short: string;
  flag: string;
}

/**
 * The same six markets the public hero advertises — one list, imported, not
 * retyped. If coverage expands, `GULF_COUNTRIES` changes and both the marketing
 * hero and this picker follow in the same commit.
 */
export function markets(locale: Locale): Market[] {
  return GULF_COUNTRIES.map((c) => ({
    code: c.code,
    name: locale === "ar" ? c.ar : c.en,
    short: locale === "ar" ? c.shortAr : c.shortEn,
    flag: `/flags/${c.code}.svg`,
  }));
}

/** Persisted so a returning seller doesn't re-pick their market every visit. */
export const MARKET_STORAGE_KEY = "cs-market";

// ── Services ─────────────────────────────────────────────────────────────────

/**
 * URL segment for each service inside the dashboard.
 *
 * The owner specified `/dashboard/drop-shipping`, so these live directly under
 * `/dashboard` rather than under a `/services` namespace. The map exists
 * because the dashboard segment and the CONTENT slug are not the same string —
 * `drop-shipping` is the URL, `dropshipping` is the key into
 * `MARKETING[locale].servicePages`. Keeping the two apart in one table means
 * neither the public site's slugs nor these URLs can drift silently.
 */
export const SERVICE_SEGMENTS: Record<ServiceSlug, string> = {
  dropshipping: "drop-shipping",
  yallaship: "yallaship",
  yallacare: "yallacare",
};

export function serviceHref(slug: ServiceSlug): string {
  return `/dashboard/${SERVICE_SEGMENTS[slug]}`;
}

export interface ServiceEntry {
  slug: ServiceSlug;
  name: string;
  tagline: string;
  cta: string;
  href: string;
  /** Icon key in `components/shell/icons`. */
  icon: "cart" | "delivery" | "customers";
}

const SERVICE_ICONS: Record<ServiceSlug, ServiceEntry["icon"]> = {
  dropshipping: "cart",
  yallaship: "delivery",
  yallacare: "customers",
};

export function services(locale: Locale): ServiceEntry[] {
  const cards = MARKETING[locale].services.cards;
  // Ordered by SERVICE_SLUGS rather than by the cards array, so the dashboard
  // ordering is stable even if the marketing page reshuffles its grid.
  return SERVICE_SLUGS.map((slug) => {
    const card = cards.find((c) => c.slug === slug);
    if (!card) throw new Error(`Missing marketing copy for service "${slug}"`);
    return {
      slug,
      name: card.name,
      tagline: card.tagline,
      cta: card.cta,
      href: serviceHref(slug),
      icon: SERVICE_ICONS[slug],
    };
  });
}

// ── Advantages ───────────────────────────────────────────────────────────────

export interface Advantages {
  title: string;
  items: { title: string; body: string }[];
  stats: { value: string; label: string }[];
}

/**
 * Advantages, not services — the difference the brief drew is real and the
 * content layer already respects it: `whyUs` is why you'd choose us, `services`
 * is what you'd buy. Both come from the marketing module verbatim; no figure on
 * this page is invented here.
 */
export function advantages(locale: Locale): Advantages {
  const m = MARKETING[locale];
  return {
    title: m.whyUs.title,
    items: m.whyUs.items,
    stats: m.stats.items,
  };
}

// ── Banners ──────────────────────────────────────────────────────────────────

export interface DashboardBanner {
  id: string;
  alt: string;
  image: string;
  /** Phone crop; falls back to `image`. */
  imageMobile?: string;
  href: string;
}

/**
 * Slider artwork. Same contract as the storefront hero: the row points at a
 * PATH, so when real campaign artwork arrives it drops into `public/banners/`
 * under these names and no code changes. Generated by
 * `scripts/gen-dashboard-banners.mjs`.
 */
export function banners(locale: Locale): DashboardBanner[] {
  const m = MARKETING[locale];
  const card = (slug: ServiceSlug) => m.services.cards.find((c) => c.slug === slug)!;
  return [
    {
      id: "black-friday-1",
      alt: "Black Friday. More products. More profits.",
      image: "/banners/black-friday-1-desktop.jpg",
      imageMobile: "/banners/black-friday-1-mobile.jpg",
      href: serviceHref("dropshipping"),
    },
    {
      id: "black-friday-2",
      alt: "Black Friday. More products. More savings.",
      image: "/banners/black-friday-2-desktop.jpg",
      href: serviceHref("dropshipping"),
    },
    {
      id: "dropshipping",
      alt: card("dropshipping").name,
      image: `/banners/dash-dropshipping-${locale}.svg`,
      href: serviceHref("dropshipping"),
    },
    {
      id: "yallaship",
      alt: card("yallaship").name,
      image: `/banners/dash-yallaship-${locale}.svg`,
      href: serviceHref("yallaship"),
    },
    {
      id: "yallacare",
      alt: card("yallacare").name,
      image: `/banners/dash-yallacare-${locale}.svg`,
      href: serviceHref("yallacare"),
    },
  ];
}
