import type { Metadata } from "next";
import {
  AllProducts,
  allProductsMetadata,
  type SearchParams,
} from "@/components/listing/AllProducts";

// Same reasoning as the English route: the output is a function of the query
// string, so there is no single static form to revalidate. The API hop
// underneath is still cached per argument set.
export const dynamic = "force-dynamic";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}): Promise<Metadata> {
  return allProductsMetadata(await searchParams, "ar");
}

export default async function ArabicAllProductsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return <AllProducts searchParams={await searchParams} locale="ar" />;
}
