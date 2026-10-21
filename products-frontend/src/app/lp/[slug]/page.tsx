import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SITE } from "@/lib/site";
import { fetchLandingPage, type LandingPage } from "@/lib/landing";
import { landingCopy, landingDir } from "@/lib/landing.copy";
import { LandingRuntime } from "@/components/landing/LandingRuntime";
import { FlyerLanding } from "@/components/landing/FlyerLanding";
import { EditorialLanding } from "@/components/landing/EditorialLanding";
import { ThemeStyle } from "@/components/landing/ThemeStyle";
import { Pixels } from "@/components/landing/Pixels";
import { LandingExtras } from "@/components/landing/LandingExtras";
import {
  Details,
  LandingFooter,
  Reviews,
  TrustStrip,
} from "@/components/landing/StaticBlocks";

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
  const copy = landingCopy(page.locale, page.copy);
  const dir = landingDir(page.locale);
  const domId = `lp-${page.id}`;

  return (
    <>
      <ThemeStyle id={domId} theme={page.theme} />

      {/*
        The seller's ad pixels (041). A client component that renders nothing:
        the loaders touch `document`, and a tracker that ran on the server would
        fire for every crawler that has ever fetched this URL. Page view now;
        the purchase is fired by the order forms, and only on an order our API
        actually accepted.
      */}
      <Pixels pixels={page.pixels} />
      <LandingExtras
        pageId={page.id}
        whatsapp={page.whatsapp}
        label={copy.chatWhatsapp}
        message={page.title}
      />
      {/*
        `dir` and `lang` are set HERE, on the page's own root, not on <html>.
        The root layout is shared with the storefront and its pre-paint script
        resolves the VISITOR's locale — which must not be allowed to flip a
        merchant's Arabic offer into an English layout. Scoping the direction
        to this subtree is what keeps the two independent.
      */}
      <div
        id={domId}
        className={`lp${page.template === "editorial" ? " lp-ed" : ""}`}
        dir={dir}
        lang={page.locale}
      >
        {page.template === "editorial" ? (
          <EditorialLanding page={page} copy={copy} />
        ) : page.template === "flyer" ? (
          // No top brand bar here — the flyer images themselves ARE the
          // identity (headline, palette, logo baked in by the merchant), and
          // "just images, then the form" was the exact brief. The card
          // template keeps the bar because its gallery is plain product
          // photography with no branding of its own.
          <FlyerLanding page={page} copy={copy} />
        ) : (
          <div className="lp-wrap">
            <header className="lp-top">
              {/* 083 — the brand links home to the seller's store when he has
                  one: a visitor who is not sold on THIS product is one tap from
                  his others, instead of one tap from the back button. */}
              {page.store ? (
                <a className="lp-brand" href={`/s/${page.store.slug}`}>
                  <span className="lp-mark" aria-hidden="true">
                    {page.merchantMark}
                  </span>
                  <span className="lp-brand-name">{page.merchantName}</span>
                </a>
              ) : (
                <span className="lp-brand">
                  <span className="lp-mark" aria-hidden="true">
                    {page.merchantMark}
                  </span>
                  <span className="lp-brand-name">{page.merchantName}</span>
                </span>
              )}
            </header>

            <LandingRuntime
              page={page}
              copy={copy}
              // Static, server-rendered, zero client JS — the page's SEO payload.
              trust={<TrustStrip page={page} />}
              reviews={<Reviews page={page} copy={copy} />}
              details={<Details page={page} />}
            />

            <LandingFooter page={page} />
          </div>
        )}
      </div>

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(productJsonLd(page)) }}
      />
    </>
  );
}

/**
 * Product structured data.
 *
 * `AggregateOffer` rather than a single `Offer` because a variety product
 * genuinely sells across a price range, and declaring one price for a page
 * that shows four is the kind of mismatch that gets a merchant's rich results
 * suppressed. Return window and free shipping are declared explicitly — both
 * are eligibility signals for merchant listings, and both are true here.
 */
function productJsonLd(page: LandingPage) {
  const prices = page.skus.map((s) => Number(s.price.amount)).filter((n) => !Number.isNaN(n));
  const currency = page.skus[0]?.price.currencyCode ?? "SAR";
  const url = `${SITE.url}/lp/${page.slug}`;

  return {
    "@context": "https://schema.org",
    "@type": "Product",
    "@id": `${url}#product`,
    name: page.title,
    image: page.images.map((i) => `${SITE.url}${i.url}`),
    brand: { "@type": "Brand", name: page.merchantName },
    ...(page.reviews
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            // Latin digits: schema.org values are machine-read, and the
            // Arabic-Indic forms the page DISPLAYS are not valid here.
            ratingValue: toLatin(page.reviews.score),
            reviewCount: toLatin(page.reviews.count).replace(/\D/g, "") || undefined,
          },
        }
      : {}),
    offers: {
      "@type": "AggregateOffer",
      url,
      priceCurrency: currency,
      lowPrice: prices.length ? Math.min(...prices).toFixed(2) : undefined,
      highPrice: prices.length ? Math.max(...prices).toFixed(2) : undefined,
      offerCount: page.skus.length,
      availability: page.skus.some((s) => s.inStock)
        ? "https://schema.org/InStock"
        : "https://schema.org/OutOfStock",
      ...(page.freeShipping
        ? {
            shippingDetails: {
              "@type": "OfferShippingDetails",
              shippingRate: { "@type": "MonetaryAmount", value: "0", currency },
            },
          }
        : {}),
    },
  };
}

const ARABIC_INDIC = "٠١٢٣٤٥٦٧٨٩";
function toLatin(s: string): string {
  return s.replace(/[٠-٩]/g, (d) => String(ARABIC_INDIC.indexOf(d))).replace("٫", ".");
}
