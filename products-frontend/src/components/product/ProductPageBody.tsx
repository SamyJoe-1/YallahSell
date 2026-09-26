import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fetchPrivateProduct, fetchProduct } from "@/lib/catalog";
import { stripHtml } from "@/lib/text";
import { SITE } from "@/lib/site";
import { alternatesFor, absoluteUrl, type UrlLocale } from "@/lib/routes";
import { OG_IMAGE } from "@/lib/og-meta";
import { breadcrumbNode, serializeJsonLd, websiteNode } from "@/lib/structured-data";
import { ProductView as ProductViewV1 } from "@/components/product/v1/ProductView";
import { ProductView as ProductViewV2 } from "@/components/product/v2/ProductView";

/**
 * Shared implementation behind `/product/[slug]` and `/ar/product/[slug]`.
 *
 * THIS IS THE PAGE THE WHOLE `/ar` EXERCISE IS FOR. Product titles and
 * descriptions are translated in the database; until now the storefront asked
 * the API for English on every server render, so the Arabic catalog existed and
 * was never once served to a crawler.
 */

const FALLBACK_DESC: Record<UrlLocale, (title: string, markets: number) => string> = {
  en: (title, markets) =>
    `${title} — supply price, stock and delivery across ${markets} market${markets === 1 ? "" : "s"}.`,
  ar: (title, markets) => `${title} — سعر التوريد والمخزون والتوصيل في ${markets} سوق.`,
};

export async function productMetadata(
  slug: string,
  locale: UrlLocale,
): Promise<Metadata> {
  let product: Awaited<ReturnType<typeof fetchProduct>> = null;
  try {
    product = await fetchProduct(slug, locale);
  } catch {
    // An API outage must not take down metadata generation and 500 the route.
    // The page below surfaces the failure properly; here we degrade to a
    // noindex stub so a crawler never captures a broken title.
    return { title: SITE.name, robots: { index: false } };
  }

  if (!product) return { title: "Not found", robots: { index: false } };

  const canonical = `/product/${product.slug}`;
  const description =
    (product.description ? stripHtml(product.description) : "").slice(0, 155) ||
    FALLBACK_DESC[locale](product.title, product.offers.length);

  return {
    title: { absolute: `${product.title} · ${SITE.name}` },
    description,
    alternates: alternatesFor(canonical, locale),
    openGraph: {
      // Product photo when there is one, site card otherwise — a product that
      // shipped without imagery still deserves a branded share preview.
      ...OG_IMAGE,
      title: product.title,
      description,
      url: absoluteUrl(canonical, locale),
      type: "website",
      ...(product.images.length ? { images: [product.images[0]] } : {}),
    },
    twitter: { card: "summary_large_image", title: product.title, description },
  };
}

/**
 * LAYOUT VERSIONS. `v2` (the deal-sheet rebuild) is now what every visitor and
 * every crawler gets. `v1` (the original card-stack) is kept only as a legacy
 * fallback, served when `?version=1` is on the URL — the review period is
 * over and v2 won; v1 stays live purely so an old shared link with the query
 * string still resolves to something coherent, not so it can be reviewed.
 *
 * WHY THE CANONICAL IS UNCONDITIONAL. `productMetadata` always points at the
 * clean path, so `?version=1` can never spawn a duplicate URL in the index —
 * the legacy view is invisible to search, which is the point.
 */
export async function ProductPageBody({
  slug,
  version,
  locale,
  privateToken,
}: {
  slug?: string;
  version: string | string[] | undefined;
  locale: UrlLocale;
  /** `/p/<token>/<slug>` — the unlisted view; `slug` is verified against it. */
  privateToken?: string;
}) {
  // Deliberately NOT caught. `fetchProduct` returns null for "unknown slug or
  // not publicly listed" and throws only for a real API failure — so a null is
  // a 404 and a throw is a 500, and the two never get confused. Swallowing the
  // throw here would show a seller "product not found" during an outage, which
  // is the single most misleading message this page could produce.
  const product = privateToken
    ? await fetchPrivateProduct(privateToken, slug ?? "", locale)
    : await fetchProduct(slug ?? "", locale);

  if (!product) notFound();

  const ProductView = version === "1" ? ProductViewV1 : ProductViewV2;

  // The unlisted page skips the breadcrumb graph (it would print the public
  // `/product/<slug>` trail). The view's own Product markup still carries the
  // slug URL — harmless: that URL 404s while the product is hidden, the page is
  // noindex, and only someone already holding the token ever sees the HTML.
  if (privateToken) return <ProductView product={product} />;

  // Breadcrumb is emitted HERE, not inside the view: the trail is a pure
  // function of the slug and its category, so it must not depend on which
  // layout version rendered or on the country the visitor selected. `Product`
  // itself stays in the view, where the selected country's price lives —
  // markup and rendered price have to agree or Google drops both.
  //
  // Both fields are required for the middle crumb: a name without a slug would
  // produce `/category/`, a broken link inside otherwise valid markup.
  const crumbs =
    product.categoryName && product.categorySlug
      ? [
          { name: product.categoryName, path: `/category/${product.categorySlug}` },
          { name: product.title, path: `/product/${product.slug}` },
        ]
      : [{ name: product.title, path: `/product/${product.slug}` }];

  const jsonLd = serializeJsonLd([websiteNode(), breadcrumbNode(crumbs, locale)]);

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />
      <ProductView product={product} />
    </>
  );
}
