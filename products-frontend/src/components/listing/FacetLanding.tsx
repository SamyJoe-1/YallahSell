/**
 * Shared implementation behind /category/…, /country/… and /collection/….
 *
 * Three routes, one behaviour — the only difference is which facet dimension
 * the path locks. Triplicating this would guarantee the three pages drift
 * apart on metadata or error handling, which is exactly the kind of drift that
 * is invisible until a crawler finds it.
 *
 * SEO CONTRACT
 * ------------
 *  - Bare landing path (`/category/perfumes`) is the canonical, indexable page.
 *  - Any refinement on top (`?country=SA`, `?sort=…`, `?q=…`) is a NOINDEX view
 *    whose canonical points back at the bare landing path. This is the standard
 *    faceted-navigation defence: it concentrates ranking on ~35 strong pages
 *    instead of scattering it across thousands of thin near-duplicates, and
 *    keeps crawl budget on pages that can actually win.
 *  - An unknown slug is a real 404 (`notFound()` BEFORE any Suspense boundary,
 *    so Next can still set the status code), never an empty listing that reads
 *    as "we have no products".
 *  - A backend failure degrades to the same soft empty state as /all-products
 *    and is reported + noindexed — an outage must never be recorded by Google
 *    as a legitimately empty category.
 */
import type { Metadata } from "next";
import { Suspense, cache } from "react";
import { notFound } from "next/navigation";
import { fetchFacetsSafe, fetchProductsSafe } from "@/lib/catalog";
import { RESOLVERS, facetPath, type FacetType } from "@/lib/facets";
import { SITE } from "@/lib/site";
import { OG_IMAGE } from "@/lib/og-meta";
import { alternatesFor, absoluteUrl, type UrlLocale } from "@/lib/routes";
import { ListingView } from "@/components/listing/ListingView";
import {
  breadcrumbNode,
  collectionPageNode,
  serializeJsonLd,
  websiteNode,
} from "@/lib/structured-data";

export interface FacetSearchParams {
  category?: string | string[];
  country?: string | string[];
  collection?: string | string[];
  badge?: string | string[];
  q?: string;
  sort?: string;
  min?: string;
  max?: string;
  page?: string;
}

const arr = (v?: string | string[]) =>
  v === undefined ? undefined : Array.isArray(v) ? v : [v];

const SORTS = new Set(["DEFAULT", "NEWEST", "PRICE_ASC", "PRICE_DESC"]);

/** True when anything narrows the page beyond the locked facet itself. */
export function isRefined(sp: FacetSearchParams): boolean {
  return Boolean(
    sp.category ||
      sp.country ||
      sp.collection ||
      sp.badge ||
      sp.q ||
      sp.min ||
      sp.max ||
      (sp.sort && sp.sort !== "DEFAULT"),
  );
}

/**
 * One load per request, shared by generateMetadata and the page body.
 * Keyed on primitives — `cache` memoises on argument identity, and the two
 * entry points are not guaranteed to receive the same objects.
 */
export const loadFacet = cache(
  async (type: FacetType, slug: string, spKey: string, locale: UrlLocale) => {
    const sp = JSON.parse(spKey) as FacetSearchParams;
    const facets = await fetchFacetsSafe(locale, facetPath(type, slug));

    // Facets unreachable ⇒ we cannot tell "unknown slug" from "backend down",
    // and answering 404 to a valid URL during an outage would ask Google to
    // drop a real page. Degrade instead: soft empty + noindex, never 404.
    let resolved = facets.error
      ? undefined
      : RESOLVERS[type](facets.data, slug);

    // Country URLs are slugged from the ENGLISH name (`/ar/country/bahrain`,
    // which is what the sitemap lists). Arabic names slugify to nothing, so the
    // slug above only matches the ISO code and every such URL was a "Not found".
    // Resolve against the English facets, then re-resolve by code for the
    // Arabic display name.
    if (!facets.error && !resolved && type === "country" && locale !== "en") {
      const en = await fetchFacetsSafe("en", facetPath(type, slug));
      const hit = en.error ? undefined : RESOLVERS.country(en.data, slug);
      if (hit) resolved = RESOLVERS.country(facets.data, hit.filterValue);
    }

    if (!facets.error && !resolved) return { notFound: true as const };

    const sort = SORTS.has(sp.sort ?? "")
      ? (sp.sort as "DEFAULT" | "NEWEST" | "PRICE_ASC" | "PRICE_DESC")
      : "DEFAULT";

    const products = await fetchProductsSafe(
      {
        locale,
        categories: type === "category" && resolved
          ? [resolved.filterValue, ...(arr(sp.category) ?? [])]
          : arr(sp.category),
        countries: type === "country" && resolved
          ? [resolved.filterValue, ...(arr(sp.country) ?? [])]
          : arr(sp.country),
        collections: type === "collection" && resolved
          ? [resolved.filterValue, ...(arr(sp.collection) ?? [])]
          : arr(sp.collection),
        badges: arr(sp.badge),
        q: sp.q || undefined,
        minPrice: sp.min ? Number(sp.min) : undefined,
        maxPrice: sp.max ? Number(sp.max) : undefined,
        sort,
        page: sp.page && /^\d+$/.test(sp.page) ? Number(sp.page) : undefined,
        limit: 40,
      },
      facetPath(type, slug),
    );

    return {
      notFound: false as const,
      facets,
      products,
      resolved,
      degraded: facets.error !== null || products.error !== null,
      refined: isRefined(sp),
    };
  },
);

export function spKeyOf(sp: FacetSearchParams): string {
  return JSON.stringify(
    Object.fromEntries(
      Object.entries(sp)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => a.localeCompare(b)),
    ),
  );
}

/**
 * Titles and descriptions, per facet type AND per locale.
 *
 * The Arabic strings are written, not translated. A Gulf seller searching for a
 * category types "الدفع عند الاستلام" and the Arabic category name the API
 * already returns — a transliterated English title would match neither.
 *
 * `name` and `count` come from the API in the requested locale, so the numbers
 * and the category names interpolated here are already localized.
 */
const TITLES: Record<UrlLocale, Record<FacetType, (name: string) => string>> = {
  en: {
    category: (n) => `${n} — Products for Dropshipping & Sourcing`,
    country: (n) => `Products in ${n} — COD Dropshipping Catalog`,
    collection: (n) => `${n} — Curated Product Collection`,
  },
  ar: {
    category: (n) => `${n} — منتجات للدروبشيبينغ والتوريد`,
    country: (n) => `منتجات في ${n} — كتالوج الدفع عند الاستلام`,
    collection: (n) => `${n} — مجموعة منتجات مختارة`,
  },
};

const DESCRIPTIONS: Record<
  UrlLocale,
  Record<FacetType, (name: string, count: number) => string>
> = {
  en: {
    category: (n, c) =>
      `Browse ${c > 0 ? `${c} ` : ""}${n.toLowerCase()} products in the YallahSell catalog — sourced, verified and ready to ship cash on delivery.`,
    country: (n, c) =>
      `${c > 0 ? `${c} ` : ""}products available for cash-on-delivery fulfilment in ${n}. Sourced, stocked and ready to ship.`,
    collection: (n, c) =>
      `${n}: ${c > 0 ? `${c} ` : ""}hand-picked products from the YallahSell catalog, ready to ship cash on delivery.`,
  },
  ar: {
    category: (n, c) =>
      `تصفّح ${c > 0 ? `${c} ` : ""}من منتجات ${n} في كتالوج يلا سيل — موردة ومفحوصة وجاهزة للشحن بالدفع عند الاستلام.`,
    country: (n, c) =>
      `${c > 0 ? `${c} ` : ""}منتج متاح للتجهيز بالدفع عند الاستلام في ${n}. موردة ومخزّنة وجاهزة للشحن.`,
    collection: (n, c) =>
      `${n}: ${c > 0 ? `${c} ` : ""}منتج مختار بعناية من كتالوج يلا سيل، جاهز للشحن بالدفع عند الاستلام.`,
  },
};

export async function facetMetadata(
  type: FacetType,
  slug: string,
  sp: FacetSearchParams,
  locale: UrlLocale,
): Promise<Metadata> {
  const result = await loadFacet(type, slug, spKeyOf(sp), locale);
  if (result.notFound) return { title: "Not found", robots: { index: false } };

  // The RESOLVED slug, not the requested one: /country/sa and
  // /country/saudi-arabia are the same page, and both must declare the name
  // form as canonical or the alias becomes a competing duplicate.
  const canonical = facetPath(type, result.resolved?.slug ?? slug);
  const name = result.resolved?.name ?? slug;
  const count = result.resolved?.productsCount ?? 0;

  // Refinements and outages are both noindex; the canonical always points at
  // the bare landing path so any link equity they attract flows there.
  const index = !result.refined && !result.degraded;

  const title = TITLES[locale][type](name);
  const description = DESCRIPTIONS[locale][type](name, count);

  return {
    title: { absolute: title },
    description,
    alternates: alternatesFor(canonical, locale),
    robots: index ? undefined : { index: false, follow: true },
    openGraph: {
      // The facet's own image when it has one, the site card otherwise. Before
      // this, a category with no image shared as a bare text row — Next drops
      // the root `opengraph-image` for any page that declares `openGraph`.
      ...OG_IMAGE,
      title,
      description,
      url: absoluteUrl(canonical, locale),
      type: "website",
      ...(result.resolved?.image ? { images: [result.resolved.image] } : {}),
    },
    twitter: { card: "summary_large_image", title, description },
  };
}

export async function FacetLanding({
  type,
  slug,
  searchParams,
  locale,
}: {
  type: FacetType;
  slug: string;
  searchParams: FacetSearchParams;
  locale: UrlLocale;
}) {
  const result = await loadFacet(type, slug, spKeyOf(searchParams), locale);

  // Before any Suspense boundary — once streaming starts Next has committed to
  // 200 and can no longer send a real 404.
  if (result.notFound) notFound();

  /**
   * Structured data for the landing page.
   *
   * ONLY ON THE UNREFINED PAGE. A filtered view is already `noindex` with its
   * canonical pointing here (see `facetMetadata`); emitting a second
   * `CollectionPage` from it would hand an engine two conflicting descriptions
   * of the same canonical URL. Same reasoning for a degraded response — markup
   * describing an empty list because the API blipped is worse than none.
   */
  const canonicalPath = facetPath(type, result.resolved?.slug ?? slug);
  const name = result.resolved?.name ?? slug;
  const showMarkup = !result.refined && !result.degraded;
  const jsonLd = showMarkup
    ? serializeJsonLd([
        websiteNode(),
        ...collectionPageNode({
          path: canonicalPath,
          locale,
          name: TITLES[locale][type](name),
          description: DESCRIPTIONS[locale][type](
            name,
            result.resolved?.productsCount ?? 0,
          ),
          // Item URLs stay in the reader's locale — a crawler following an
          // Arabic listing into English product pages is being told the two
          // locales are one site with mixed languages.
          itemUrls: result.products.data.items.map((p) =>
            absoluteUrl(`/product/${p.slug}`, locale),
          ),
        }),
        breadcrumbNode([{ name, path: canonicalPath }], locale),
      ])
    : null;

  return (
    <Suspense fallback={<FacetSkeleton />}>
      {jsonLd ? (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      ) : null}
      <ListingView
        facets={result.facets.data}
        initial={result.products.data}
        lock={
          result.resolved
            ? {
                type,
                filterValue: result.resolved.filterValue,
                slug: result.resolved.slug,
              }
            : undefined
        }
      />
    </Suspense>
  );
}

/** Same shape as the /all-products skeleton — one visual language. */
function FacetSkeleton() {
  return (
    <div className="mx-auto max-w-7xl px-3 py-5 sm:px-6 sm:py-6" aria-busy="true">
      <div className="flex gap-8">
        <div className="hidden w-64 shrink-0 space-y-4 lg:block">
          {Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-[var(--radius-md)] bg-[var(--surface-muted)]"
            />
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="mb-4 h-8 w-48 animate-pulse rounded bg-[var(--surface-muted)]" />
          <div className="mb-5 h-10 w-full animate-pulse rounded-full bg-[var(--surface-muted)]" />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4">
            {Array.from({ length: 12 }).map((_, i) => (
              <div
                key={i}
                className="aspect-[3/4] animate-pulse rounded-[var(--radius-lg)] bg-[var(--surface-muted)]"
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
