import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fetchProduct } from "@/lib/catalog";
import { SITE } from "@/lib/site";
import { stripHtml } from "@/lib/text";
import { ProductView as ProductViewV1 } from "@/components/product/v1/ProductView";
import { ProductView as ProductViewV2 } from "@/components/product/v2/ProductView";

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
 * Unlike the listing routes this is deliberately NOT `force-dynamic`: its
 * output is a pure function of the slug (the country switch is client state),
 * so nothing about it needs to opt out of caching.
 */
export const revalidate = 21600;

/**
 * Metadata is generated from the SAME fetch the page uses. Next dedupes the two
 * calls within one render, so this costs nothing extra — and it means the title
 * and the <h1> can never disagree, which is the usual way this pattern rots.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;

  let product: Awaited<ReturnType<typeof fetchProduct>> = null;
  try {
    product = await fetchProduct(slug, "en");
  } catch {
    // An API outage must not take down metadata generation and 500 the route.
    // The page below will surface the failure properly; here we degrade to a
    // noindex stub so a crawler never captures a broken title.
    return { title: SITE.name, robots: { index: false } };
  }

  if (!product) return { title: "Not found", robots: { index: false } };

  const canonical = `/product/${product.slug}`;
  const description =
    (product.description ? stripHtml(product.description) : "").slice(0, 155) ||
    `${product.title} — supply price, stock and delivery across ${product.offers.length} market${product.offers.length === 1 ? "" : "s"}.`;

  return {
    title: product.title,
    description,
    alternates: { canonical },
    openGraph: {
      title: product.title,
      description,
      url: `${SITE.url}${canonical}`,
      type: "website",
      ...(product.images.length ? { images: [product.images[0]] } : {}),
    },
  };
}

/**
 * LAYOUT VERSIONS. `v1` is what every visitor and every crawler gets. `v2` is
 * the deal-sheet rebuild, served only when `?version=2` is on the URL, so it can
 * be reviewed against real products without being shipped to anyone.
 *
 * WHY THE QUERY IS SAFE TO READ HERE. This route is already rendered on demand
 * (no `generateStaticParams`), so touching `searchParams` costs nothing it was
 * not already paying — and the expensive part, `fetchProduct`, is cached under
 * the `catalog:product` tag independently of the query string. One upstream
 * call still serves both layouts.
 *
 * WHY THE CANONICAL IS UNCONDITIONAL. `generateMetadata` always points at the
 * clean `/product/[slug]`, so `?version=2` can never spawn a duplicate URL in
 * the index — the preview is invisible to search, which is the point.
 */
export default async function ProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { slug } = await params;
  const version = (await searchParams).version;

  // Deliberately NOT caught. `fetchProduct` returns null for "unknown slug or
  // not publicly listed" and throws only for a real API failure — so a null is
  // a 404 and a throw is a 500, and the two never get confused. Swallowing the
  // throw here would show a seller "product not found" during an outage, which
  // is the single most misleading message this page could produce.
  const product = await fetchProduct(slug, "en");

  if (!product) notFound();

  const ProductView = version === "2" ? ProductViewV2 : ProductViewV1;

  return <ProductView product={product} />;
}
