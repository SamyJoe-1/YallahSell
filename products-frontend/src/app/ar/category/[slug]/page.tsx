import type { Metadata } from "next";
import {
  FacetLanding,
  facetMetadata,
  type FacetSearchParams,
} from "@/components/listing/FacetLanding";

/**
 * Arabic category landing page. All behaviour lives in FacetLanding — see that
 * file for the SEO contract (canonical, hreflang, noindex-on-refinement,
 * 404 vs degrade). The SLUG IS NOT TRANSLATED: it is the join key between the
 * two locales, and a translated one turns hreflang into a hand-maintained
 * lookup table.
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
  return facetMetadata("category", slug, await searchParams, "ar");
}

export default async function ArabiccategoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<FacetSearchParams>;
}) {
  const { slug } = await params;
  return (
    <FacetLanding type="category" slug={slug} searchParams={await searchParams} locale="ar" />
  );
}
