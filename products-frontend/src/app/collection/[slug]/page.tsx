import type { Metadata } from "next";
import {
  FacetLanding,
  facetMetadata,
  type FacetSearchParams,
} from "@/components/listing/FacetLanding";

/**
 * collection landing page. All behaviour lives in FacetLanding — see that file for
 * the SEO contract (canonical, noindex-on-refinement, 404 vs degrade).
 *
 * Dynamic for the same reason /all-products is: the output is a function of
 * the query string. The API hop underneath is still cached per argument set,
 * so this costs a Redis GET, not a database query.
 */
export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<FacetSearchParams>;
}): Promise<Metadata> {
  const { slug } = await params;
  return facetMetadata("collection", slug, await searchParams, "en");
}

export default async function CollectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<FacetSearchParams>;
}) {
  const { slug } = await params;
  return (
    <FacetLanding type="collection" slug={slug} searchParams={await searchParams} locale="en" />
  );
}
