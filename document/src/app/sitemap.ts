import type { MetadataRoute } from "next";
import { allPages } from "@/content/registry";
import { LOCALES } from "@/lib/locale";

const BASE = process.env.NEXT_PUBLIC_DOCS_URL ?? "http://localhost:3003";

/**
 * Every public URL on this site, both languages, each declaring the other.
 *
 * A sitemap listing only English would leave the Arabic half of the site to be
 * discovered by crawl luck. The `alternates.languages` block is what tells a
 * search engine the two URLs are the same document, so neither cannibalises
 * the other's ranking.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return allPages().flatMap((page) =>
    LOCALES.map((locale) => ({
      url: page.slug ? `${BASE}/${locale}/${page.slug}` : `${BASE}/${locale}`,
      changeFrequency: "monthly" as const,
      // The overview is the entry point; everything else is equal below it.
      priority: page.slug === "" ? 1 : 0.7,
      alternates: {
        languages: Object.fromEntries(
          LOCALES.map((alt) => [
            alt,
            page.slug ? `${BASE}/${alt}/${page.slug}` : `${BASE}/${alt}`,
          ]),
        ),
      },
    })),
  );
}
