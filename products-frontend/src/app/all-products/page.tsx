import type { Metadata } from "next";
import {
  AllProducts,
  allProductsMetadata,
  type SearchParams,
} from "@/components/listing/AllProducts";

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

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}): Promise<Metadata> {
  return allProductsMetadata(await searchParams, "en");
}

export default async function AllProductsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return <AllProducts searchParams={await searchParams} locale="en" />;
}
