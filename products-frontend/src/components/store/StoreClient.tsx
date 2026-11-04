"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatMoney } from "@/lib/catalog";
import type { StoreCopy } from "@/lib/store.copy";
import {
  closeCartDrawer,
  lineTotal,
  openCartDrawer,
  useCart,
  useCartDrawer,
  type CartLine,
} from "@/lib/store-cart";
import { localeDigits } from "@/lib/text";
import {
  CartIcon,
  CloseIcon,
  GridIcon,
  HomeIcon,
  MenuIcon,
  SearchIcon,
  StoreIcon,
} from "./icons";

/**
 * The store's client islands. Everything else on every store page is server-
 * rendered; these are the pieces that genuinely need the browser: the cart
 * (localStorage), the drawer, the search box and the mobile menu.
 */

interface Ctx {
  slug: string;
  /** 090 — link base: `/s/<slug>`, or '' on the store's own host. */
  base: string;
  locale: "ar" | "en";
  copy: StoreCopy;
  /** 104 — landing-page mode: no cart anywhere, products open as landing pages. */
  landingMode?: boolean;
}
const StoreCtx = React.createContext<Ctx | null>(null);

export function StoreProvider({ value, children }: { value: Ctx; children: React.ReactNode }) {
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore(): Ctx {
  const v = React.useContext(StoreCtx);
  if (!v) throw new Error("useStore outside StoreProvider");
  return v;
}

/* ── Search ──────────────────────────────────────────────────────────────── */

export function SearchBox({ compact = false }: { compact?: boolean }) {
  const { slug, copy, base } = useStore();
  const router = useRouter();
  const [q, setQ] = React.useState("");
  return (
    <form
      className={compact ? "st-search st-search-sm" : "st-search"}
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        const term = q.trim();
        router.push(`${base}/c/all${term ? `?q=${encodeURIComponent(term)}` : ""}`);
      }}
    >
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={copy.searchPh}
        aria-label={copy.search}
      />
      <button type="submit" aria-label={copy.search}>
        <SearchIcon size={18} />
      </button>
    </form>
  );
}

/* ── Header cart pill ────────────────────────────────────────────────────── */

export function CartButton() {
  const { slug, locale, copy, landingMode } = useStore();
  const { count, subtotal } = useCart(slug);
  if (landingMode) return null;
  return (
    <button type="button" className="st-cartpill" onClick={openCartDrawer} aria-label={copy.cart}>
      <span className="st-cartpill-ic">
        <CartIcon size={20} />
        <span className="st-badge-count">{localeDigits(count, locale)}</span>
      </span>
      <span className="st-cartpill-sum">
        {subtotal ? formatMoney(subtotal, locale) : localeDigits(0, locale)}
      </span>
    </button>
  );
}

/* ── Cart drawer ─────────────────────────────────────────────────────────── */

export function CartDrawer() {
  const { slug, locale, copy, base } = useStore();
  const open = useCartDrawer();
  const { lines, subtotal, setQty, remove } = useCart(slug);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeCartDrawer();
    document.addEventListener("keydown", onKey);
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.documentElement.style.overflow = "";
    };
  }, [open]);

  return (
    <>
      <div className="st-scrim" data-open={open ? "1" : undefined} onClick={closeCartDrawer} />
      <aside
        className="st-drawer"
        data-open={open ? "1" : undefined}
        aria-hidden={!open}
        aria-label={copy.yourCart}
      >
        <header className="st-drawer-head">
          <h2>{copy.yourCart}</h2>
          <button type="button" onClick={closeCartDrawer} className="st-iconbtn">
            <CloseIcon size={18} />
            <span>{copy.close}</span>
          </button>
        </header>

        {lines.length === 0 ? (
          <div className="st-drawer-empty">
            <CartIcon size={44} />
            <p>{copy.emptyCart}</p>
            <button type="button" className="st-btn st-btn-outline" onClick={closeCartDrawer}>
              {copy.continueShopping}
            </button>
          </div>
        ) : (
          <>
            <ul className="st-drawer-lines">
              {lines.map((l) => (
                <DrawerLine
                  key={`${l.pageId}:${l.skuCode}`}
                  line={l}
                  base={base}
                  locale={locale}
                  copy={copy}
                  onQty={(n) => setQty(l.pageId, l.skuCode, n)}
                  onRemove={() => remove(l.pageId, l.skuCode)}
                />
              ))}
            </ul>
            <footer className="st-drawer-foot">
              <div className="st-drawer-total">
                <span>{copy.subtotal}:</span>
                <b>{subtotal ? formatMoney(subtotal, locale) : ""}</b>
              </div>
              <Link href={`${base}/cart`} className="st-btn st-btn-dark" onClick={closeCartDrawer}>
                {copy.viewCart}
              </Link>
              <Link href={`${base}/checkout`} className="st-btn st-btn-main" onClick={closeCartDrawer}>
                {copy.checkout}
              </Link>
            </footer>
          </>
        )}
      </aside>
    </>
  );
}

function DrawerLine({
  line,
  base,
  locale,
  copy,
  onQty,
  onRemove,
}: {
  line: CartLine;
  base: string;
  locale: "ar" | "en";
  copy: StoreCopy;
  onQty: (n: number) => void;
  onRemove: () => void;
}) {
  return (
    <li className="st-dline">
      <Link href={`${base}/p/${line.slug}`} onClick={closeCartDrawer} className="st-dline-img">
        {line.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={line.image} alt="" width={64} height={64} />
        ) : null}
      </Link>
      <div className="st-dline-body">
        <Link href={`${base}/p/${line.slug}`} onClick={closeCartDrawer} className="st-dline-title">
          {line.title}
        </Link>
        {line.variety ? <span className="st-dline-var">{line.variety}</span> : null}
        <div className="st-dline-row">
          <QtyStepper value={line.qty} onChange={onQty} locale={locale} label={copy.qty} />
          <b className="st-num">{formatMoney(lineTotal(line), locale)}</b>
        </div>
      </div>
      <button type="button" className="st-dline-x" onClick={onRemove} aria-label={copy.remove}>
        <CloseIcon size={14} />
      </button>
    </li>
  );
}

export function QtyStepper({
  value,
  onChange,
  locale,
  label,
  min = 1,
}: {
  value: number;
  onChange: (n: number) => void;
  locale: "ar" | "en";
  label: string;
  min?: number;
}) {
  return (
    <div className="st-qty" role="group" aria-label={label}>
      <button type="button" onClick={() => onChange(Math.min(20, value + 1))} aria-label="+">
        +
      </button>
      <span className="st-num">{localeDigits(value, locale)}</span>
      <button type="button" onClick={() => onChange(Math.max(min, value - 1))} aria-label="−" disabled={value <= min}>
        −
      </button>
    </div>
  );
}

/* ── Add to cart (cards and the product page) ────────────────────────────── */

export function useAddToCart() {
  const { slug, copy } = useStore();
  const { add } = useCart(slug);
  return React.useCallback(
    (line: CartLine): boolean => {
      let r = add(line);
      if (r === "country") {
        if (!window.confirm(copy.otherCountry)) return false;
        r = add(line, { replace: true });
      }
      openCartDrawer();
      return r === "added";
    },
    [add, copy.otherCountry],
  );
}

export function AddToCartButton({
  line,
  href,
  disabled,
  icon,
}: {
  /** Null when the product has several varieties — the button links to it. */
  line: CartLine | null;
  href: string;
  disabled?: boolean;
  /** 087 — the theme's glyph before the label (bag, cart), if any. */
  icon?: React.ReactNode;
}) {
  const { copy, landingMode } = useStore();
  const addToCart = useAddToCart();
  if (landingMode && !disabled) {
    return (
      <Link href={href} className="st-btn st-btn-main st-btn-block">
        {icon}
        {copy.buyNow}
      </Link>
    );
  }
  if (disabled) {
    return (
      <span className="st-btn st-btn-main st-btn-block" aria-disabled="true" data-disabled="1">
        {copy.soldOut}
      </span>
    );
  }
  if (!line) {
    return (
      <Link href={href} className="st-btn st-btn-main st-btn-block">
        {icon}
        {copy.chooseOptions}
      </Link>
    );
  }
  return (
    <button type="button" className="st-btn st-btn-main st-btn-block" onClick={() => addToCart(line)}>
      {icon}
      {copy.addToCart}
    </button>
  );
}

/* ── Mobile menu + bottom tab bar ────────────────────────────────────────── */

const menuListeners = new Set<() => void>();
let menuOpen = false;
const setMenu = (v: boolean) => {
  menuOpen = v;
  menuListeners.forEach((l) => l());
};
/** 087 — themed headers open the same drawer from their own buttons. */
export const openMenu = () => setMenu(true);
function useMenu() {
  return React.useSyncExternalStore(
    (cb) => {
      menuListeners.add(cb);
      return () => menuListeners.delete(cb);
    },
    () => menuOpen,
    () => false,
  );
}

export function MenuButton() {
  const { copy } = useStore();
  return (
    <button type="button" className="st-iconbtn st-only-mobile" onClick={() => setMenu(true)} aria-label={copy.menu}>
      <MenuIcon size={24} />
    </button>
  );
}

export function MobileMenu({
  links,
}: {
  links: { href: string; label: string }[];
}) {
  const { copy } = useStore();
  const open = useMenu();
  return (
    <>
      <div className="st-scrim" data-open={open ? "1" : undefined} onClick={() => setMenu(false)} />
      <aside className="st-drawer st-drawer-start" data-open={open ? "1" : undefined} aria-hidden={!open}>
        <header className="st-drawer-head">
          <h2>{copy.menu}</h2>
          <button type="button" onClick={() => setMenu(false)} className="st-iconbtn">
            <CloseIcon size={18} />
          </button>
        </header>
        <div className="st-menu-search">
          <SearchBox compact />
        </div>
        <nav className="st-menu-links">
          {links.map((l) => (
            <Link key={l.href} href={l.href} onClick={() => setMenu(false)}>
              {l.label}
            </Link>
          ))}
        </nav>
      </aside>
    </>
  );
}

export function MobileTabBar() {
  const { slug, locale, copy, base, landingMode } = useStore();
  const { count } = useCart(slug);
  return (
    <nav className="st-tabbar" aria-label={copy.menu}>
      <Link href={`${base}/c/all`}>
        <StoreIcon size={22} />
        <span>{copy.allProducts}</span>
      </Link>
      <Link href={base || "/"}>
        <HomeIcon size={22} />
        <span>{copy.home}</span>
      </Link>
      <button type="button" onClick={() => setMenu(true)}>
        <GridIcon size={22} />
        <span>{copy.categories}</span>
      </button>
      {landingMode ? null : (
      <button type="button" onClick={openCartDrawer}>
        <span className="st-tabbar-cart">
          <CartIcon size={22} />
          <span className="st-badge-count">{localeDigits(count, locale)}</span>
        </span>
        <span>{copy.cart}</span>
      </button>
      )}
    </nav>
  );
}
