import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SITE } from "@/lib/site";
import { fetchLandingPage, type LandingPage } from "@/lib/landing";
import { LandingView } from "@/components/landing/LandingView";

/**
 * COD landing page — `/lp/[slug]`.
 *
 * ── WHY A SEPARATE ROUTE FROM `/product/[slug]` ─────────────────────────────
 * They are the same product and opposite audiences. `/product` is the seller's
 * deal sheet (trader price, cost to door, ROI); this is what the seller's own
 * customer sees. Sharing a route would mean one payload that must be trusted
 * to redact half of itself per visitor — the kind of conditional that leaks a
 * merchant's buy price the first time someone gets a cache key wrong.
 *
 * ── LOCALE ──────────────────────────────────────────────────────────────────
 * There is deliberately no `/ar/lp/...` mirror. The page's language is a
 * property of the OFFER, not of the visitor: the ad was written in it and the
 * confirmation call will be conducted in it. Selling the same product into two
 * languages means two landing pages with two URLs and two ad sets, which is
 * also how the merchant already thinks about it.
 *
 * ── CACHING ─────────────────────────────────────────────────────────────────
 * `ƒ` (server-rendered on demand), no `generateStaticParams` — the set of
 * published landing pages changes all day and prerendering it would trade a
 * long build for stale offers. The work is done by the fetch: six hours under
 * the `landing:page` tag, invalidated immediately on publish through
 * /api/revalidate. TTL bounds a missed invalidation; it is not the freshness
 * mechanism (doctrine §5.1).
 */
export const revalidate = 21600;

async function load(slug: string): Promise<LandingPage> {
  const page = await fetchLandingPage(slug);
  if (!page) notFound();
  return page;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const page = await fetchLandingPage(slug);
  if (!page) return { title: "Not found", robots: { index: false, follow: false } };

  const url = `${SITE.url}/lp/${page.slug}`;
  const cheapest = page.skus.reduce<string | null>(
    (min, s) => (min === null || Number(s.price.amount) < Number(min) ? s.price.amount : min),
    null,
  );
  const description = `${page.title} — ${page.trust.map((t) => t.title).join(" · ")}`;

  return {
    // `absolute` escapes the storefront's title template: this page belongs to
    // the merchant, and appending our catalogue's name to their offer both
    // confuses their customer and leaks who they source through.
    title: { absolute: page.title },
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      url,
      title: page.title,
      description,
      siteName: page.merchantName,
      locale: page.locale === "ar" ? "ar_SA" : "en_US",
      images: page.images[0]
        ? [
            {
              url: `${SITE.url}${page.images[0].url}`,
              width: page.images[0].width,
              height: page.images[0].height,
              alt: page.images[0].alt,
            },
          ]
        : undefined,
    },
    twitter: { card: "summary_large_image", title: page.title, description },
    other: cheapest
      ? {
          // Read by some social/preview crawlers that never parse JSON-LD.
          "product:price:amount": cheapest,
          "product:price:currency": page.skus[0].price.currencyCode,
        }
      : {},
  };
}

export default async function LandingRoute({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const page = await load(slug);
  return <LandingView page={page} />;
}
