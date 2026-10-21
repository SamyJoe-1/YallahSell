import Link from "next/link";
import { formatMoney } from "@/lib/catalog";
import { discountPct, type Store, type StoreProduct, type StoreSlide } from "@/lib/store";
import { fill, type StoreCopy } from "@/lib/store.copy";
import { localeDigits } from "@/lib/text";
import {
  AddToCartButton,
  CartButton,
  CartDrawer,
  MenuButton,
  MobileMenu,
  MobileTabBar,
  SearchBox,
} from "./StoreClient";
import { ArrowIcon, CartIcon, ChevronIcon, FeatureIcon, SocialIcon, StarIcon } from "./icons";
import { WhatsAppIcon } from "@/components/landing/LandingExtras";

/**
 * The store's server-rendered building blocks. Zero client JS except the
 * islands imported from `StoreClient` (cart, search, menus, add-to-cart).
 * Layout and proportions mirror the reference store the owner chose: a white,
 * product-first page — announcement bar, two-row header, hero, trust strip,
 * product rows of six, category circles, wide promo banners, testimonials, a
 * four-up trust footer — in OUR palette and type (Tajawal / Poppins).
 */

/* ── Header ──────────────────────────────────────────────────────────────── */

export function StoreHeader({ store, copy }: { store: Store; copy: StoreCopy }) {
  const base = `/s/${store.slug}`;
  const nav = [
    { href: base, label: copy.home },
    { href: `${base}/c/all`, label: copy.allProducts },
    ...store.categories.slice(0, 7).map((c) => ({ href: `${base}/c/${c.slug}`, label: c.name })),
  ];
  return (
    <>
      {store.layout.announcement ? <div className="st-announce">{store.layout.announcement}</div> : null}
      <header className="st-header">
        <div className="st-wrap st-header-top">
          <MenuButton />
          <Link href={base} className="st-logo" aria-label={store.name}>
            {store.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={store.logoUrl} alt={store.name} height={48} />
            ) : (
              <>
                <span className="st-mark">{store.mark}</span>
                <span className="st-logo-name">{store.name}</span>
              </>
            )}
          </Link>
          <div className="st-only-desktop st-header-search">
            <SearchBox />
          </div>
          <div className="st-header-aside st-only-desktop">
            {store.whatsapp ? (
              <a href={`https://wa.me/${store.whatsapp}`} target="_blank" rel="noopener noreferrer" className="st-header-contact">
                <WhatsAppIcon />
                <span>{copy.whatsappUs}</span>
              </a>
            ) : store.tagline ? (
              <span className="st-header-tag">{store.tagline}</span>
            ) : null}
          </div>
          <div className="st-only-mobile">
            <CartButton />
          </div>
        </div>
        <div className="st-wrap st-header-nav st-only-desktop">
          <nav className="st-nav">
            {nav.map((n) => (
              <Link key={n.href} href={n.href}>
                {n.label}
              </Link>
            ))}
          </nav>
          <CartButton />
        </div>
        <div className="st-wrap st-only-mobile st-header-msearch">
          <SearchBox compact />
        </div>
      </header>
      <MobileMenu links={nav} />
      <CartDrawer />
    </>
  );
}

/* ── Footer ──────────────────────────────────────────────────────────────── */

export function StoreFooter({ store, copy }: { store: Store; copy: StoreCopy }) {
  const base = `/s/${store.slug}`;
  const socials = Object.entries(store.layout.socials).filter(([, v]) => Boolean(v)) as [string, string][];
  return (
    <footer className="st-footer">
      {store.layout.features.length ? (
        <div className="st-wrap">
          <FeatureStrip features={store.layout.features} variant="footer" />
        </div>
      ) : null}
      <div className="st-wrap st-footer-cols">
        <div className="st-footer-brand">
          <Link href={base} className="st-logo">
            {store.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={store.logoUrl} alt={store.name} height={44} />
            ) : (
              <>
                <span className="st-mark">{store.mark}</span>
                <span className="st-logo-name">{store.name}</span>
              </>
            )}
          </Link>
          {store.about || store.tagline ? <p>{store.about || store.tagline}</p> : null}
          {socials.length ? (
            <div className="st-socials">
              <span>{copy.followUs}:</span>
              {socials.map(([k, href]) => (
                <a key={k} href={href} target="_blank" rel="noopener noreferrer" aria-label={k}>
                  <SocialIcon name={k} />
                </a>
              ))}
            </div>
          ) : null}
        </div>
        <div>
          <h3>{copy.shopLinks}</h3>
          <ul>
            <li>
              <Link href={`${base}/c/all`}>{copy.allProducts}</Link>
            </li>
            {store.categories.slice(0, 8).map((c) => (
              <li key={c.id}>
                <Link href={`${base}/c/${c.slug}`}>{c.name}</Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3>{copy.helpLinks}</h3>
          <ul>
            <li>
              <Link href={base}>{copy.home}</Link>
            </li>
            <li>
              <Link href={`${base}/cart`}>{copy.yourCart}</Link>
            </li>
            <li>
              <Link href={`${base}/checkout`}>{copy.checkout}</Link>
            </li>
          </ul>
        </div>
        <div>
          <h3>{copy.contact}</h3>
          {store.whatsapp ? (
            <a className="st-footer-wa" href={`https://wa.me/${store.whatsapp}`} target="_blank" rel="noopener noreferrer">
              <WhatsAppIcon />
              <span dir="ltr">+{store.whatsapp}</span>
            </a>
          ) : null}
          <div className="st-paybadge">
            <FeatureIcon name="cash" size={22} />
            <span>{copy.cod}</span>
          </div>
        </div>
      </div>
      <div className="st-footer-bottom">
        © {new Date().getFullYear()} {store.name} — {copy.rights}
      </div>
      {store.whatsapp ? (
        <a className="st-wa-fab" href={`https://wa.me/${store.whatsapp}`} target="_blank" rel="noopener noreferrer">
          <WhatsAppIcon />
          <span>{copy.chat}</span>
        </a>
      ) : null}
      <MobileTabBar />
    </footer>
  );
}

/* ── Product card ────────────────────────────────────────────────────────── */

export function ProductCard({
  p,
  store,
  copy,
  priority = false,
}: {
  p: StoreProduct;
  store: Store;
  copy: StoreCopy;
  priority?: boolean;
}) {
  const href = `/s/${store.slug}/p/${p.slug}`;
  const pct = discountPct(p.price, p.compareAtPrice);
  const locale = store.locale;
  return (
    <article className="st-card">
      <Link href={href} className="st-card-media" aria-label={p.title}>
        {pct ? <span className="st-pct">-{localeDigits(pct, locale)}%</span> : null}
        {p.badge ? <span className="st-card-badge">{p.badge}</span> : null}
        {p.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={p.image.url}
            alt={p.image.alt || p.title}
            width={p.image.width}
            height={p.image.height}
            loading={priority ? "eager" : "lazy"}
            decoding="async"
            className="st-card-img"
          />
        ) : null}
        {p.hoverImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={p.hoverImage.url} alt="" loading="lazy" decoding="async" className="st-card-img st-card-img2" />
        ) : null}
        {!p.inStock ? <span className="st-card-out">{copy.soldOut}</span> : null}
      </Link>
      <div className="st-card-body">
        <h3 className="st-card-title">
          <Link href={href}>{p.title}</Link>
        </h3>
        <div className="st-card-price">
          {p.compareAtPrice ? <s>{formatMoney(p.compareAtPrice, locale)}</s> : null}
          <b className="st-num">{formatMoney(p.price, locale)}</b>
        </div>
        {p.offerQty && p.offerTotal ? (
          <span className="st-card-offer">
            {fill(copy.offerFor, { n: localeDigits(p.offerQty, locale), p: formatMoney(p.offerTotal, locale) })}
          </span>
        ) : p.freeShipping ? (
          <span className="st-card-free">{copy.freeDelivery}</span>
        ) : null}
        <AddToCartButton
          href={href}
          disabled={!p.inStock}
          line={
            p.defaultSkuCode
              ? {
                  pageId: p.pageId,
                  slug: p.slug,
                  skuCode: p.defaultSkuCode,
                  title: p.title,
                  variety: "",
                  image: p.image?.url ?? null,
                  unit: p.price,
                  offers: p.offers,
                  qty: 1,
                  countryCode: p.countryCode,
                }
              : null
          }
        />
      </div>
    </article>
  );
}

/* ── Product row (title + link + cards) ──────────────────────────────────── */

export function ProductRow({
  title,
  linkLabel,
  href,
  products,
  store,
  copy,
  eager = false,
}: {
  title: string;
  linkLabel?: string | null;
  href?: string;
  products: StoreProduct[];
  store: Store;
  copy: StoreCopy;
  eager?: boolean;
}) {
  if (!products.length) return null;
  return (
    <section className="st-wrap st-section">
      <SectionHead title={title} linkLabel={linkLabel} href={href} />
      <div className="st-grid st-grid-row">
        {products.map((p, i) => (
          <ProductCard key={p.pageId} p={p} store={store} copy={copy} priority={eager && i < 6} />
        ))}
      </div>
    </section>
  );
}

export function SectionHead({
  title,
  linkLabel,
  href,
}: {
  title: string;
  linkLabel?: string | null;
  href?: string;
}) {
  return (
    <div className="st-sechead">
      <h2>{title}</h2>
      {href && linkLabel ? (
        <Link href={href} className="st-sechead-link">
          {linkLabel}
        </Link>
      ) : null}
    </div>
  );
}

/* ── Category circles ────────────────────────────────────────────────────── */

export function CategoryCircles({ store, title }: { store: Store; title?: string | null }) {
  if (!store.categories.length) return null;
  const imgFor = (id: number) => store.products.find((p) => p.categoryId === id && p.image)?.image?.url;
  return (
    <section className="st-wrap st-section">
      {title ? (
        <div className="st-sechead st-sechead-center">
          <h2>{title}</h2>
        </div>
      ) : null}
      <div className="st-cats">
        {store.categories.map((c) => {
          const img = c.image || imgFor(c.id);
          return (
            <Link key={c.id} href={`/s/${store.slug}/c/${c.slug}`} className="st-cat">
              <span className="st-cat-ring">
                {img ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={img} alt="" loading="lazy" />
                ) : (
                  <span className="st-cat-fallback">{c.name.slice(0, 1)}</span>
                )}
              </span>
              <span className="st-cat-name">{c.name}</span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

/* ── Trust / feature strip ───────────────────────────────────────────────── */

export function FeatureStrip({
  features,
  variant = "bar",
}: {
  features: { icon: string; title: string; sub: string }[];
  variant?: "bar" | "footer";
}) {
  if (!features.length) return null;
  return (
    <ul className={variant === "footer" ? "st-features st-features-footer" : "st-features"}>
      {features.map((f, i) => (
        <li key={i}>
          <span className="st-feature-ic">
            <FeatureIcon name={f.icon} size={variant === "footer" ? 34 : 22} />
          </span>
          <span className="st-feature-txt">
            <b>{f.title}</b>
            {f.sub ? <span>{f.sub}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

/* ── Promo banners ───────────────────────────────────────────────────────── */

export function PromoBanner({ slide }: { slide: StoreSlide }) {
  const inner = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={slide.image} alt={slide.title ?? ""} loading="lazy" className="st-promo-img" />
      {slide.title || slide.subtitle || slide.cta ? (
        <span className="st-promo-text">
          {slide.eyebrow ? <span className="st-eyebrow">{slide.eyebrow}</span> : null}
          {slide.title ? <b>{slide.title}</b> : null}
          {slide.subtitle ? <span>{slide.subtitle}</span> : null}
          {slide.cta ? (
            <span className="st-btn st-btn-dark st-btn-sm">
              {slide.cta} <ArrowIcon size={16} />
            </span>
          ) : null}
        </span>
      ) : null}
    </>
  );
  return slide.href ? (
    <Link href={slide.href} className="st-promo">
      {inner}
    </Link>
  ) : (
    <div className="st-promo">{inner}</div>
  );
}

/* ── Testimonials ────────────────────────────────────────────────────────── */

export function Testimonials({
  items,
  title,
  locale,
}: {
  items: { name: string; text: string; rating: number }[];
  title: string;
  locale: "ar" | "en";
}) {
  if (!items.length) return null;
  const avg = items.reduce((s, t) => s + t.rating, 0) / items.length;
  return (
    <section className="st-wrap st-section st-reviews">
      <div className="st-reviews-sum">
        <b>{title}</b>
        <span className="st-stars">
          {[1, 2, 3, 4, 5].map((n) => (
            <StarIcon key={n} filled={n <= Math.round(avg)} />
          ))}
        </span>
        <span className="st-num">
          {localeDigits(avg.toFixed(1), locale)} · {localeDigits(items.length, locale)}
        </span>
      </div>
      <div className="st-reviews-track">
        {items.map((t, i) => (
          <figure key={i} className="st-review">
            <figcaption>
              <span className="st-review-av">{t.name.slice(0, 1)}</span>
              <b>{t.name}</b>
            </figcaption>
            <span className="st-stars">
              {[1, 2, 3, 4, 5].map((n) => (
                <StarIcon key={n} filled={n <= t.rating} />
              ))}
            </span>
            <blockquote>{t.text}</blockquote>
          </figure>
        ))}
      </div>
    </section>
  );
}

/* ── Breadcrumbs ─────────────────────────────────────────────────────────── */

export function Breadcrumbs({ items }: { items: { href?: string; label: string }[] }) {
  return (
    <nav className="st-crumbs" aria-label="breadcrumb">
      {items.map((it, i) => (
        <span key={i}>
          {i > 0 ? <ChevronIcon size={14} className="st-crumb-sep" /> : null}
          {it.href ? <Link href={it.href}>{it.label}</Link> : <span aria-current="page">{it.label}</span>}
        </span>
      ))}
    </nav>
  );
}

export function EmptyState({ text, href, cta }: { text: string; href: string; cta: string }) {
  return (
    <div className="st-empty">
      <CartIcon size={48} />
      <p>{text}</p>
      <Link href={href} className="st-btn st-btn-main">
        {cta}
      </Link>
    </div>
  );
}

/* ── Showcase hero (the store has no banner yet) ─────────────────────────── */

/**
 * A hero built from the store's own products: brand panel, name, tagline, a
 * call to action and the three best sellers as floating tiles. Used when the
 * seller has uploaded no banner — a packshot cropped to a wide hero looks
 * broken, a composed showcase looks designed.
 */
export function ShowcaseHero({ store, copy }: { store: Store; copy: StoreCopy }) {
  const tiles = [...store.products]
    .filter((p) => p.image)
    .sort((a, b) => b.ordersCount - a.ordersCount)
    .slice(0, 3);
  return (
    <section className="st-wrap">
      <div className="st-showcase">
        <div className="st-showcase-copy">
          {store.layout.announcement ? <span className="st-eyebrow">{copy.freeDelivery}</span> : null}
          <h1>{store.name}</h1>
          {store.tagline ? <p>{store.tagline}</p> : null}
          <Link href={`/s/${store.slug}/c/all`} className="st-btn st-btn-dark">
            {copy.allProducts} <ArrowIcon size={18} />
          </Link>
          <div className="st-showcase-chips">
            <span>
              <FeatureIcon name="cash" size={16} /> {copy.cod}
            </span>
            <span>
              <FeatureIcon name="truck" size={16} /> {copy.freeDelivery}
            </span>
          </div>
        </div>
        <div className="st-showcase-art" aria-hidden="true">
          {tiles.map((p, i) => (
            <Link key={p.pageId} href={`/s/${store.slug}/p/${p.slug}`} className="st-showcase-tile" tabIndex={-1}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.image!.url} alt="" loading={i === 0 ? "eager" : "lazy"} fetchPriority={i === 0 ? "high" : undefined} />
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
