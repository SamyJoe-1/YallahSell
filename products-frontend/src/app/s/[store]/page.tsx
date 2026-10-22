import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SITE } from "@/lib/site";
import { fetchStore, type Store, type StoreProduct, type StoreSection } from "@/lib/store";
import { storeCopy, type StoreCopy } from "@/lib/store.copy";
import { themeOf } from "@/lib/store.themes";
import { AnnouncementTicker } from "@/components/store/ThemeBlocks";
import { HeroSlider } from "@/components/store/HeroSlider";
import {
  CategoryCircles,
  FeatureStrip,
  ProductRow,
  PromoBanner,
  ShowcaseHero,
  Testimonials,
} from "@/components/store/StoreBlocks";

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
  const L = store.layout;
  const featuresInSections = L.sections.some((s) => s.type === "features");
  const theme = themeOf(store.theme);

  return (
    <>
      {L.heroSlides.length ? (
        <HeroSlider slides={L.heroSlides} dir={store.locale === "ar" ? "rtl" : "ltr"} full={theme.hero === "full"} />
      ) : (
        <ShowcaseHero store={store} copy={copy} />
      )}
      {theme.announce === "after-hero" && L.announcement ? <AnnouncementTicker text={L.announcement} /> : null}
      {/* 087 — the themes show the trust strip only where the seller placed it. */}
      {!featuresInSections && L.features.length && theme.id === "classic" ? (
        <div className="st-wrap st-section-tight">
          <FeatureStrip features={L.features} />
        </div>
      ) : null}

      {L.sections.map((s, i) => (
        <Section key={i} s={s} store={store} copy={copy} first={i === 0} />
      ))}

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(storeJsonLd(store)) }}
      />
    </>
  );
}

function Section({
  s,
  store,
  copy,
  first,
}: {
  s: StoreSection;
  store: Store;
  copy: StoreCopy;
  first: boolean;
}) {
  const base = `/s/${store.slug}`;
  const limit = s.limit ?? 6;
  const by = (list: StoreProduct[]) => list.slice(0, limit);

  switch (s.type) {
    case "best_sellers":
      return (
        <ProductRow
          title={s.title || copy.sortBest}
          linkLabel={s.subtitle}
          href={`${base}/c/all?sort=best`}
          products={by([...store.products].sort((a, b) => b.ordersCount - a.ordersCount))}
          store={store}
          copy={copy}
          eager={first}
        />
      );
    case "new_arrivals":
      return (
        <ProductRow
          title={s.title || copy.sortNew}
          linkLabel={s.subtitle}
          href={`${base}/c/all?sort=new`}
          products={by([...store.products].sort((a, b) => b.createdAt.localeCompare(a.createdAt)))}
          store={store}
          copy={copy}
          eager={first}
        />
      );
    case "category_row": {
      const cat = store.categories.find((c) => c.id === s.categoryId);
      if (!cat) return null;
      return (
        <ProductRow
          title={s.title || cat.name}
          linkLabel={s.subtitle}
          href={`${base}/c/${cat.slug}`}
          products={by(store.products.filter((p) => p.categoryId === cat.id))}
          store={store}
          copy={copy}
          eager={first}
        />
      );
    }
    case "categories":
      return <CategoryCircles store={store} title={s.title || copy.categories} copy={copy} />;
    case "banner":
      return s.banners?.[0] ? (
        <section className="st-wrap st-section">
          <PromoBanner slide={s.banners[0]} />
        </section>
      ) : null;
    case "double_banner":
      return (s.banners?.length ?? 0) >= 2 ? (
        <section className="st-wrap st-section st-promo-pair">
          <PromoBanner slide={s.banners![0]} />
          <PromoBanner slide={s.banners![1]} />
        </section>
      ) : null;
    case "features":
      return (
        <div className="st-wrap st-section-tight">
          <FeatureStrip features={store.layout.features} />
        </div>
      );
    case "testimonials":
      return (
        <Testimonials
          items={store.layout.testimonials}
          title={s.title || copy.customerReviews}
          locale={store.locale}
          store={store}
          copy={copy}
        />
      );
    default:
      return null;
  }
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
