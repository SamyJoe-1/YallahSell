import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SITE } from "@/lib/site";
import { fetchLandingPage } from "@/lib/landing";
import { fetchStore, storeCanonical } from "@/lib/store";
import { storeCopy } from "@/lib/store.copy";
import { Breadcrumbs, ProductRow } from "@/components/store/StoreBlocks";
import { ProductView } from "@/components/store/StorePageClient";
import { sanitizeLandingHtml } from "@/components/landing/StaticBlocks";
import { StarIcon } from "@/components/store/icons";
import { localeDigits } from "@/lib/text";
import { LandingView } from "@/components/landing/LandingView";
import { LandingCartProvider } from "@/components/landing/LandingCart";
import { CartButton, CartDrawer } from "@/components/store/StoreClient";

/**
 * `/s/[store]/p/[slug]` — the STORE product page for one landing page.
 *
 * Same offer as `/lp/[slug]` (same price, ladder, varieties — read from the same
 * cached `landingPage` document), presented the store way: breadcrumbs,
 * gallery + buy box with add-to-cart and buy-now, description and reviews,
 * related products. `/lp/` stays the single-product ad funnel; this is the
 * page a shopper browsing the store lands on.
 *
 * 404 unless the page is LISTED on THIS store: a slug from another seller's
 * page must not render inside this seller's shop.
 */
export const revalidate = 21600;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ store: string; slug: string }>;
}): Promise<Metadata> {
  const { store: s, slug } = await params;
  const [store, page] = await Promise.all([fetchStore(s), fetchLandingPage(slug)]);
  if (!store || !page || !store.products.some((p) => p.slug === slug)) {
    return { robots: { index: false, follow: false } };
  }
  const url = storeCanonical(store, `/p/${page.slug}`);
  const img = page.images[0];
  return {
    title: { absolute: `${page.title} | ${store.name}` },
    description: `${page.title} — ${page.trust.map((t) => t.title).join(" · ")}`,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      url,
      title: page.title,
      siteName: store.name,
      images: img ? [{ url: img.url.startsWith("http") ? img.url : `${SITE.url}${img.url}` }] : undefined,
    },
  };
}

export default async function StoreProductPage({
  params,
}: {
  params: Promise<{ store: string; slug: string }>;
}) {
  const { store: s, slug } = await params;
  const [store, page] = await Promise.all([fetchStore(s), fetchLandingPage(slug)]);
  if (!store || !page) notFound();
  const listed = store.products.find((p) => p.slug === slug);
  if (!listed) notFound();

  // 104 — LANDING-PAGE MODE: the product IS its standalone one-page landing
  // page. The store chrome hides itself on this route (StoreChrome), so the
  // cart pill and drawer are mounted here.
  if (store.landingMode) {
    return (
      <LandingCartProvider countryCode={listed.countryCode}>
        <LandingView page={page} storeHref={store.base || "/"} />
        <div className="st-cartfloat">
          <CartButton />
        </div>
        <CartDrawer />
      </LandingCartProvider>
    );
  }

  const copy = storeCopy(store.locale);
  const base = store.base;
  const cat = store.categories.find((c) => c.id === listed.categoryId);
  const related = store.products
    .filter((p) => p.slug !== slug && (!cat || p.categoryId === cat.id))
    .slice(0, 6);

  return (
    <>
      <div className="st-wrap st-section-tight">
        <Breadcrumbs
          items={[
            { href: base || "/", label: copy.breadcrumbHome },
            ...(cat ? [{ href: `${base}/c/${cat.slug}`, label: cat.name }] : []),
            { label: page.title },
          ]}
        />
        <ProductView page={page} countryCode={listed.countryCode} />
      </div>

      <section className="st-wrap st-section st-tabs">
        <div className="st-tabs-head">
          <a href="#desc">{copy.description}</a>
          <a href="#reviews">
            {copy.reviews} ({localeDigits(page.reviews?.items.length ?? 0, store.locale)})
          </a>
        </div>
        <div id="desc" className="st-desc">
          {page.details.length ? (
            page.details.map((d) => (
              <div key={d.title} className="st-desc-block">
                <h2>{d.title}</h2>
                <div dangerouslySetInnerHTML={{ __html: sanitizeLandingHtml(d.html) }} />
              </div>
            ))
          ) : (
            <p>{page.title}</p>
          )}
        </div>
        <div id="reviews" className="st-desc">
          <h2>{copy.reviews}</h2>
          {page.reviews?.items.length ? (
            <div className="st-reviews-track">
              {page.reviews.items.map((r, i) => (
                <figure key={i} className="st-review">
                  <figcaption>
                    <span className="st-review-av">{r.name.slice(0, 1)}</span>
                    <b>{r.name}</b>
                  </figcaption>
                  <span className="st-stars">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <StarIcon key={n} />
                    ))}
                  </span>
                  <blockquote>{r.text}</blockquote>
                </figure>
              ))}
            </div>
          ) : (
            <p className="st-empty-text">{copy.noReviews}</p>
          )}
        </div>
      </section>

      <ProductRow title={copy.related} products={related} store={store} copy={copy} />

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "Product",
            "@id": `${storeCanonical(store)}/p/${page.slug}#product`,
            name: page.title,
            image: page.images.map((i) => (i.url.startsWith("http") ? i.url : `${SITE.url}${i.url}`)),
            brand: { "@type": "Brand", name: store.name },
            offers: {
              "@type": "AggregateOffer",
              url: `${storeCanonical(store)}/p/${page.slug}`,
              priceCurrency: page.skus[0]?.price.currencyCode,
              lowPrice: Math.min(...page.skus.map((k) => Number(k.price.amount))).toFixed(2),
              highPrice: Math.max(...page.skus.map((k) => Number(k.price.amount))).toFixed(2),
              offerCount: page.skus.length,
              availability: page.skus.some((k) => k.inStock)
                ? "https://schema.org/InStock"
                : "https://schema.org/OutOfStock",
              seller: { "@id": `${storeCanonical(store)}#store` },
            },
          }),
        }}
      />
    </>
  );
}
