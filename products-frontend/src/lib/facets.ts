/**
 * Facet landing pages — the URL contract for category / country / collection.
 *
 * SHAPE, AND WHY
 * --------------
 *   /category/sports-outdoors
 *   /country/saudi-arabia
 *   /collection/travel-ready
 *
 * Top-level and TYPE-NAMESPACED. A flat `/all-products/<slug>` would be one
 * character prettier and structurally unsafe: category and collection slugs
 * live in separate tables with no cross-table uniqueness, and rows arrive by
 * raw SQL with no validation in front of them. The first collection that
 * happens to share a category's slug would silently shadow it — a dead landing
 * page nobody notices for months. Namespacing makes the collision impossible
 * rather than merely unlikely.
 *
 * WORDS, NOT CODES
 * ----------------
 * Countries are addressed by their English name slug (`saudi-arabia`), not
 * their ISO code (`SA`). The code carries no search value; the name does. The
 * code still RESOLVES (see `resolveCountry`) so old links and hand-typed
 * `/country/sa` keep working — it simply is not the canonical form.
 *
 * All slugs are lowercase. Mixed-case paths create duplicate-content variants
 * of the same page for no benefit.
 */
import type { CatalogFacets, CategoryTile, CountryTile, CollectionTile } from "./catalog";

export type FacetType = "category" | "country" | "collection";

export interface ResolvedFacet {
  type: FacetType;
  /** Canonical URL slug. */
  slug: string;
  /** Value the catalog API filters on — country uses the ISO code. */
  filterValue: string;
  /** Display name in the requested locale. */
  name: string;
  productsCount: number;
  image?: string | null;
}

/** Lowercase, ASCII-ish, hyphenated. Stable across locales by construction. */
export function slugify(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Canonical path for a facet. */
export function facetPath(type: FacetType, slug: string): string {
  return `/${type}/${slug}`;
}

/**
 * Country slug from its English name, falling back to the code when a name is
 * missing or slugifies to nothing (non-Latin name with no ASCII residue).
 */
export function countrySlug(c: Pick<CountryTile, "code" | "name">): string {
  return slugify(c.name) || c.code.toLowerCase();
}

export function categoryPath(c: Pick<CategoryTile, "slug">): string {
  return facetPath("category", c.slug);
}

export function countryPath(c: Pick<CountryTile, "code" | "name">): string {
  return facetPath("country", countrySlug(c));
}

export function collectionPath(c: Pick<CollectionTile, "slug">): string {
  return facetPath("collection", c.slug);
}

// ── Resolution (URL slug → facet) ────────────────────────────────────────────
//
// Every resolver is case-insensitive and returns undefined for an unknown
// slug, so the route can render a real 404 instead of an empty listing that
// looks like the catalog broke.

export function resolveCategory(
  facets: CatalogFacets,
  slug: string,
): ResolvedFacet | undefined {
  const want = slug.toLowerCase();
  const hit = facets.categories.find((c) => c.slug.toLowerCase() === want);
  if (!hit) return undefined;
  return {
    type: "category",
    slug: hit.slug,
    filterValue: hit.slug,
    name: hit.name,
    productsCount: hit.productsCount,
    image: hit.image,
  };
}

/** Accepts the canonical name slug OR the ISO code, so old links survive. */
export function resolveCountry(
  facets: CatalogFacets,
  slug: string,
): ResolvedFacet | undefined {
  const want = slug.toLowerCase();
  const hit =
    facets.countries.find((c) => countrySlug(c) === want) ??
    facets.countries.find((c) => c.code.toLowerCase() === want);
  if (!hit) return undefined;
  return {
    type: "country",
    slug: countrySlug(hit),
    filterValue: hit.code,
    name: hit.name,
    productsCount: hit.productsCount,
    image: hit.image,
  };
}

export function resolveCollection(
  facets: CatalogFacets,
  slug: string,
): ResolvedFacet | undefined {
  const want = slug.toLowerCase();
  const hit = facets.collections.find((c) => c.slug.toLowerCase() === want);
  if (!hit) return undefined;
  return {
    type: "collection",
    slug: hit.slug,
    filterValue: hit.slug,
    name: hit.name,
    productsCount: hit.productsCount,
    image: hit.image,
  };
}

export const RESOLVERS: Record<
  FacetType,
  (facets: CatalogFacets, slug: string) => ResolvedFacet | undefined
> = {
  category: resolveCategory,
  country: resolveCountry,
  collection: resolveCollection,
};

/**
 * The single-facet query-string form of a URL, if it has one.
 *
 * `/all-products?category=perfumes` and `/category/perfumes` are the same page.
 * The listing page uses this to point its canonical at the pretty path so the
 * two forms never compete for the same ranking.
 */
export function canonicalForSingleFacet(
  facets: CatalogFacets,
  params: {
    categories?: string[];
    countries?: string[];
    collections?: string[];
    badges?: string[];
    q?: string;
    minPrice?: number;
    maxPrice?: number;
    sort?: string;
  },
): string | undefined {
  const { categories = [], countries = [], collections = [], badges = [] } = params;
  // Any extra dimension makes this a refinement, not a facet landing page.
  if (params.q || params.minPrice !== undefined || params.maxPrice !== undefined)
    return undefined;
  if (params.sort && params.sort !== "DEFAULT") return undefined;
  if (badges.length) return undefined;

  const total = categories.length + countries.length + collections.length;
  if (total !== 1) return undefined;

  if (categories.length === 1) {
    const f = resolveCategory(facets, categories[0]);
    return f && facetPath("category", f.slug);
  }
  if (countries.length === 1) {
    const f = resolveCountry(facets, countries[0]);
    return f && facetPath("country", f.slug);
  }
  const f = resolveCollection(facets, collections[0]);
  return f && facetPath("collection", f.slug);
}
