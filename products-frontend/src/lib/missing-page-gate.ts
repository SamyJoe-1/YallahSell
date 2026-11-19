import type { CatalogFacets } from "./catalog";
import { RESOLVERS, type FacetType } from "./facets";

/**
 * Real HTTP 404s for catalog URLs that do not exist.
 *
 * WHY THIS LIVES IN THE PROXY: `loading.tsx` wraps each page in Suspense, so
 * Next flushes a 200 status before the page's `notFound()` can run. A dead URL
 * then shows "Not found" with `noindex` but answers 200, which Search Console
 * files under "Excluded by noindex" instead of "Not found (404)". Deciding in
 * the proxy fixes the status without touching the loading screens or any page.
 *
 * FAILURE BEHAVIOUR: if the API cannot be reached we say "exists" (pass
 * through). A 404 given during an outage would ask Google to drop real pages.
 *
 * COST: one memoised lookup per slug per minute (facets: one per 5 minutes),
 * in-process and bounded. The API answers from Redis.
 */

const INTERNAL_GRAPHQL_URL = process.env.INTERNAL_GRAPHQL_URL ?? "http://127.0.0.1:4000/graphql";

const FACET_RE = /^\/(?:ar\/)?(category|country|collection)\/([^/]+)\/?$/;
const PRODUCT_RE = /^\/(?:ar\/)?product\/([^/]+)\/?$/;

const SLUG_MEMO_MS = 60_000;
const FACETS_MEMO_MS = 300_000;
const MEMO_MAX = 5_000;

const slugMemo = new Map<string, { at: number; exists: boolean }>();
let facetsMemo: { at: number; data: CatalogFacets } | null = null;

async function post<T>(query: string, variables: Record<string, unknown>): Promise<T | undefined> {
  try {
    const res = await fetch(INTERNAL_GRAPHQL_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(3000),
      cache: "no-store",
    });
    const json = (await res.json()) as { data?: T; errors?: unknown };
    return json.data ?? undefined;
  } catch {
    return undefined;
  }
}

async function facets(): Promise<CatalogFacets | undefined> {
  if (facetsMemo && Date.now() - facetsMemo.at < FACETS_MEMO_MS) return facetsMemo.data;
  const data = await post<{ catalogFacets: CatalogFacets }>(
    `query($l: Locale!) { catalogFacets(locale: $l) {
      categories { slug name productsCount }
      countries { code name productsCount }
      collections { slug name productsCount }
    } }`,
    { l: "en" },
  );
  if (!data) return facetsMemo?.data; // stale beats nothing; undefined ⇒ pass through
  facetsMemo = { at: Date.now(), data: data.catalogFacets };
  return data.catalogFacets;
}

function remember(key: string, exists: boolean): boolean {
  if (slugMemo.size >= MEMO_MAX) slugMemo.clear();
  slugMemo.set(key, { at: Date.now(), exists });
  return exists;
}

/** True only when the API positively says this URL's facet/product does not exist. */
export async function isMissingPage(pathname: string): Promise<boolean> {
  let slug: string;
  try {
    const f = FACET_RE.exec(pathname);
    const p = f ? null : PRODUCT_RE.exec(pathname);
    if (!f && !p) return false;
    slug = decodeURIComponent((f ? f[2] : p![1]) as string);
    if (slug.length > 200) return true;

    const key = (f ? f[1] : "product") + ":" + slug.toLowerCase();
    const hit = slugMemo.get(key);
    if (hit && Date.now() - hit.at < SLUG_MEMO_MS) return !hit.exists;

    if (f) {
      const data = await facets();
      if (!data) return false;
      return !remember(key, RESOLVERS[f[1] as FacetType](data, slug) !== undefined);
    }

    const data = await post<{ catalogProduct: { id: number } | null }>(
      "query($s: String!, $l: Locale!) { catalogProduct(slug: $s, locale: $l) { id } }",
      { s: slug, l: "en" },
    );
    if (!data) return false;
    return !remember(key, data.catalogProduct !== null);
  } catch {
    return false;
  }
}
