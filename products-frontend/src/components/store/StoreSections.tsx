import Link from "next/link";
import type { Store, StoreProduct, StoreSection, StoreSlide } from "@/lib/store";
import type { StoreCopy } from "@/lib/store.copy";
import { themeOf } from "@/lib/store.themes";
import { HeroSlider } from "./HeroSlider";
import { ProductCard, PromoBanner, SectionHead } from "./StoreBlocks";
import { ThemedHead } from "./ThemeBlocks";
import { CountdownBand, ProductTabs } from "./SectionsClient";
import { ChevronIcon } from "./icons";

/**
 * 089 — the content blocks the theme references carry, beyond product rows:
 * a mid-page slideshow, a three-banner row, a brand-logo strip, image tiles,
 * a story (picture + text), a text block, an FAQ, an offer countdown and
 * product tabs. One markup each, shared by every theme; `store.css` lays them
 * out and each theme sheet dresses them. Headings go through the theme's own
 * heading so a block reads like the rest of its page.
 */

function Head({
  store,
  copy,
  title,
  sub,
  href,
}: {
  store: Store;
  copy: StoreCopy;
  title?: string | null;
  sub?: string | null;
  href?: string;
}) {
  if (!title) return null;
  const theme = themeOf(store.theme);
  return theme.id === "classic" ? (
    <SectionHead title={title} linkLabel={href ? sub : null} href={href} />
  ) : (
    <ThemedHead theme={theme} title={title} sub={sub} href={href} copy={copy} />
  );
}

function Pic({ slide, className }: { slide: StoreSlide; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={slide.image} alt={slide.title ?? ""} loading="lazy" decoding="async" className={className} />;
}

function MaybeLink({ href, className, children }: { href?: string | null; className: string; children: React.ReactNode }) {
  return href ? (
    <Link href={href} className={className}>
      {children}
    </Link>
  ) : (
    <div className={className}>{children}</div>
  );
}

export function ContentSection({
  s,
  store,
  copy,
}: {
  s: StoreSection;
  store: Store;
  copy: StoreCopy;
}) {
  const banners = s.banners ?? [];
  switch (s.type) {
    case "slider":
      return banners.length ? (
        <div className="st-th-section st-blk">
          <HeroSlider slides={banners} dir={store.locale === "ar" ? "rtl" : "ltr"} />
        </div>
      ) : null;

    case "triple_banner":
      return banners.length >= 3 ? (
        <section className="st-wrap st-th-section st-blk st-tri">
          {banners.slice(0, 3).map((b, i) => (
            <PromoBanner key={i} slide={b} />
          ))}
        </section>
      ) : null;

    case "brands":
      return banners.length ? (
        <section className="st-th-section st-blk st-brands-sec">
          <div className="st-wrap">
            <Head store={store} copy={copy} title={s.title || copy.brandsTitle} sub={s.subtitle} />
            <ul className="st-brands">
              {banners.map((b, i) => (
                <li key={i}>
                  <MaybeLink href={b.href} className="st-brand">
                    <Pic slide={b} />
                  </MaybeLink>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null;

    case "image_tiles":
      return banners.length ? (
        <section className="st-th-section st-blk st-tiles-sec">
          <div className="st-wrap">
            <Head store={store} copy={copy} title={s.title} sub={s.subtitle} />
            <div className="st-tiles" data-n={Math.min(banners.length, 6)}>
              {banners.map((b, i) => (
                <MaybeLink key={i} href={b.href} className="st-tile">
                  <Pic slide={b} />
                  <span className="st-tile-shade" />
                  {b.title ? <span className="st-tile-name">{b.title}</span> : null}
                </MaybeLink>
              ))}
            </div>
          </div>
        </section>
      ) : null;

    case "story": {
      const b = banners[0];
      if (!b) return null;
      return (
        <section className="st-wrap st-th-section st-blk st-story">
          <div className="st-story-media">
            <Pic slide={b} />
          </div>
          <div className="st-story-copy">
            {b.eyebrow ? <span className="st-story-eyebrow">{b.eyebrow}</span> : null}
            {s.title ? <h2 className="st-story-title">{s.title}</h2> : null}
            {s.text
              ? s.text.split(/\n{2,}/).map((p, i) => (
                  <p key={i} className="st-story-text">
                    {p}
                  </p>
                ))
              : null}
            {b.cta && b.href ? (
              <Link href={b.href} className="st-btn st-btn-main st-story-btn">
                {b.cta}
                <ChevronIcon size={16} className="st-story-chev" />
              </Link>
            ) : null}
          </div>
        </section>
      );
    }

    case "rich_text":
      return s.title || s.text ? (
        <section className="st-wrap st-th-section st-blk st-rich">
          {s.title ? <h2 className="st-rich-title">{s.title}</h2> : null}
          {s.subtitle ? <p className="st-rich-sub">{s.subtitle}</p> : null}
          {s.text
            ? s.text.split(/\n{2,}/).map((p, i) => (
                <p key={i} className="st-rich-text">
                  {p}
                </p>
              ))
            : null}
        </section>
      ) : null;

    case "faq": {
      const items = (s.faq ?? []).filter((f) => f.q && f.a);
      if (!items.length) return null;
      return (
        <section className="st-th-section st-blk st-faq-sec">
          <div className="st-wrap st-faq-wrap">
            <Head store={store} copy={copy} title={s.title || copy.faqTitle} sub={s.subtitle} />
            <div className="st-faq">
              {items.map((f, i) => (
                <details key={i} className="st-faq-item">
                  <summary>
                    <span>{f.q}</span>
                    <ChevronIcon size={16} className="st-faq-chev" />
                  </summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
          </div>
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{
              __html: JSON.stringify({
                "@context": "https://schema.org",
                "@type": "FAQPage",
                mainEntity: items.map((f) => ({
                  "@type": "Question",
                  name: f.q,
                  acceptedAnswer: { "@type": "Answer", text: f.a },
                })),
              }),
            }}
          />
        </section>
      );
    }

    case "countdown":
      return s.endsAt ? (
        <CountdownBand
          endsAt={s.endsAt}
          title={s.title}
          subtitle={s.subtitle}
          cta={s.cta}
          href={s.href}
        />
      ) : null;

    case "product_tabs": {
      const limit = s.limit ?? 8;
      const base = `/s/${store.slug}`;
      const lists: { label: string; products: StoreProduct[] }[] = [
        { label: copy.sortBest, products: [...store.products].sort((a, b) => b.ordersCount - a.ordersCount) },
        { label: copy.sortNew, products: [...store.products].sort((a, b) => b.createdAt.localeCompare(a.createdAt)) },
        ...store.categories.map((c) => ({
          label: c.name,
          products: store.products.filter((p) => p.categoryId === c.id),
        })),
      ].filter((l) => l.products.length);
      if (!lists.length) return null;
      return (
        <ProductTabs
          head={<Head store={store} copy={copy} title={s.title || copy.allProducts} sub={s.subtitle} href={`${base}/c/all`} />}
          tabs={lists.map((l) => ({
            label: l.label,
            panel: (
              <div className="st-grid st-th-grid st-ptabs-grid">
                {l.products.slice(0, limit).map((p) => (
                  <ProductCard key={p.pageId} p={p} store={store} copy={copy} />
                ))}
              </div>
            ),
          }))}
        />
      );
    }

    default:
      return null;
  }
}
