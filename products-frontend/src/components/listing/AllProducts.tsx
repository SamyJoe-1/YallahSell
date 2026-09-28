/**
 * Shared implementation behind `/all-products` and `/ar/all-products`.
 *
 * Two routes, one behaviour. The locale is a parameter rather than a hardcoded
 * `"en"` because the catalog is translated at the API — an Arabic route that
 * fetched English documents would serve Arabic chrome around English product
 * titles, which is the worst of both: it reads as broken to a person and as
 * duplicate content to a crawler.
 */
import type { Metadata } from "next";
import { Suspense, cache } from "react";
import {
  fetchFacetsSafe,
  fetchProductsSafe,
  type FulfillmentType,
  type ProductSort,
} from "@/lib/catalog";
import { ListingView } from "@/components/listing/ListingView";
import { canonicalForSingleFacet } from "@/lib/facets";
import { alternatesFor, type UrlLocale } from "@/lib/routes";
import { OG_IMAGE } from "@/lib/og-meta";


export interface SearchParams {
  category?: string | string[];
  country?: string | string[];
  collection?: string | string[];
  badge?: string | string[];
  avail?: string | string[];
  q?: string;
  sort?: string;
  min?: string;
  max?: string;
  page?: string;
}

const arr = (v?: string | string[]) =>
  v === undefined ? undefined : Array.isArray(v) ? v : [v];

/** URL value ⇒ backend `FulfillmentType` enum value — same mapping as ListingView. */
const AVAIL_TO_FULFILLMENT: Record<string, FulfillmentType> = {
  in_house: "IN_HOUSE",
  services: "SERVICES",
};

const toFulfillmentTypes = (v?: string | string[]): FulfillmentType[] | undefined => {
  const values = arr(v);
  if (!values?.length) return undefined;
  const mapped = values.map((x) => AVAIL_TO_FULFILLMENT[x]).filter(Boolean);
  return mapped.length ? mapped : undefined;
};

const SORTS = new Set(["DEFAULT", "NEWEST", "PRICE_ASC", "PRICE_DESC"]);

/**
 * Stable primitive memo key for `load`.
 *
 * `cache()` memoises on argument IDENTITY, and generateMetadata and the page
 * body are not guaranteed to receive the same `searchParams` object. Keying on
 * a canonical string (sorted keys, so `?a=1&b=2` and `?b=2&a=1` collapse)
 * makes the hit deterministic instead of accidental.
 */
export function spKeyOf(sp: SearchParams): string {
  return JSON.stringify(
    Object.fromEntries(
      Object.entries(sp)
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => a.localeCompare(b)),
    ),
  );
}

/**
 * One load per request, shared by generateMetadata and the page body.
 *
 * React's `cache` is load-bearing here, not tidiness: both entry points need
 * the same result, and without memoisation the failure path would report the
 * same outage twice per render.
 */
const load = cache(async (spKey: string, locale: UrlLocale) => {
  const sp = JSON.parse(spKey) as SearchParams;
  const sort = SORTS.has(sp.sort ?? "") ? (sp.sort as ProductSort) : "DEFAULT";

  // Facets and the first page load in parallel; a facet failure must not blank
  // the whole listing. Neither call can throw — see fetch*Safe.
  const [facets, initial] = await Promise.all([
    fetchFacetsSafe(locale),
    fetchProductsSafe({
      locale,
      categories: arr(sp.category),
      countries: arr(sp.country),
      collections: arr(sp.collection),
      badges: arr(sp.badge),
      fulfillmentTypes: toFulfillmentTypes(sp.avail),
      q: sp.q || undefined,
      minPrice: sp.min ? Number(sp.min) : undefined,
      maxPrice: sp.max ? Number(sp.max) : undefined,
      sort,
      // Refreshing or landing on a shared link with `?page=N` must render
      // page N server-side too — otherwise the first paint shows page 1 and
      // then jumps once the client refetches.
      page: sp.page && /^\d+$/.test(sp.page) ? Number(sp.page) : undefined,
      limit: 40,
    }),
  ]);

  return { facets, initial, degraded: initial.error !== null };
});

/**
 * `noindex` ONLY when the catalog was unreachable.
 *
 * The visitor still gets the soft "no products" state — that is the right UX
 * and it is deliberately unchanged. But a 200 OK carrying an empty grid tells
 * Google "this page legitimately has no products", which is a soft-404 signal
 * that can deindex a money page over an outage that lasted minutes. A real 503
 * is not available to us: this route is `force-dynamic` and streams through a
 * <Suspense> boundary, so Next has already committed to 200 before the fetch
 * result is known. `noindex` is Next's own documented answer for exactly this
 * case, and it costs the visitor nothing.
 *
 * A genuinely empty filter result stays indexable — that IS the true answer
 * for that URL.
 */
export async function allProductsMetadata(
  searchParams: SearchParams,
  locale: UrlLocale,
): Promise<Metadata> {
  const sp = searchParams;
  const { degraded, facets } = await load(spKeyOf(sp), locale);

  /*
   * Canonicalisation against the facet landing pages.
   *
   * `/all-products?category=perfumes` and `/category/perfumes` render the same
   * result set. Left alone they compete with each other for the same query and
   * split their own ranking. So a single-facet query URL declares the pretty
   * path as its canonical, and any multi-facet refinement is noindex — the
   * standard faceted-navigation defence, concentrating authority on the ~35
   * landing pages in the sitemap instead of scattering it across combinations.
   */
  const single = canonicalForSingleFacet(facets.data, {
    categories: arr(sp.category),
    countries: arr(sp.country),
    collections: arr(sp.collection),
    badges: arr(sp.badge),
    q: sp.q,
    minPrice: sp.min ? Number(sp.min) : undefined,
    maxPrice: sp.max ? Number(sp.max) : undefined,
    sort: sp.sort,
  });
  const refined =
    !single &&
    Boolean(
      sp.category ||
        sp.country ||
        sp.collection ||
        sp.badge ||
        sp.avail ||
        sp.q ||
        sp.min ||
        sp.max ||
        (sp.sort && sp.sort !== "DEFAULT"),
    );

  const title = TITLE[locale];
  const description = DESCRIPTION[locale];

  /*
   * The hreflang set is declared even when this URL is noindex'd.
   *
   * A refined view canonicalises to its landing page, and the LANDING page is
   * what the alternates describe — so the pair stays reciprocal no matter which
   * refinement a crawler happened to reach first. Dropping the alternates on
   * refined URLs instead would leave the Arabic and English landing pages
   * discoverable only from the sitemap.
   */
  const canonicalPath = single ?? "/all-products";

  return {
    title: { absolute: title },
    description,
    alternates: alternatesFor(canonicalPath, locale),
    openGraph: {
      ...OG_IMAGE,
      type: "website",
      title,
      description,
    },
    twitter: { card: "summary_large_image", title, description },
    ...(degraded || refined
      ? { robots: { index: false, follow: true } }
      : {}),
  };
}

/**
 * Listing copy, per locale. Written rather than translated: the Arabic query
 * for this page is "جميع المنتجات" / "منتجات الجملة", not a transliteration of
 * "All Products".
 */
const TITLE: Record<UrlLocale, string> = {
  en: "All Products — Sourcing & Dropshipping Catalog · YallahSell",
  ar: "جميع المنتجات — كتالوج التوريد والدروبشيبينغ | يلا سيل",
};

const DESCRIPTION: Record<UrlLocale, string> = {
  en: "Every product in the YallahSell catalog — filter by category, country, collection and price. Sourced, stocked and ready to ship cash on delivery.",
  ar: "كل منتجات كتالوج يلا سيل — صنّف حسب الفئة والدولة والمجموعة والسعر. منتجات موردة ومخزّنة وجاهزة للشحن بالدفع عند الاستلام.",
};

export async function AllProducts({
  searchParams,
  locale,
}: {
  searchParams: SearchParams;
  locale: UrlLocale;
}) {
  const { facets, initial } = await load(spKeyOf(searchParams), locale);

  /*
   * The Suspense boundary is REQUIRED, not decorative: ListingView calls
   * useSearchParams(), and Next renders the client tree up to the nearest
   * boundary on the client. A boundary with no `fallback` defaults to `null`,
   * which means the page renders as a blank strip for as long as that takes —
   * indistinguishable from a broken page. It gets a real skeleton.
   */
  return (
    <Suspense fallback={<ListingSkeleton />}>
      <ListingView facets={facets.data} initial={initial.data} />
    </Suspense>
  );
}

/** Layout-accurate placeholder: sidebar + toolbar + a grid of card blocks. */
function ListingSkeleton() {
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
