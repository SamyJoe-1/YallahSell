import { Fragment } from "react";
import type { Store, StoreProduct, StoreSection } from "@/lib/store";
import type { StoreCopy } from "@/lib/store.copy";
import { themeOf } from "@/lib/store.themes";
import { HeroSlider } from "./HeroSlider";
import {
  CategoryCircles,
  FeatureStrip,
  ProductRow,
  PromoBanner,
  ShowcaseHero,
  Testimonials,
} from "./StoreBlocks";
import { AnnouncementTicker } from "./ThemeBlocks";
import { ContentSection } from "./StoreSections";

/**
 * The store HOME body — hero, ticker, trust strip and the seller's own
 * section list. One component for both the live page (`/s/[store]`) and the
 * dashboard editor's live preview (`/s/preview`), so the preview is the real
 * storefront rendering the draft, never a look-alike.
 */
export function StoreHomeBody({
  store,
  copy,
  preview = false,
}: {
  store: Store;
  copy: StoreCopy;
  /** Editor preview: drop invisible anchors so the editor can scroll to a section. */
  preview?: boolean;
}) {
  const L = store.layout;
  const featuresInSections = L.sections.some((s) => s.type === "features");
  const theme = themeOf(store.theme);

  return (
    <>
      {preview ? <i data-st-anchor="hero" hidden /> : null}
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

      {L.sections.map((s, i) =>
        preview ? (
          <Fragment key={i}>
            <i data-st-anchor={i} hidden />
            <Section s={s} store={store} copy={copy} first={i === 0} />
          </Fragment>
        ) : (
          <Section key={i} s={s} store={store} copy={copy} first={i === 0} />
        ),
      )}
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
      // 089 — slideshow, banner rows, brands, tiles, story, text, FAQ,
      // countdown, product tabs.
      return <ContentSection s={s} store={store} copy={copy} />;
  }
}
