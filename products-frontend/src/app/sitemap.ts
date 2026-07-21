import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";
import { fetchFacetsSafe } from "@/lib/catalog";
import { categoryPath, countryPath, collectionPath } from "@/lib/facets";

/**
 * Public URL map.
 *
 * WHAT IS IN HERE
 * ---------------
 * Every indexable page this app owns: the homepage, the full listing, and one
 * landing page per category, country and collection. These are generated from
 * live catalog data, so a category added straight to MySQL appears here on the
 * next revalidation without anyone editing this file.
 *
 * WHAT IS DELIBERATELY NOT
 * ------------------------
 *  - Product detail URLs. `/product/[slug]` is still a `ComingSoon`
 *    placeholder carrying `robots: { index: false }`, and robots.txt disallows
 *    the prefix. Submitting thousands of URLs that are simultaneously blocked
 *    and non-indexable fills Search Console with "Submitted URL blocked by
 *    robots.txt" and spends crawl budget on placeholders — measurably worse
 *    than omitting them. The backend already exposes `slugsForSitemap` for the
 *    day the real page ships; wiring it is then a few lines here.
 *  - Filter COMBINATIONS (`?category=x&country=y`). Those are noindex with a
 *    canonical pointing at their landing page — listing them would invite
 *    crawling of thin near-duplicates and dilute the pages that can rank.
 *
 * FAILURE BEHAVIOUR
 * -----------------
 * If the catalog is unreachable the static routes are still emitted rather
 * than throwing. A sitemap that 500s teaches Google to fetch it less often; a
 * temporarily short one costs nothing and self-heals. The failure is already
 * logged by fetchFacetsSafe.
 */
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: SITE.url, lastModified: now, changeFrequency: "daily", priority: 1 },
    {
      url: `${SITE.url}/all-products`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.9,
    },
  ];

  const { data, error } = await fetchFacetsSafe("en", "/sitemap.xml");
  if (error) return staticRoutes;

  return [
    ...staticRoutes,
    ...data.categories.map((c) => ({
      url: `${SITE.url}${categoryPath(c)}`,
      lastModified: now,
      changeFrequency: "daily" as const,
      priority: 0.8,
    })),
    ...data.countries.map((c) => ({
      url: `${SITE.url}${countryPath(c)}`,
      lastModified: now,
      changeFrequency: "daily" as const,
      priority: 0.7,
    })),
    ...data.collections.map((c) => ({
      url: `${SITE.url}${collectionPath(c)}`,
      lastModified: now,
      changeFrequency: "weekly" as const,
      priority: 0.6,
    })),
  ];
}
