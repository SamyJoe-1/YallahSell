import type { Metadata } from "next";
import { ProductPageBody } from "@/components/product/ProductPageBody";
import { SITE } from "@/lib/site";

/**
 * Unlisted product page — `/p/<signed token>`.
 *
 * The same product view as `/product/[slug]`, reached through an address that
 * cannot be derived from the slug. It exists for products that are approved but
 * held off the marketplace: admins, and the merchants attached to them, still
 * need to see the page a buyer would. The token carries the merchant id, so a
 * merchant's link shows HIS Services SKUs.
 *
 * NEVER INDEXED, never in the sitemap, never linked: `noindex` here is the
 * whole "private" guarantee for crawlers, alongside the token's unguessability.
 * Metadata is deliberately generic — no title/description/OG image — so a link
 * pasted into chat does not unfurl the hidden product's details.
 */
export const revalidate = 21600;

export const metadata: Metadata = {
  title: { absolute: SITE.name },
  robots: { index: false, follow: false, nocache: true },
};

export default async function PrivateProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { token } = await params;
  const version = (await searchParams).version;
  return <ProductPageBody privateToken={token} version={version} locale="en" />;
}
