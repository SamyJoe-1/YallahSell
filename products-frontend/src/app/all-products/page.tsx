import type { Metadata } from "next";
import { Suspense } from "react";
import {
  fetchFacets,
  fetchProducts,
  type ProductSort,
} from "@/lib/catalog";
import { ListingView } from "@/components/listing/ListingView";

export const metadata: Metadata = {
  title: "All Products",
  description:
    "Every product in the ClickShare catalog — filter by category, country, collection and price.",
  alternates: { canonical: "/all-products" },
};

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

export default async function AllProductsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const sp = await searchParams;
  const sort = SORTS.has(sp.sort ?? "") ? (sp.sort as ProductSort) : "DEFAULT";

  // First page server-rendered from the URL filters (crawlable, shareable);
  // ListingView takes over for refinement. Facets and the first page load in
  // parallel; a facet failure must not blank the whole listing.
  const [facets, initial] = await Promise.all([
    fetchFacets("en").catch(() => ({
      categories: [],
      countries: [],
      collections: [],
      badges: [],
      minPrice: 0,
      maxPrice: 0,
    })),
    fetchProducts({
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
    }).catch(() => ({
      items: [],
      pageInfo: { hasNextPage: false },
      totalCount: 0,
      totalCountRounded: 0,
    })),
  ]);

  /*
   * The Suspense boundary is REQUIRED, not decorative: ListingView calls
   * useSearchParams(), and Next renders the client tree up to the nearest
   * boundary on the client. A boundary with no `fallback` defaults to `null`,
   * which means the page renders as a blank strip for as long as that takes —
   * indistinguishable from a broken page. It gets a real skeleton.
   */
  return (
    <Suspense fallback={<ListingSkeleton />}>
      <ListingView facets={facets} initial={initial} />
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
