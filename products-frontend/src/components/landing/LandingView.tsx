// The landing recipes travel WITH the component: it also renders inside the
// store route (landing-page mode, 104), which is outside app/lp/ and so does
// not get app/lp/layout.tsx's import. Without this the page is unstyled.
import "@/app/lp/lp.css";
import { SITE } from "@/lib/site";
import type { LandingPage } from "@/lib/landing";
import { landingCopy, landingDir } from "@/lib/landing.copy";
import { LandingRuntime } from "./LandingRuntime";
import { FlyerLanding } from "./FlyerLanding";
import { EditorialLanding } from "./EditorialLanding";
import { ThemeStyle } from "./ThemeStyle";
import { Pixels } from "./Pixels";
import { LandingExtras } from "./LandingExtras";
import { Details, LandingFooter, Reviews, TrustStrip } from "./StaticBlocks";

/**
 * The standalone one-page landing page — everything on ONE page: gallery,
 * offer, the COD order form, trust, reviews, details. Rendered by
 * `/lp/[slug]` and, when a store runs in LANDING-PAGE MODE (104), by the
 * store's own product route `/s/[store]/p/[slug]` — same component, so the
 * two can never drift.
 *
 * `storeHref` — set by the store route: where the low-key "back to the store"
 * links point (the store's own base, which differs on a custom domain).
 * Without it the card template's brand links to `/s/<slug>` as before.
 */
/** Layouts that ride the card engine with their own structure (`lp-t-*`). */
const CARD_VARIANTS = new Set<string>(["minimal"]);

export function LandingView({ page, storeHref }: { page: LandingPage; storeHref?: string }) {
  const copy = landingCopy(page.locale, page.copy);
  const dir = landingDir(page.locale);
  const domId = `lp-${page.id}`;

  return (
    <>
      {/* Inside a store (landing-page mode) the STORE's theme dresses the
          page — see `.lp-store` in lp.css — so the page's own palette is off. */}
      {storeHref ? null : <ThemeStyle id={domId} theme={page.theme} />}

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
        className={`lp${page.template === "editorial" ? " lp-ed" : ""}${CARD_VARIANTS.has(page.template) ? ` lp-t-${page.template}` : ""}${storeHref ? " lp-store" : ""}`}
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
                <a className="lp-brand" href={storeHref ?? `/s/${page.store.slug}`}>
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

      {page.store && (page.template === "flyer" || page.template === "editorial") ? (
        <p className="lp-store-back" dir={dir}>
          <a href={storeHref ?? `/s/${page.store.slug}`}>{page.store.name}</a>
        </p>
      ) : null}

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
