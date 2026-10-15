import type { Metadata } from "next";
import { BLOG_ID, ORG_ID, SITE, assetUrl } from "./site";
import { type Locale, localePath, t } from "./i18n";
import type { Card, Post, Category } from "./api";

/**
 * Metadata + JSON-LD builders. One place so every page gets the same
 * canonical/hreflang/OG discipline (seo-launch checks 4, 5, 7, 8, 13, 14).
 */

/** Absolute URL for an in-app path (the path is WITHOUT /blog). */
export const abs = (path: string): string => `${SITE.url}${path === "/" ? "" : path}`;

const OG_LOCALE: Record<Locale, string> = { en: "en_US", ar: "ar_SA" };

/** hreflang map — only languages that actually exist for this URL. */
export function languages(paths: Partial<Record<Locale, string>>): Record<string, string> {
  const out: Record<string, string> = {};
  if (paths.en) out.en = abs(paths.en);
  if (paths.ar) out.ar = abs(paths.ar);
  // x-default → English when it exists (the broadest audience), else Arabic.
  const def = paths.en ?? paths.ar;
  if (def) out["x-default"] = abs(def);
  return out;
}

export function pageMeta(opts: {
  locale: Locale;
  title: string;
  description: string;
  path: string;
  alternates: Partial<Record<Locale, string>>;
  image?: string | null;
  type?: "website" | "article";
  noindex?: boolean;
  article?: { publishedTime: string; modifiedTime: string; section?: string | null; authors?: string[] };
}): Metadata {
  const url = abs(opts.path);
  const images = opts.image ? [{ url: opts.image, width: 1200, height: 630, alt: opts.title }] : undefined;
  return {
    title: opts.title,
    description: opts.description,
    alternates: {
      canonical: url,
      languages: languages(opts.alternates),
      types: { "application/rss+xml": abs(localePath(opts.locale, "/feed.xml")) },
    },
    robots:
      opts.noindex || !SITE.indexable
        ? { index: false, follow: true }
        : { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 },
    openGraph: {
      type: opts.type ?? "website",
      url,
      title: opts.title,
      description: opts.description,
      siteName: t(opts.locale).brand,
      locale: OG_LOCALE[opts.locale],
      alternateLocale: Object.keys(opts.alternates)
        .filter((l) => l !== opts.locale)
        .map((l) => OG_LOCALE[l as Locale]),
      ...(images ? { images } : {}),
      ...(opts.article
        ? {
            publishedTime: opts.article.publishedTime,
            modifiedTime: opts.article.modifiedTime,
            section: opts.article.section ?? undefined,
            authors: opts.article.authors,
          }
        : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: opts.title,
      description: opts.description,
      ...(SITE.twitter ? { site: SITE.twitter } : {}),
      ...(images ? { images: images.map((i) => i.url) } : {}),
    },
  };
}

/** Alternates of a card/post as an in-app path map. */
export function altPaths(c: Pick<Card, "alternates">): Partial<Record<Locale, string>> {
  const out: Partial<Record<Locale, string>> = {};
  for (const a of c.alternates) out[a.locale] = localePath(a.locale, `/${encodeURIComponent(a.slug)}`);
  return out;
}

// ── JSON-LD ──────────────────────────────────────────────────────────────

const publisher = { "@id": ORG_ID };

export function blogJsonLd(locale: Locale, cards: Card[]) {
  const home = abs(localePath(locale, "/"));
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${SITE.url}#website`,
        url: SITE.url,
        name: SITE.name,
        inLanguage: ["en", "ar"],
        publisher,
        // Sitelinks search box.
        potentialAction: {
          "@type": "SearchAction",
          target: { "@type": "EntryPoint", urlTemplate: `${abs(localePath(locale, "/search"))}?q={search_term_string}` },
          "query-input": "required name=search_term_string",
        },
      },
      {
        "@type": "Blog",
        "@id": BLOG_ID,
        url: home,
        name: t(locale).brand,
        description: t(locale).tagline,
        inLanguage: locale,
        publisher,
        blogPost: cards.slice(0, 10).map((c) => ({
          "@type": "BlogPosting",
          headline: c.title,
          url: abs(localePath(locale, `/${encodeURIComponent(c.slug)}`)),
          datePublished: c.publishedAt,
          dateModified: c.updatedAt,
        })),
      },
    ],
  };
}

export function postJsonLd(locale: Locale, p: Post) {
  const url = abs(localePath(locale, `/${encodeURIComponent(p.slug)}`));
  const image = assetUrl(p.coverUrl);
  const crumbs = [
    { name: t(locale).home, url: abs(localePath(locale, "/")) },
    ...(p.categorySlug && p.categoryName
      ? [{ name: p.categoryName, url: abs(localePath(locale, `/category/${encodeURIComponent(p.categorySlug)}`)) }]
      : []),
    { name: p.title, url },
  ];
  const graph: Record<string, unknown>[] = [
    {
      "@type": "BlogPosting",
      "@id": `${url}#article`,
      mainEntityOfPage: { "@type": "WebPage", "@id": url },
      headline: p.title.slice(0, 110),
      description: p.metaDescription ?? p.excerpt,
      abstract: p.excerpt,
      ...(image ? { image: [image] } : {}),
      datePublished: p.publishedAt,
      dateModified: p.updatedAt,
      inLanguage: locale,
      wordCount: p.wordCount,
      timeRequired: `PT${p.readingMinutes}M`,
      ...(p.categoryName ? { articleSection: p.categoryName } : {}),
      author: { "@type": "Person", name: p.authorName, worksFor: publisher },
      publisher,
      isPartOf: { "@id": BLOG_ID },
      // GEO: tells answer engines which passages are safe to quote.
      speakable: { "@type": "SpeakableSpecification", cssSelector: ["h1", ".post-summary"] },
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: c.url })),
    },
  ];
  if (p.faq.length) {
    graph.push({
      "@type": "FAQPage",
      mainEntity: p.faq.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a },
      })),
    });
  }
  return { "@context": "https://schema.org", "@graph": graph };
}

export function categoryJsonLd(locale: Locale, c: Category, cards: Card[]) {
  const url = abs(localePath(locale, `/category/${encodeURIComponent(c.slug)}`));
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": url,
        url,
        name: c.name,
        description: c.description ?? undefined,
        inLanguage: locale,
        isPartOf: { "@id": BLOG_ID },
        mainEntity: {
          "@type": "ItemList",
          itemListElement: cards.map((p, i) => ({
            "@type": "ListItem",
            position: i + 1,
            url: abs(localePath(locale, `/${encodeURIComponent(p.slug)}`)),
            name: p.title,
          })),
        },
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: t(locale).home, item: abs(localePath(locale, "/")) },
          { "@type": "ListItem", position: 2, name: c.name, item: url },
        ],
      },
    ],
  };
}

/** Safe inline JSON-LD: `<` escaped so content can never close the script tag. */
export function ldJson(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
