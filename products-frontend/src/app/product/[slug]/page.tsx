import type { Metadata } from "next";
import { ProductPageBody, productMetadata } from "@/components/product/ProductPageBody";

/**
 * Product detail.
 *
 * CACHING. The route builds as `ƒ` (server-rendered on demand) because there is
 * no `generateStaticParams` — with ~1k products and more added continuously,
 * prerendering the full set at build time would trade a long build and stale
 * shells for a saving the fetch cache already provides.
 *
 * What actually does the work is the API hop: `fetchProduct` caches for 6h
 * under the `catalog:product` tag, and the resolver behind it serves a Redis
 * document. So a burst of sellers on the same product costs ONE upstream call,
 * and an admin edit propagates through /api/revalidate on that tag immediately
 * rather than waiting a window out. `revalidate` here is the route-segment
 * ceiling, not the mechanism — which is exactly why it can be hours.
 *
 * The body lives in `components/product/ProductPageBody` so `/ar/product/[slug]`
 * is the same page in a different locale rather than a copy of it.
 */
export const revalidate = 21600;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  return productMetadata(slug, "en");
}

export default async function ProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { slug } = await params;
  const version = (await searchParams).version;
  return <ProductPageBody slug={slug} version={version} locale="en" />;
}
