import type { MetadataRoute } from "next";
import { SITE } from "@/lib/site";
import { fetchFacetsSafe, fetchSitemapSlugs } from "@/lib/catalog";
import { categoryPath, countryPath, collectionPath } from "@/lib/facets";
import { URL_LOCALES, absoluteUrl, languagesFor } from "@/lib/routes";
import { fetchStoreSitemap } from "@/lib/landing";

/**
 * Public URL map.
 *
 * WHAT IS IN HERE
 * ---------------
 * Every indexable page this app owns: the homepage, the full listing, one
 * landing page per category, country and collection, and every publicly listed
 * product. All of it is generated from live catalog data, so a category or a
 * product added straight to MySQL appears here on the next revalidation
 * without anyone editing this file.
 *
 * PRODUCTS WERE MISSING UNTIL NOW, and it was not a judgement call that aged
 * badly — it was correct while `/product/[slug]` was a `ComingSoon` stub, and
 * it simply never got revisited when the real page shipped. The stub is gone,
 * the page carries `Product` structured data, and robots.txt no longer blocks
 * the prefix, so the URLs belong here.
 *
 * WHAT IS DELIBERATELY NOT
 * ------------------------
 * Filter COMBINATIONS (`?category=x&country=y`). Those are noindex with a
 * canonical pointing at their landing page — listing them would invite
 * crawling of thin near-duplicates and dilute the pages that can rank.
 *
 * SIZE
 * ----
 * Sitemaps cap at 50,000 URLs / 50MB. Every page is listed once PER LOCALE, so
 * the catalog ceiling is half the URL cap — ~25k products today, and a third of
 * it the day `/ru` is enabled. `<xhtml:link>` children do not count toward the
 * URL limit but do count toward the 50MB one; at this entry size the URL count
 * binds first. Splitting into a sitemap index is the fix when the total
 * approaches 45k — not today, but the guard below is what will tell us,
 * instead of Search Console.
 *
 * FAILURE BEHAVIOUR
 * -----------------
 * If the catalog is unreachable the static routes are still emitted rather
 * than throwing. A sitemap that 500s teaches Google to fetch it less often; a
 * temporarily short one costs nothing and self-heals. Both fetchers report
 * their own faults and degrade to empty.
 */
export const revalidate = 3600;

// Not prerendered at build time: no backend is reachable inside `docker build`,
// so a baked copy would capture a failed catalog fetch. See app/page.tsx for
// the full account. fetchCache keeps the fetch-level caching force-dynamic
// would otherwise disable.
export const dynamic = "force-dynamic";
export const fetchCache = "default-cache";


/** Sitemap protocol hard limit. Exceeding it invalidates the whole file. */
const MAX_URLS = 50_000;

/**
 * One entry PER LOCALE per page, each carrying the full alternates set.
 *
 * The set includes the URL's own locale: Next does not add a self-referencing
 * `<xhtml:link>` for the `<loc>` it is describing, and a cluster whose members
 * do not list themselves is discarded whole — the most common way a
 * correct-looking hreflang setup produces nothing at all.
 */
function localized(
  path: string,
  now: Date,
  changeFrequency: "daily" | "weekly",
  priority: number,
  lastModified: Date = now,
): MetadataRoute.Sitemap {
  const languages = languagesFor(path);
  return URL_LOCALES.map((locale) => ({
    url: absoluteUrl(path, locale),
    lastModified,
    changeFrequency,
    priority,
    alternates: { languages },
  }));
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    ...localized("/", now, "daily", 1),
    ...localized("/all-products", now, "daily", 0.9),
  ];

  // Independent: a facets outage must not cost us the product URLs, and vice
  // versa. Both already degrade to empty rather than throwing.
  const [facets, products, stores] = await Promise.all([
    fetchFacetsSafe("en", "/sitemap.xml"),
    fetchSitemapSlugs(),
    fetchStoreSitemap(),
  ]);

  const facetRoutes: MetadataRoute.Sitemap = facets.error
    ? []
    : [
        ...facets.data.categories.flatMap((c) =>
          localized(categoryPath(c), now, "daily", 0.8),
        ),
        ...facets.data.countries.flatMap((c) =>
          localized(countryPath(c), now, "daily", 0.7),
        ),
        ...facets.data.collections.flatMap((c) =>
          localized(collectionPath(c), now, "weekly", 0.6),
        ),
      ];

  // Real `lastModified` per product, not `now`. A sitemap that claims every URL
  // changed on every regeneration is one Google learns to ignore — and then the
  // one product that genuinely changed gets recrawled no sooner than the rest.
  const productRoutes: MetadataRoute.Sitemap = products.flatMap((p) =>
    localized(`/product/${p.slug}`, now, "weekly", 0.7, new Date(p.updatedAt)),
  );

  // 083/084 — merchant stores: home, categories, product pages. ONE entry each, no
  // locale alternates: a store and its pages are in the merchant's one
  // language, with no `/ar` mirror (see `app/lp/[slug]/page.tsx`).
  const storeRoutes: MetadataRoute.Sitemap = stores.map((s) => ({
    url: `${SITE.url}${s.path}`,
    lastModified: new Date(s.updatedAt),
    changeFrequency: "weekly",
    priority: s.path.startsWith("/s/") ? 0.6 : 0.5,
  }));

  const all = [...staticRoutes, ...facetRoutes, ...productRoutes, ...storeRoutes];

  // Truncating is the least-bad option: a 50,001-URL file is rejected whole,
  // so the alternative to dropping the tail is submitting nothing at all.
  // Static and facet routes come first precisely so the pages that rank are
  // never the ones cut.
  if (all.length > MAX_URLS) {
    console.warn(
      `[sitemap] ${all.length} URLs exceeds the ${MAX_URLS} protocol limit — ` +
        `truncated. Split into a sitemap index.`,
    );
    return all.slice(0, MAX_URLS);
  }

  return all;
}
