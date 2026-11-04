import Link from "next/link";
import type { Store } from "@/lib/store";
import type { StoreCopy } from "@/lib/store.copy";
import type { StoreThemeSpec } from "@/lib/store.themes";
import { CartDrawer, MobileMenu, MobileTabBar, SearchBox } from "./StoreClient";
import { BackToTop, CartTrigger, MenuTrigger, SearchTrigger, ThemeHeader } from "./ThemeClient";
import { ChevronIcon, FeatureIcon, PhoneIcon, SocialIcon } from "./icons";
import { WhatsAppIcon } from "@/components/landing/LandingExtras";

/**
 * 087 — the theme chrome: headers, footer and the category blocks of the
 * non-classic themes. Server-rendered; the only client parts are the islands
 * from `ThemeClient` (menu/search/cart triggers, scroll state, back-to-top).
 * Markup is shared across themes where the references share structure, and
 * each theme's stylesheet (`public/store-themes/<id>.css`) gives it its look.
 */

function navLinks(store: Store, copy: StoreCopy) {
  const base = store.base;
  return [
    { href: base || "/", label: copy.home },
    { href: `${base}/c/all`, label: copy.allProducts },
    ...store.categories.slice(0, 7).map((c) => ({ href: `${base}/c/${c.slug}`, label: c.name })),
  ];
}

function Logo({ store, height }: { store: Store; height: number }) {
  return (
    <Link href={store.base || "/"} className="st-logo st-th-logo" aria-label={store.name}>
      {store.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={store.logoUrl} alt={store.name} height={height} />
      ) : (
        <span className="st-th-wordmark">{store.name}</span>
      )}
    </Link>
  );
}

/* ── Headers ─────────────────────────────────────────────────────────────── */

export function ThemedHeader({ store, copy, theme }: { store: Store; copy: StoreCopy; theme: StoreThemeSpec }) {
  const nav = navLinks(store, copy);
  const announce = store.layout.announcement;
  const wa = store.whatsapp;

  const topbar = theme.topbar ? (
    <div className="st-th-top">
      <div className="st-wrap st-th-toprow">
        <span className="st-th-topnote">{store.tagline || copy.cod}</span>
        {wa ? (
          <a href={`https://wa.me/${wa}`} target="_blank" rel="noopener noreferrer" className="st-th-topcontact">
            <PhoneIcon size={15} />
            <span dir="ltr">+{wa}</span>
          </a>
        ) : null}
      </div>
    </div>
  ) : null;

  const navRow = (
    <nav className="st-wrap st-th-nav" aria-label={copy.menu}>
      {nav.map((n, i) => (
        <Link key={n.href} href={n.href}>
          {n.label}
          {i > 1 ? <ChevronIcon size={13} className="st-th-navchev" /> : null}
        </Link>
      ))}
    </nav>
  );

  let body: React.ReactNode;
  switch (theme.header) {
    case "drawer":
      // Full-width bar: labelled menu at the start, logo centred, icons at the end.
      body = (
        <div className="st-th-bar">
          <div className="st-wrap st-th-row">
            <div className="st-th-start">
              <MenuTrigger label />
            </div>
            <Logo store={store} height={32} />
            <div className="st-th-end">
              <SearchTrigger />
              <CartTrigger />
            </div>
          </div>
        </div>
      );
      break;
    case "search":
      // Logo, a wide search field, icons; menu row underneath.
      body = (
        <>
          <div className="st-th-bar">
            <div className="st-wrap st-th-row">
              <div className="st-th-start st-th-mob">
                <MenuTrigger />
              </div>
              <Logo store={store} height={44} />
              <div className="st-th-searchwrap">
                <SearchBox />
              </div>
              <div className="st-th-end">
                <span className="st-th-mob">
                  <SearchTrigger />
                </span>
                <CartTrigger />
              </div>
            </div>
          </div>
          {navRow}
        </>
      );
      break;
    default:
      // "center" and "overlay": search at the start, logo centred, cart at
      // the end, the menu row centred underneath.
      body = (
        <>
          <div className="st-th-bar">
            <div className="st-wrap st-th-row">
              <div className="st-th-start">
                <span className="st-th-mob">
                  <MenuTrigger />
                </span>
                <span className={theme.header === "overlay" ? "st-th-desk" : undefined}>
                  <SearchTrigger />
                </span>
              </div>
              <Logo store={store} height={theme.header === "overlay" ? 64 : 40} />
              <div className="st-th-end">
                {theme.header === "overlay" ? (
                  // The reference moves search to the cart's side on phones.
                  <span className="st-th-mob">
                    <SearchTrigger />
                  </span>
                ) : null}
                <CartTrigger />
              </div>
            </div>
          </div>
          {navRow}
        </>
      );
  }

  const announceBar =
    announce && theme.announce !== "after-hero" && theme.announce !== "ticker" ? <div className="st-announce st-th-announce">{announce}</div> : null;

  return (
    <>
      {theme.announce === "top" ? announceBar : null}
      <ThemeHeader className={`st-th st-th-${theme.header}`} compactPin={theme.header === "overlay"}>
        {theme.announce === "ticker" && announce ? <AnnouncementTicker text={announce} /> : null}
        {topbar}
        {body}
      </ThemeHeader>
      {theme.announce === "under-header" ? announceBar : null}
      <MobileMenu links={nav} />
      <CartDrawer />
    </>
  );
}

/**
 * The announcement as a ticker band right under the hero (heritage). Pure CSS
 * marquee: the text is repeated so the loop is seamless; the copies are
 * `aria-hidden`, screen readers get it once.
 */
export function AnnouncementTicker({ text }: { text: string }) {
  return (
    <div className="st-th-ticker" role="note">
      <div className="st-th-ticker-track">
        {Array.from({ length: 8 }, (_, i) => (
          <span key={i} aria-hidden={i > 0 ? "true" : undefined}>
            {text}
            <i className="st-th-ticker-sep">✦</i>
          </span>
        ))}
      </div>
    </div>
  );
}

/* ── Footer ──────────────────────────────────────────────────────────────── */

export function ThemedFooter({ store, copy, theme }: { store: Store; copy: StoreCopy; theme: StoreThemeSpec }) {
  const base = store.base;
  const socials = Object.entries(store.layout.socials).filter(([, v]) => Boolean(v)) as [string, string][];
  return (
    <footer className={`st-tf st-tf-${theme.footer}`}>
      {theme.footer === "dark" ? (
        <div className="st-tf-totop">
          <BackToTop />
        </div>
      ) : null}
      <div className="st-wrap st-tf-cols">
        <div className="st-tf-brand">
          <Logo store={store} height={48} />
          {store.about || store.tagline ? <p>{store.about || store.tagline}</p> : null}
        </div>
        <div className="st-tf-col">
          <h3>{copy.shopLinks}</h3>
          <ul>
            <li>
              <Link href={`${base}/c/all`}>{copy.allProducts}</Link>
            </li>
            {store.categories.slice(0, 6).map((c) => (
              <li key={c.id}>
                <Link href={`${base}/c/${c.slug}`}>{c.name}</Link>
              </li>
            ))}
          </ul>
        </div>
        <div className="st-tf-col">
          <h3>{copy.helpLinks}</h3>
          <ul>
            <li>
              <Link href={base || "/"}>{copy.home}</Link>
            </li>
            {store.landingMode ? null : (
              <>
                <li>
                  <Link href={`${base}/cart`}>{copy.yourCart}</Link>
                </li>
                <li>
                  <Link href={`${base}/checkout`}>{copy.checkout}</Link>
                </li>
              </>
            )}
            <li>
              <Link href={`${base}/privacy`}>{copy.privacy}</Link>
            </li>
            <li>
              <Link href={`${base}/report`} rel="nofollow">{copy.report}</Link>
            </li>
          </ul>
        </div>
        <div className="st-tf-col">
          <h3>{copy.contact}</h3>
          {store.whatsapp ? (
            <a className="st-tf-wa" href={`https://wa.me/${store.whatsapp}`} target="_blank" rel="noopener noreferrer">
              <WhatsAppIcon />
              <span dir="ltr">+{store.whatsapp}</span>
            </a>
          ) : null}
          {socials.length ? (
            <div className="st-tf-socials">
              {socials.map(([k, href]) => (
                <a key={k} href={href} target="_blank" rel="noopener noreferrer" aria-label={k}>
                  <SocialIcon name={k} />
                </a>
              ))}
            </div>
          ) : null}
        </div>
      </div>
      <div className="st-tf-bottom">
        <div className="st-wrap st-tf-bottomrow">
          <span>
            © {new Date().getFullYear()} {store.name} — {copy.rights}
          </span>
          <span className="st-tf-pay">
            <FeatureIcon name="cash" size={18} />
            {copy.cod}
          </span>
        </div>
      </div>
      {store.whatsapp ? (
        <a className="st-wa-fab st-tf-fab" href={`https://wa.me/${store.whatsapp}`} target="_blank" rel="noopener noreferrer" aria-label={copy.chat}>
          <WhatsAppIcon />
        </a>
      ) : null}
      <MobileTabBar />
    </footer>
  );
}

/* ── Section heading ─────────────────────────────────────────────────────── */

/**
 * The themed heading. `sub` is the section's subtitle; themes whose heading
 * carries a "view all" link use it as that link's label (falling back to the
 * stock "View all"), the centred themes show it as a line of text instead.
 */
export function ThemedHead({
  theme,
  title,
  sub,
  href,
  copy,
}: {
  theme: StoreThemeSpec;
  title: string;
  sub?: string | null;
  href?: string;
  copy: StoreCopy;
}) {
  switch (theme.head) {
    case "center-sub":
      return (
        <div className="st-th-head st-th-head-center">
          <h2>{title}</h2>
          <span className="st-th-divider" aria-hidden="true" />
          {sub ? <p>{sub}</p> : null}
        </div>
      );
    case "center-lines":
      return (
        <div className="st-th-head st-th-head-lines">
          <h2>{title}</h2>
        </div>
      );
    default:
      // start-arrows / start-more: title at the start, "view all" at the end
      // (RowSlider puts its arrows between them).
      return (
        <div className={`st-th-head st-th-head-${theme.head}`}>
          <h2>{title}</h2>
          {href ? (
            <Link href={href} className="st-th-viewall">
              {copy.viewAll}
            </Link>
          ) : null}
        </div>
      );
  }
}

/** The outline "view all" button some themes put UNDER a product row. */
export function ViewAllButton({ href, label }: { href: string; label: string }) {
  return (
    <div className="st-th-morewrap">
      <Link href={href} className="st-th-more">
        {label}
        <ChevronIcon size={14} className="st-th-morechev" />
      </Link>
    </div>
  );
}

/* ── Category blocks ─────────────────────────────────────────────────────── */

export function ThemedCategories({
  store,
  title,
  theme,
  copy,
}: {
  store: Store;
  title: string;
  theme: StoreThemeSpec;
  copy: StoreCopy;
}) {
  if (!store.categories.length) return null;
  const imgFor = (id: number) => store.products.find((p) => p.categoryId === id && p.image)?.image?.url;
  const cats = store.categories.map((c) => ({ ...c, img: c.image || imgFor(c.id) || null }));
  const href = (slug: string) => `${store.base}/c/${slug}`;

  if (theme.cats === "banners" || theme.cats === "tiles") {
    // Image banners with the name laid over them. "banners": two to a row,
    // every third one full width (the reference's rhythm); "tiles": four
    // squares to a row.
    return (
      <section className={`st-th-section st-th-cats st-th-cats-${theme.cats}`}>
        <div className="st-wrap">
          <ThemedHead theme={theme} title={title} copy={copy} href={`${store.base}/c/all`} />
          <div className="st-th-catgrid">
            {cats.map((c) => (
              <Link key={c.id} href={href(c.slug)} className="st-th-catbanner">
                {c.img ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={c.img} alt="" loading="lazy" decoding="async" />
                ) : null}
                <span className="st-th-catshade" />
                <span className="st-th-catname">{c.name}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>
    );
  }

  // circles / big-circles / band-circles: a ring per category, name under it.
  return (
    <section className={`st-th-section st-th-cats st-th-cats-${theme.cats}`}>
      <div className="st-wrap">
        <ThemedHead theme={theme} title={title} copy={copy} />
        <div className="st-th-circles">
          {cats.map((c) => (
            <Link key={c.id} href={href(c.slug)} className="st-th-circle">
              <span className="st-th-ring">
                {c.img ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={c.img} alt="" loading="lazy" decoding="async" />
                ) : (
                  <span className="st-cat-fallback">{c.name.slice(0, 1)}</span>
                )}
              </span>
              <span className="st-th-circlename">{c.name}</span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
