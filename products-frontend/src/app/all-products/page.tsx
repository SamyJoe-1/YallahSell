import type { Metadata } from "next";
import { Suspense, cache } from "react";
import {
  fetchFacetsSafe,
  fetchProductsSafe,
  type ProductSort,
} from "@/lib/catalog";
import { ListingView } from "@/components/listing/ListingView";
import { canonicalForSingleFacet } from "@/lib/facets";

/*
 * Deliberately NOT `export const revalidate`.
 *
 * This route's entire output is a function of its query string — category,
 * country, collection, badge, price, q, sort. A route segment revalidate is a
 * directive for a page that HAS a cacheable static form, and this one does not:
 * there is no single "the /all-products page" to revalidate, there is one per
 * filter combination.
 *
 * The caching that matters here happens a layer down and is already in place:
 * `fetchProducts` / `fetchFacets` cache the API hop per argument set, and the
 * backend serves both from a warmed Redis document. So the DB is not touched
 * per request either way — but the page stays correctly dynamic.
 */
export const dynamic = "force-dynamic";

interface SearchParams {
  category?: string | string[];
  country?: string | string[];
  collection?: string | string[];
  badge?: string | string[];
  q?: string;
  sort?: string;
  min?: string;
  max?: string;
}

const arr = (v?: string | string[]) =>
  v === undefined ? undefined : Array.isArray(v) ? v : [v];

const SORTS = new Set(["DEFAULT", "NEWEST", "PRICE_ASC", "PRICE_DESC"]);

/**
 * Stable primitive memo key for `load`.
 *
 * `cache()` memoises on argument IDENTITY, and generateMetadata and the page
 * body are not guaranteed to receive the same `searchParams` object. Keying on
 * a canonical string (sorted keys, so `?a=1&b=2` and `?b=2&a=1` collapse)
 * makes the hit deterministic instead of accidental.
 */
function spKeyOf(sp: SearchParams): string {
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
const load = cache(async (spKey: string) => {
  const sp = JSON.parse(spKey) as SearchParams;
  const sort = SORTS.has(sp.sort ?? "") ? (sp.sort as ProductSort) : "DEFAULT";

  // Facets and the first page load in parallel; a facet failure must not blank
  // the whole listing. Neither call can throw — see fetch*Safe.
  const [facets, initial] = await Promise.all([
    fetchFacetsSafe("en"),
    fetchProductsSafe({
      locale: "en",
      categories: arr(sp.category),
      countries: arr(sp.country),
      collections: arr(sp.collection),
      badges: arr(sp.badge),
      q: sp.q || undefined,
      minPrice: sp.min ? Number(sp.min) : undefined,
      maxPrice: sp.max ? Number(sp.max) : undefined,
      sort,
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
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}): Promise<Metadata> {
  const sp = await searchParams;
  const { degraded, facets } = await load(spKeyOf(sp));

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
        sp.q ||
        sp.min ||
        sp.max ||
        (sp.sort && sp.sort !== "DEFAULT"),
    );

  return {
    title: "All Products",
    description:
      "Every product in the ClickShare catalog — filter by category, country, collection and price.",
    alternates: { canonical: single ?? "/all-products" },
    ...(degraded || refined
      ? { robots: { index: false, follow: true } }
      : {}),
  };
}

export default async function AllProductsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { facets, initial } = await load(spKeyOf(await searchParams));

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
