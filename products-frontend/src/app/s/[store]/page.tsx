import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SITE } from "@/lib/site";
import { fetchStore, type Store } from "@/lib/store";
import { storeCopy } from "@/lib/store.copy";
import { StoreHomeBody } from "@/components/store/StoreHomeBody";

/**
 * `/s/[store]` — the store HOME.
 *
 * Hero, trust strip, then the seller's own section list (`layout.sections`,
 * edited in the dashboard; generated from his catalogue when he has not
 * touched it): best sellers, category circles, one row per category, promo
 * banners, testimonials. Fully server-rendered — the only client JS is the
 * hero's autoplay and the add-to-cart buttons.
 */
export const revalidate = 21600;

const abs = (u?: string | null) => (u ? (u.startsWith("http") ? u : `${SITE.url}${u}`) : undefined);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ store: string }>;
}): Promise<Metadata> {
  const { store: slug } = await params;
  const store = await fetchStore(slug);
  if (!store) return { title: "Not found", robots: { index: false, follow: false } };
  const url = `${SITE.url}/s/${store.slug}`;
  const description =
    store.tagline || store.about?.slice(0, 160) || store.categories.map((c) => c.name).join(" · ");
  const image = abs(store.layout.heroSlides[0]?.image) ?? abs(store.products[0]?.image?.url);
  return {
    // `absolute`: the merchant's shop, never our catalogue's name in his title.
    title: { absolute: store.tagline ? `${store.name} | ${store.tagline}` : store.name },
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      url,
      title: store.name,
      description,
      siteName: store.name,
      locale: store.locale === "ar" ? "ar_SA" : "en_US",
      images: image ? [{ url: image }] : undefined,
    },
    twitter: { card: "summary_large_image", title: store.name, description },
  };
}

export default async function StoreHome({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await fetchStore(slug);
  if (!store) notFound();
  const copy = storeCopy(store.locale);

  return (
    <>
      <StoreHomeBody store={store} copy={copy} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(storeJsonLd(store)) }}
      />
    </>
  );
}

/**
 * `OnlineStore` + an `ItemList` of its products, each pointing at the store's
 * product page, whose own `Product` node completes the graph.
 */
function storeJsonLd(store: Store) {
  const url = `${SITE.url}/s/${store.slug}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "OnlineStore",
        "@id": `${url}#store`,
        name: store.name,
        url,
        description: store.tagline ?? undefined,
        logo: abs(store.logoUrl),
        sameAs: Object.values(store.layout.socials).filter(Boolean),
      },
      {
        "@type": "ItemList",
        "@id": `${url}#products`,
        itemListElement: store.products.slice(0, 50).map((p, i) => ({
          "@type": "ListItem",
          position: i + 1,
          url: `${url}/p/${p.slug}`,
          name: p.title,
        })),
      },
    ],
  };
}
