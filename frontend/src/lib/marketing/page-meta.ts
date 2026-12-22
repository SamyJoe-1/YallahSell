import type { Metadata } from "next";
import type { Locale } from "@/lib/i18n";
import { SITE, type SeoKey, type ServiceSlug } from "@/lib/marketing/content";
import { MARKETING } from "@/lib/marketing/content-data";
import { SERVICE_GUIDES } from "@/lib/marketing/service-guides";
import { absoluteUrl, alternatesFor } from "@/lib/marketing/routes";
import { OG_IMAGE, TWITTER_IMAGE } from "@/lib/marketing/og-meta";

/**
 * One builder for every marketing page's metadata, in both locales.
 *
 * WHY A BUILDER AND NOT NINETEEN LITERALS. There are now two URLs per page. Two
 * hand-written metadata blocks per page is nineteen chances for a canonical to
 * point at the wrong locale, or for an hreflang pair to lose its return link —
 * and both failures are invisible in the browser and fatal to the cluster.
 * Deriving both from one function makes the English and Arabic metadata
 * structurally identical by construction.
 *
 * `title` is set ABSOLUTE. The root layout's `%s · YallahSell` template would
 * otherwise glue a Latin suffix onto every Arabic title.
 */
export function pageMetadata(opts: {
  /** Canonical, English-form path (`/about`). Never the `/ar` form. */
  path: string;
  locale: Locale;
  key: SeoKey;
  /** Set for pages whose bodies are not published yet. */
  noindex?: boolean;
}): Metadata {
  const { path, locale, key, noindex } = opts;
  const seo = MARKETING[locale].seo[key];

  return {
    title: { absolute: seo.title },
    description: seo.description,
    alternates: alternatesFor(path, locale),
    openGraph: {
      ...OG_IMAGE,
      type: "website",
      url: absoluteUrl(path, locale),
      siteName: SITE.name,
      title: seo.title,
      description: seo.description,
      locale: locale === "ar" ? "ar_SA" : "en_US",
      alternateLocale: locale === "ar" ? "en_US" : "ar_SA",
    },
    twitter: {
      ...TWITTER_IMAGE,
      card: "summary_large_image",
      title: seo.title,
      description: seo.description,
    },
    ...(noindex ? { robots: { index: false, follow: true } } : {}),
  };
}

/**
 * Service detail pages, whose title and description come from the service copy
 * itself rather than from the `seo` block — see the note on `SeoKey`.
 */
export function servicePageMetadata(opts: {
  slug: ServiceSlug;
  locale: Locale;
}): Metadata {
  const { slug, locale } = opts;
  const c = MARKETING[locale];
  const page = c.servicePages[slug];
  const path = `/services/${slug}`;
  const title = SERVICE_GUIDES[slug]?.[locale].metaTitle ?? `${page.name} — ${page.headline}`;

  return {
    title: { absolute: title },
    description: page.intro,
    alternates: alternatesFor(path, locale),
    openGraph: {
      ...OG_IMAGE,
      type: "website",
      url: absoluteUrl(path, locale),
      siteName: SITE.name,
      title,
      description: page.intro,
      locale: locale === "ar" ? "ar_SA" : "en_US",
      alternateLocale: locale === "ar" ? "en_US" : "ar_SA",
    },
    twitter: {
      ...TWITTER_IMAGE,
      card: "summary_large_image",
      title,
      description: page.intro,
    },
  };
}
