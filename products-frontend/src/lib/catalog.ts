/**
 * Catalog API client — typed wrappers over the backend's public GraphQL
 * catalog queries. Usable from Server Components (ISR via `next.revalidate`)
 * and from the client (locale switch refetch, live search suggestions).
 *
 * The server already serves every query from a warmed Redis document, so the
 * revalidate windows here are about saving the network hop, not the database.
 */
import { SITE, graphqlUrl } from "./site";
import { reportFault } from "./log";
import type { Locale } from "./i18n";
import { currencyLabel } from "./currency";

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

// ── Product detail ───────────────────────────────────────────────────────────

/**
 * Resolved by the SERVER, never guessed here. A colour name cannot be turned
 * into a colour by code, so a group only arrives as `swatch` when its values
 * actually carry hex values.
 */
export type VarietyKind = "swatch" | "chip" | "image";

export interface VarietyValue {
  value: string;
  label: string;
  hex?: string | null;
  hex2?: string | null;
  image?: string | null;
}

export interface VarietyGroup {
  key: string;
  label: string;
  kind: VarietyKind;
  values: VarietyValue[];
}

export interface SkuSelection {
  key: string;
  value: string;
}

export interface ProductSku {
  id: string;
  code: string;
  /** `color:black|size:m` — matched against picker state as a map key. */
  varietyKey: string;
  selection: SkuSelection[];
  traderPrice: Money;
  costToDoor: Money;
  suggestedMin: Money;
  suggestedMax: Money;
  stock: number;
  inStock: boolean;
  /**
   * "On request" gate (023). TRUE = nobody has ever saved a real stock figure
   * for this SKU — `stock`/`inStock` are meaningless placeholders (still 0)
   * and the buy box must render "On Request" instead of a unit count.
   */
  onRequest: boolean;
  /**
   * Resolved "show price" decision (SKU override, else the product's
   * default). FALSE = do not render traderPrice/costToDoor/suggestedMin/Max —
   * show the "contact our Account Managers" widget instead.
   */
  showPrice: boolean;
  /** Private Information view only: the merchant's own up-sell / cross-sell. */
  upSellPrice?: Money | null;
  crossSells?: Array<{ code: string; unitPrice: Money }> | null;
  /**
   * The lane THIS variant travels. Two SKUs in one country offer are routinely
   * two different lanes — one arriving from abroad, one already in-country —
   * so dispatch/delivery must be read here, not off the offer. Never null: the
   * server resolves the offer's lane as the fallback.
   */
  logistics: OfferLogistics;
}

export interface OfferLogistics {
  shipsFromCode: string;
  shipsFromName: string;
  dispatchDays?: string | null;
  deliveryDays?: string | null;
  domestic: boolean;
}

export interface CountryOffer {
  countryCode: string;
  countryName: string;
  flagSvg?: string | null;
  currencyCode: string;
  currencySymbol?: string | null;
  /** Local units per 1 USD (decimal string). Absent for USD countries. */
  usdRate?: string | null;
  /** Call centre + delivery, already summed server-side. Never split here. */
  fulfillmentFee: Money;
  logistics: OfferLogistics;
  availableUnits: number;
  skus: ProductSku[];
}

export interface ProductDetail {
  id: string;
  slug: string;
  title: string;
  description?: string | null;
  thumbnail?: string | null;
  images: string[];
  video?: string | null;
  badge?: string | null;
  badgeColor?: BadgeColor | null;
  categorySlug?: string | null;
  categoryName?: string | null;
  varieties: VarietyGroup[];
  specs: SkuSelection[];
  offers: CountryOffer[];
  /**
   * Drives the Dropshipping/Services tab default and gating on the product
   * page (see `ProductView.tsx`). Now exposed by `ProductDetail` and
   * requested in `PRODUCT_QUERY` below.
   */
  isDropshipping?: boolean;
  /** TRUE only on the unlisted `/p/<token>/<slug>` document → Information tab. */
  privateView?: boolean | null;
}

export interface SearchSuggestion {
  id: string;
  slug: string;
  title: string;
  thumbnail?: string | null;
  categoryName?: string | null;
}

export type ProductSort = "DEFAULT" | "NEWEST" | "PRICE_ASC" | "PRICE_DESC";

/**
 * "In House" = `isDropshipping === true`, "Services" = `isDropshipping ===
 * false`. Empty/undefined = no filter (both shown) — matches the backend's
 * default, no-filter behavior on this dimension.
 *
 * Confirmed against the real `FulfillmentType` GraphQL enum
 * (`backend/src/catalog/dto/catalog.inputs.ts` /
 * `ProductsArgs.fulfillmentTypes`) — name and values match exactly.
 */
export type FulfillmentType = "IN_HOUSE" | "SERVICES";

export interface ProductsFilter {
  locale: Locale;
  categories?: string[];
  countries?: string[];
  collections?: string[];
  badges?: string[];
  fulfillmentTypes?: FulfillmentType[];
  minPrice?: number;
  maxPrice?: number;
  q?: string;
  sort?: ProductSort;
  after?: string;
  /** 1-based. Wins over `after` server-side — see `ProductsArgs.page`. */
  page?: number;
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
 *
 * MUST stay in sync with `ALLOWED_TAGS` in `app/api/revalidate/route.ts` — a
 * tag attached here but missing there is dropped silently.
 */
export const CATALOG_TAGS = {
  home: ["catalog", "catalog:home"],
  list: ["catalog", "catalog:list"],
  facets: ["catalog", "catalog:facets"],
  search: ["catalog", "catalog:search"],
  product: ["catalog", "catalog:product"],
  sitemap: ["catalog", "catalog:sitemap"],
} as const;

/**
 * How long a cached API response may live here WITHOUT being told to refresh.
 *
 * These are measured in HOURS rather than seconds, and that is only safe
 * because of what now feeds them. Every admin write in the backend publishes
 * to /api/revalidate in its own flow (see `StorefrontPublisherService`), so an
 * edit reaches this tier a second or two after Save. Before that wiring
 * existed, `revalidate` was the ONLY thing that made an edit visible here —
 * which is why it had to be 30-120s, and why every visitor was paying to
 * re-fetch a catalog that had not changed since the last one.
 *
 * Push invalidation is the freshness mechanism. These numbers are the backstop
 * for a publish that never arrived (storefront restarting, network blip).
 *
 * ⚠️ Do NOT lower these back to seconds while the push exists. Two mechanisms
 * doing one job means the cheap one looks redundant, gets deleted, and the
 * regression shows up as a hosting bill rather than a bug report.
 */
/** 1 hour — homepage and product lists. */
const WINDOW_SHORT = 3_600;
/** 6 hours — reference-shaped data: facets and product documents. */
const WINDOW_LONG = 21_600;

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
    //
    // `revalidate: 0` opts a call OUT of Next's fetch Data Cache entirely
    // (`cache: "no-store"`) — see `fetchProducts` for why the combinatorial
    // listing query needs this while every other catalog query keeps caching.
    ...(revalidate > 0
      ? { next: { revalidate, tags: [...tags] } }
      : { cache: "no-store" as const }),
  });
  if (!res.ok) throw new Error(`Catalog API ${res.status}`);
  const json = (await res.json()) as {
    data?: T;
    errors?: Array<{ message: string }>;
  };

  // ── ▲ A GRAPHQL FAILURE ARRIVES AS HTTP 200. ──────────────────────────────
  //
  // That is the protocol, not a bug in the API: the error lives in the JSON
  // body while the status line still reads OK. Next's data cache only inspects
  // the STATUS, so it happily stores a body that says
  // `{"errors":[{"message":"column ... does not exist"}]}` and serves it back
  // for the full `revalidate` window — up to SIX HOURS for facets.
  //
  // On 2026-08-24 that turned a database fault into an outage that outlived
  // its own cause by hours: the DB was repaired, every probe was green, and
  // the storefront kept replaying the cached error without ever calling the
  // backend again — which ALSO meant the backend logged nothing, because it
  // was never contacted.
  //
  // So a poisoned entry must be evicted the moment it is recognised. It cannot
  // be done inline: `revalidateTag` throws if called during a render pass, and
  // this function runs inside Server Components. It goes through this app's own
  // /api/revalidate route handler instead, where the call is legal.
  //
  // Fire-and-forget and fully swallowed — the caller still gets the throw
  // below, which is what surfaces the fault. Failing to clean the cache must
  // never mask the error that prompted it.
  if (json.errors?.length) {
    if (tags.length) void purgePoisonedEntry(tags);
    throw new Error(json.errors[0].message);
  }

  if (!json.data) throw new Error("Catalog API returned no data");
  return json.data;
}

/**
 * Evict cache entries that captured a GraphQL error response.
 *
 * Server-side only: there is no Next data cache in the browser to purge, and
 * the shared secret must never reach a client bundle.
 */
async function purgePoisonedEntry(tags: readonly string[]): Promise<void> {
  if (typeof window !== "undefined") return;

  const secret = process.env.NEXT_REVALIDATE_SECRET;
  if (!secret) return;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);
    try {
      await fetch(`${SITE.url}/api/revalidate`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${secret}`,
        },
        body: JSON.stringify({ tags: [...tags] }),
        cache: "no-store",
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  } catch {
    // Best effort. The TTL remains the backstop; the throw above is what the
    // caller acts on. Logging here would add noise to an already-failing path.
  }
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
    # bf-2026: new body = new fetch-cache key (old 4-slide copy is orphaned)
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
    $collections: [String!], $badges: [String!], $fulfillmentTypes: [FulfillmentType!],
    $minPrice: Int, $maxPrice: Int,
    $q: String, $sort: ProductSort!, $after: String, $page: Int, $limit: Int!
  ) {
    catalogProducts(
      locale: $locale, categories: $categories, countries: $countries,
      collections: $collections, badges: $badges, fulfillmentTypes: $fulfillmentTypes,
      minPrice: $minPrice,
      maxPrice: $maxPrice, q: $q, sort: $sort, after: $after, page: $page, limit: $limit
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

const SITEMAP_QUERY = `
  query CatalogSitemapSlugs($afterId: Int!, $take: Int!) {
    catalogSitemapSlugs(afterId: $afterId, take: $take) {
      id
      slug
      updatedAt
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

const PRODUCT_QUERY = `
  query CatalogProduct($slug: String!, $locale: Locale!) {
    catalogProduct(slug: $slug, locale: $locale) {
      id slug title description thumbnail images video
      badge badgeColor categorySlug categoryName isDropshipping
      varieties { key label kind values { value label hex hex2 image } }
      specs { key value }
      offers {
        countryCode countryName flagSvg currencyCode currencySymbol usdRate
        availableUnits
        fulfillmentFee { amount currencyCode currencySymbol }
        logistics { shipsFromCode shipsFromName dispatchDays deliveryDays domestic }
        skus {
          id code varietyKey stock inStock onRequest showPrice
          selection { key value }
          traderPrice   { amount currencyCode currencySymbol }
          costToDoor    { amount currencyCode currencySymbol }
          suggestedMin  { amount currencyCode currencySymbol }
          suggestedMax  { amount currencyCode currencySymbol }
          logistics { shipsFromCode shipsFromName dispatchDays deliveryDays domestic }
        }
      }
    }
  }
`;

// Same selection as PRODUCT_QUERY, different root field: the private document
// is the identical `ProductDetail`, only its gate and SKU set differ.
const PRIVATE_PRODUCT_QUERY = PRODUCT_QUERY.replace(
  /query CatalogProduct\(\$slug: String!, \$locale: Locale!\)\s*\{\s*catalogProduct\(slug: \$slug, locale: \$locale\)/,
  "query CatalogPrivateProduct($token: String!, $slug: String!, $locale: Locale!) { catalogPrivateProduct(token: $token, slug: $slug, locale: $locale)",
)
  // The merchant's Information tab: view flag + up-sell / cross-sell per SKU.
  .replace("id slug title description", "id slug privateView title description")
  .replace(
    "id code varietyKey stock inStock onRequest showPrice",
    "id code varietyKey stock inStock onRequest showPrice upSellPrice { amount currencyCode currencySymbol } crossSells { code unitPrice { amount currencyCode currencySymbol } }",
  );
if (
  PRIVATE_PRODUCT_QUERY === PRODUCT_QUERY ||
  !PRIVATE_PRODUCT_QUERY.includes("privateView") ||
  !PRIVATE_PRODUCT_QUERY.includes("crossSells")
) {
  // Fail at import, not at the first hidden-product click.
  throw new Error("PRIVATE_PRODUCT_QUERY derivation no longer matches PRODUCT_QUERY");
}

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
      WINDOW_SHORT,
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
  // `revalidate: 0` — NOT `WINDOW_SHORT` — is deliberate here, unlike every
  // other catalog query. Next's fetch Data Cache keys every call to this one
  // GraphQL URL by less than the full request: two `catalogProducts` calls
  // with different filter variables were observed colliding onto the SAME
  // cache slot, so a shopper filtering by category could be served another
  // shopper's (or the unfiltered) totalCount while the actual item list was
  // right — silent wrong data, not a miss. The listing query's keyspace is
  // also unbounded (one entry per filter combination, per doctrine's
  // "combinatorial" tier) where that collision risk is worst. The backend's
  // own Redis cache (correctly keyed per filter, see CatalogService.products)
  // already does this caching job correctly, so skipping Next's redundant
  // layer here costs nothing but a hop that was wrong anyway.
  const data = await gql<{ catalogProducts: ProductConnection }>(
    PRODUCTS_QUERY,
    { sort: "DEFAULT", limit: 40, ...filter },
    0,
    CATALOG_TAGS.list,
  );
  return data.catalogProducts;
}

export async function fetchFacets(locale: Locale): Promise<CatalogFacets> {
  const data = await gql<{ catalogFacets: CatalogFacets }>(
    FACETS_QUERY,
    { locale },
    WINDOW_LONG,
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

export interface SitemapEntry {
  id: number;
  slug: string;
  /** ISO-8601 — becomes `<lastmod>`. */
  updatedAt: string;
}

/**
 * Every indexable product slug, walked in keyset pages.
 *
 * WHY PAGED. The resolver caps `take` at 5000 because it is an anonymous
 * endpoint. A catalog past that ceiling would silently emit a truncated
 * sitemap — the worst failure mode here, because it looks like it worked. So
 * the loop keeps asking until a short page proves the end was reached.
 *
 * `MAX_PAGES` is a circuit breaker, not a limit: it bounds the damage if the
 * resolver ever stops advancing `afterId` (a backend regression would
 * otherwise spin this forever during a sitemap request).
 *
 * NEVER THROWS. A sitemap route that 500s teaches Google to fetch it less
 * often; a temporarily short one costs nothing and self-heals on the next
 * revalidation. Partial results are kept — a page that already loaded is still
 * worth submitting.
 */
export async function fetchSitemapSlugs(): Promise<SitemapEntry[]> {
  const PAGE = 1000;
  const MAX_PAGES = 200;

  const out: SitemapEntry[] = [];
  let afterId = 0;

  for (let page = 0; page < MAX_PAGES; page++) {
    let batch: SitemapEntry[];
    try {
      const data = await gql<{ catalogSitemapSlugs: SitemapEntry[] }>(
        SITEMAP_QUERY,
        { afterId, take: PAGE },
        WINDOW_SHORT,
        CATALOG_TAGS.sitemap,
      );
      batch = data.catalogSitemapSlugs;
    } catch (e) {
      reportFault({
        code: "CATALOG_SITEMAP_UNAVAILABLE",
        message: e instanceof Error ? e.message : "Unknown error",
        route: "/sitemap.xml",
        source: "products-frontend:sitemap",
      });
      break;
    }

    out.push(...batch);
    if (batch.length < PAGE) break;

    const last = batch[batch.length - 1].id;
    // Guard against a resolver that stops advancing: without this the loop
    // would re-request the same page until MAX_PAGES and emit duplicates.
    if (last <= afterId) break;
    afterId = last;
  }

  return out;
}

// ── Formatting helpers ───────────────────────────────────────────────────────

/**
 * "1234.50" + SAR → "1,234.50 SAR" (or symbol when present).
 *
 * `round` collapses the figure to a whole unit — 11222.20 → 11222,
 * 11222.80 → 11223 — for surfaces where a trailing ".00"/".20" is noise rather
 * than information (the cost breakdown: nobody prices to the fil). It is opt-in
 * per call site, NOT the default: a product card price that silently lost its
 * decimals would be a different number than the one the seller is charged.
 *
 * Rounding happens on the parsed value, so the currency suffix and locale
 * grouping are unaffected.
 */
export function formatMoney(
  m: Money,
  locale: Locale,
  opts?: { round?: boolean; oneDecimal?: boolean },
): string {
  const raw = Number(m.amount);
  // `oneDecimal`: at most ONE decimal, and none when it would be ".0" —
  // 1.50 → 1.5, 4.00 → 4, 135312253.421 → 135312253.4. Used by the cost
  // breakdown's unit cost / operation fee / floor price so the three figures
  // always add up on screen.
  const n = opts?.oneDecimal
    ? Math.round(raw * 10) / 10
    : opts?.round
      ? Math.round(raw)
      : raw;
  const formatted = new Intl.NumberFormat(
    locale === "ar" ? "ar-SA" : locale === "ru" ? "ru-RU" : "en-US",
    opts?.oneDecimal
      ? { minimumFractionDigits: 0, maximumFractionDigits: 1 }
      : { minimumFractionDigits: n % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 },
  ).format(n);
  return `${formatted} ${currencyLabel(m.currencyCode, m.currencySymbol, locale)}`;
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

/**
 * Product detail document — the entire page in one request.
 *
 * Returns null for an unknown slug AND for a product that is not publicly
 * listed; the page renders its 404 for both. That equivalence is deliberate:
 * a direct URL must not be able to confirm that a private (`seller_owned`)
 * product exists.
 *
 * Every selling country ships in this one payload, which is what lets the
 * country chip be local state on the client instead of a refetch.
 */
export async function fetchProduct(
  slug: string,
  locale: Locale,
): Promise<ProductDetail | null> {
  try {
    const data = await gql<{ catalogProduct: ProductDetail | null }>(
      PRODUCT_QUERY,
      { slug, locale },
      WINDOW_LONG,
      CATALOG_TAGS.product,
    );
    return data.catalogProduct;
  } catch (e) {
    const message = e instanceof Error ? e.message : "Unknown error";
    reportFault({
      code: "CATALOG_PRODUCT_UNAVAILABLE",
      message,
      route: `/product/${slug}`,
      source: "products-frontend:product",
    });
    // Rethrow: unlike the homepage, there is no meaningful shell to degrade to
    // here. A silent null would render "product not found" for what is really
    // an API outage — the worst possible message to show a seller.
    throw e;
  }
}

/**
 * Unlisted product view behind `/p/<token>`. Same document shape as
 * `fetchProduct`; null for a forged token OR an ineligible product. Same 6h
 * fetch cache + `catalog:product` tag, so an admin edit revalidates it too.
 */
export async function fetchPrivateProduct(
  token: string,
  slug: string,
  locale: Locale,
): Promise<ProductDetail | null> {
  const data = await gql<{ catalogPrivateProduct: ProductDetail | null }>(
    PRIVATE_PRODUCT_QUERY,
    { token, slug, locale },
    // No Next fetch cache: private links are low-traffic, and the API already
    // caches this document in Redis (invalidated on every catalog write). A
    // second 5-min layer here made stock/price edits invisible for minutes.
    0,
    CATALOG_TAGS.product,
  );
  return data.catalogPrivateProduct;
}

export interface ServiceRequestPayload {
  name: string;
  phone: string;
  email?: string;
  wantsLogistics: boolean;
  wantsCallcenter: boolean;
  productSlug?: string;
  countryCode?: string;
  locale: Locale;
}

const SERVICE_REQUEST_MUTATION = `
  mutation SubmitServiceRequest($input: ServiceRequestInput!) {
    submitServiceRequest(input: $input) { id duplicate }
  }
`;

/**
 * "Services" tab lead submission — the only WRITE this client makes.
 *
 * `credentials: "include"` so a logged-in seller's request is attributed to
 * their account. The user id is NEVER part of the payload: the server reads it
 * from the session, because a client-supplied id on an unauthenticated endpoint
 * would let anyone file leads under someone else's name.
 *
 * Deliberately NOT routed through `gql()`: that helper is built for cached
 * Server Component reads (`next.revalidate`, cache tags), and a mutation must
 * never be cached or replayed from a tag revalidation.
 */
export async function submitServiceRequest(
  payload: ServiceRequestPayload,
): Promise<{ id: string; duplicate: boolean }> {
  const res = await fetch(graphqlUrl(), {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "include",
    cache: "no-store",
    body: JSON.stringify({
      query: SERVICE_REQUEST_MUTATION,
      variables: { input: payload },
    }),
  });
  const json = (await res.json()) as {
    data?: { submitServiceRequest: { id: string; duplicate: boolean } };
    errors?: Array<{ message: string }>;
  };
  // Surface the server's validation message verbatim — these are the friendly,
  // deliberate ones from the DTO ("phone must be a valid number"), not internals.
  if (json.errors?.length) throw new Error(json.errors[0].message);
  if (!json.data) throw new Error("No response from the catalog API");
  return json.data.submitServiceRequest;
}
