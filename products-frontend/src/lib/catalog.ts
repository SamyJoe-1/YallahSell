/**
 * Catalog API client — typed wrappers over the backend's public GraphQL
 * catalog queries. Usable from Server Components (ISR via `next.revalidate`)
 * and from the client (locale switch refetch, live search suggestions).
 *
 * The server already serves every query from a warmed Redis document, so the
 * revalidate windows here are about saving the network hop, not the database.
 */
import { graphqlUrl } from "./site";
import { reportFault } from "./log";
import type { Locale } from "./i18n";

// ── Types (mirror backend/src/catalog/catalog.models.ts) ─────────────────────

export interface Money {
  amount: string; // decimal string — format client-side, never parseFloat for math
  currencyCode: string;
  currencySymbol?: string | null;
}

export type BadgeColor = "accent" | "brand" | "danger";

export interface ProductCard {
  id: string;
  slug: string;
  title: string;
  thumbnail?: string | null;
  badge?: string | null;
  badgeColor?: BadgeColor | null;
  price?: Money | null;
  compareAtPrice?: Money | null;
  discountPercent?: number | null;
  countryCode?: string | null;
  countryName?: string | null;
  categorySlug?: string | null;
  categoryName?: string | null;
}

export interface CategoryTile {
  id: string;
  slug: string;
  name: string;
  image?: string | null;
  icon?: string | null;
  productsCount: number;
  productsCountRounded: number;
}

export interface CountryTile {
  id: string;
  code: string;
  name: string;
  image?: string | null;
  flagSvg?: string | null;
  productsCount: number;
  productsCountRounded: number;
}

export interface CollectionTile {
  id: string;
  slug: string;
  name: string;
  image?: string | null;
  productsCount: number;
  productsCountRounded: number;
}

export interface Banner {
  id: string;
  alt?: string | null;
  image?: string | null;
  imageMobile?: string | null;
  href?: string | null;
  isExternal: boolean;
}

export interface ProductRail {
  key: string;
  badge: string;
  title: string;
  items: ProductCard[];
  totalCount: number;
}

export interface HomePage {
  banners: Banner[];
  rails: ProductRail[];
  categories: CategoryTile[];
  countries: CountryTile[];
  collections: CollectionTile[];
}

export interface ProductConnection {
  items: ProductCard[];
  pageInfo: { endCursor?: string | null; hasNextPage: boolean };
  totalCount: number;
  totalCountRounded: number;
}

export interface CatalogFacets {
  categories: CategoryTile[];
  countries: CountryTile[];
  collections: CollectionTile[];
  badges: { badge: string; title: string }[];
  minPrice: number;
  maxPrice: number;
}

export interface SearchSuggestion {
  id: string;
  slug: string;
  title: string;
  thumbnail?: string | null;
  categoryName?: string | null;
}

export type ProductSort = "DEFAULT" | "NEWEST" | "PRICE_ASC" | "PRICE_DESC";

export interface ProductsFilter {
  locale: Locale;
  categories?: string[];
  countries?: string[];
  collections?: string[];
  badges?: string[];
  minPrice?: number;
  maxPrice?: number;
  q?: string;
  sort?: ProductSort;
  after?: string;
  limit?: number;
}

// ── Transport ────────────────────────────────────────────────────────────────

/**
 * Cache tags let the backend invalidate this tier on demand.
 *
 * Redis is not the only thing between MySQL and a visitor: these fetches are
 * cached by Next for `revalidate` seconds, so an operator who fixes data in
 * SQL and flushes Redis would STILL see the old page here until the window
 * elapsed. The backend's cache-admin flush POSTs to /api/revalidate with the
 * tags below, after it has flushed and re-warmed Redis — so the regeneration
 * that follows reads a warm key instead of falling through to the database.
 *
 * Every tag is also under the umbrella tag `catalog`, so a whole-catalog flush
 * is one revalidation rather than N.
 */
export const CATALOG_TAGS = {
  home: ["catalog", "catalog:home"],
  list: ["catalog", "catalog:list"],
  facets: ["catalog", "catalog:facets"],
  search: ["catalog", "catalog:search"],
} as const;

async function gql<T>(
  query: string,
  variables: Record<string, unknown>,
  revalidate: number,
  tags: readonly string[] = [],
): Promise<T> {
  const res = await fetch(graphqlUrl(), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query, variables }),
    // Server Components: ISR-style caching of the API hop, plus tags so the
    // backend can invalidate this entry without waiting out `revalidate`.
    // In the browser `next` is ignored and this behaves as a normal fetch.
    next: { revalidate, tags: [...tags] },
  });
  if (!res.ok) throw new Error(`Catalog API ${res.status}`);
  const json = (await res.json()) as {
    data?: T;
    errors?: Array<{ message: string }>;
  };
  if (json.errors?.length) throw new Error(json.errors[0].message);
  if (!json.data) throw new Error("Catalog API returned no data");
  return json.data;
}

// ── Queries ──────────────────────────────────────────────────────────────────

const CARD_FIELDS = `
  id slug title thumbnail badge badgeColor discountPercent
  price { amount currencyCode currencySymbol }
  compareAtPrice { amount currencyCode currencySymbol }
  countryCode countryName categorySlug categoryName
`;

const HOME_QUERY = `
  query CatalogHome($locale: Locale!) {
    catalogHome(locale: $locale) {
      banners { id alt image imageMobile href isExternal }
      rails { key badge title totalCount items { ${CARD_FIELDS} } }
      categories { id slug name image icon productsCount productsCountRounded }
      countries { id code name image flagSvg productsCount productsCountRounded }
      collections { id slug name image productsCount productsCountRounded }
    }
  }
`;

const PRODUCTS_QUERY = `
  query CatalogProducts(
    $locale: Locale!, $categories: [String!], $countries: [String!],
    $collections: [String!], $badges: [String!], $minPrice: Int, $maxPrice: Int,
    $q: String, $sort: ProductSort!, $after: String, $limit: Int!
  ) {
    catalogProducts(
      locale: $locale, categories: $categories, countries: $countries,
      collections: $collections, badges: $badges, minPrice: $minPrice,
      maxPrice: $maxPrice, q: $q, sort: $sort, after: $after, limit: $limit
    ) {
      items { ${CARD_FIELDS} }
      pageInfo { endCursor hasNextPage }
      totalCount
      totalCountRounded
    }
  }
`;

const FACETS_QUERY = `
  query CatalogFacets($locale: Locale!) {
    catalogFacets(locale: $locale) {
      categories { id slug name image icon productsCount productsCountRounded }
      countries { id code name image flagSvg productsCount productsCountRounded }
      collections { id slug name image productsCount productsCountRounded }
      badges { badge title }
      minPrice
      maxPrice
    }
  }
`;

const SUGGEST_QUERY = `
  query CatalogSearchSuggest($locale: Locale!, $q: String!, $limit: Int!) {
    catalogSearchSuggest(locale: $locale, q: $q, limit: $limit) {
      id slug title thumbnail categoryName
    }
  }
`;

// ── Public API ───────────────────────────────────────────────────────────────

export const EMPTY_HOME: HomePage = {
  banners: [],
  rails: [],
  categories: [],
  countries: [],
  collections: [],
};

/**
 * Homepage document.
 *
 * Returns `{ data, error }` instead of swallowing failures into an empty
 * object. Swallowing made an unreachable API visually IDENTICAL to an empty
 * catalog — a blank page with nothing to debug, in dev and in production
 * alike. The page still renders its shell on failure (never a hard crash),
 * but the caller can now tell the two states apart and say so.
 */
export async function fetchHome(
  locale: Locale,
): Promise<{ data: HomePage; error: string | null }> {
  try {
    const data = await gql<{ catalogHome: HomePage }>(
      HOME_QUERY,
      { locale },
      60,
      CATALOG_TAGS.home,
    );
    return { data: data.catalogHome, error: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Unknown error";
    // Lands in the Next.js server log AND (best effort) the platform's admin
    // logs dashboard. Same degradation as before — the shell still renders.
    reportFault({
      code: "CATALOG_HOME_UNAVAILABLE",
      message,
      route: "/",
      source: "products-frontend:home",
    });
    return { data: EMPTY_HOME, error: message };
  }
}

export async function fetchProducts(
  filter: ProductsFilter,
): Promise<ProductConnection> {
  const data = await gql<{ catalogProducts: ProductConnection }>(
    PRODUCTS_QUERY,
    { sort: "DEFAULT", limit: 40, ...filter },
    30,
    CATALOG_TAGS.list,
  );
  return data.catalogProducts;
}

export async function fetchFacets(locale: Locale): Promise<CatalogFacets> {
  const data = await gql<{ catalogFacets: CatalogFacets }>(
    FACETS_QUERY,
    { locale },
    120,
    CATALOG_TAGS.facets,
  );
  return data.catalogFacets;
}

// ── Non-throwing server variants ─────────────────────────────────────────────
//
// The listing page degrades to an empty grid when the catalog is unreachable,
// and that is the INTENDED visitor experience — a soft "no products" beats an
// error screen for someone who is not a developer. What was wrong before is
// that the degradation was SILENT and INDISTINGUISHABLE: a dead backend and a
// filter that genuinely matches nothing produced the same page, with nothing
// written anywhere.
//
// These wrappers keep the exact same rendered outcome (empty data) while
// preserving the one bit of information that was being thrown away: WHY it is
// empty. That bit drives two things and neither is visible to a visitor —
// a log line, and a `noindex` so a crawler does not record an outage as a
// legitimately empty catalog page.

export const EMPTY_PRODUCTS: ProductConnection = {
  items: [],
  pageInfo: { endCursor: null, hasNextPage: false },
  totalCount: 0,
  totalCountRounded: 0,
};

export const EMPTY_FACETS: CatalogFacets = {
  categories: [],
  countries: [],
  collections: [],
  badges: [],
  minPrice: 0,
  maxPrice: 0,
};

export interface SafeResult<T> {
  data: T;
  /** Non-null ⇒ the emptiness is a FAILURE, not a real empty result. */
  error: string | null;
}

/** Never throws. Reports the fault, returns an empty connection. */
export async function fetchProductsSafe(
  filter: ProductsFilter,
  route = "/all-products",
): Promise<SafeResult<ProductConnection>> {
  try {
    return { data: await fetchProducts(filter), error: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Unknown error";
    reportFault({
      code: "CATALOG_PRODUCTS_UNAVAILABLE",
      message,
      route,
      source: "products-frontend:products",
    });
    return { data: EMPTY_PRODUCTS, error: message };
  }
}

/** Never throws. Reports the fault, returns empty facets. */
export async function fetchFacetsSafe(
  locale: Locale,
  route = "/all-products",
): Promise<SafeResult<CatalogFacets>> {
  try {
    return { data: await fetchFacets(locale), error: null };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Unknown error";
    reportFault({
      code: "CATALOG_FACETS_UNAVAILABLE",
      message,
      route,
      source: "products-frontend:facets",
    });
    return { data: EMPTY_FACETS, error: message };
  }
}

export async function fetchSuggestions(
  q: string,
  locale: Locale,
): Promise<SearchSuggestion[]> {
  const data = await gql<{ catalogSearchSuggest: SearchSuggestion[] }>(
    SUGGEST_QUERY,
    { q, locale, limit: 8 },
    0,
    CATALOG_TAGS.search,
  );
  return data.catalogSearchSuggest;
}

// ── Formatting helpers ───────────────────────────────────────────────────────

/** "1234.50" + SAR → "1,234.50 SAR" (or symbol when present). */
export function formatMoney(m: Money, locale: Locale): string {
  const n = Number(m.amount);
  const formatted = new Intl.NumberFormat(
    locale === "ar" ? "ar-SA" : locale === "ru" ? "ru-RU" : "en-US",
    { minimumFractionDigits: n % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 },
  ).format(n);
  return `${formatted} ${m.currencySymbol ?? m.currencyCode}`;
}

/** Marketing count: rounded figure prefixed with "+" when it differs. */
export function formatCount(
  exact: number,
  rounded: number,
  locale: Locale,
): string {
  const fmt = new Intl.NumberFormat(
    locale === "ar" ? "ar-EG" : locale === "ru" ? "ru-RU" : "en-US",
  );
  return rounded === exact ? fmt.format(exact) : `+${fmt.format(rounded)}`;
}
