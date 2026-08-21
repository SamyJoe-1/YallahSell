import type { Metadata } from "next";
import { ProductPageBody, productMetadata } from "@/components/product/ProductPageBody";

/**
 * Arabic product detail. Same caching contract as the English route — see
 * `app/product/[slug]/page.tsx`.
 */
export const revalidate = 21600;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  return productMetadata(slug, "ar");
}

export default async function ArabicProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { slug } = await params;
  const version = (await searchParams).version;
  return <ProductPageBody slug={slug} version={version} locale="ar" />;
}
