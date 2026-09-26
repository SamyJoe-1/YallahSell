import type { Metadata } from "next";
import { ProductPageBody } from "@/components/product/ProductPageBody";
import { SITE } from "@/lib/site";

/**
 * Unlisted product page — `/p/<short token>/<slug>`.
 *
 * The same product page as `/product/[slug]`, reached through an address the
 * public cannot derive from the slug: the token is an HMAC over merchant id +
 * slug, so it cannot be forged or moved to another product. It exists for
 * products that are approved but held off the marketplace — admins and the
 * merchants attached to them still need to see it. The token carries the
 * merchant id, so a merchant's link lists HIS Services SKUs, in the
 * "Information" tab that only this route renders.
 *
 * NEVER INDEXED, never in the sitemap, never linked: `noindex` here is the
 * whole "private" guarantee for crawlers. Metadata is deliberately generic so a
 * link pasted into chat does not unfurl the hidden product's details.
 */
export const revalidate = 300;

export const metadata: Metadata = {
  title: { absolute: SITE.name },
  robots: { index: false, follow: false, nocache: true },
};

export default async function PrivateProductPage({
  params,
}: {
  params: Promise<{ token: string; slug: string }>;
}) {
  const { token, slug } = await params;
  return (
    <ProductPageBody
      privateToken={token}
      slug={decodeURIComponent(slug)}
      version={undefined}
      locale="en"
    />
  );
}
