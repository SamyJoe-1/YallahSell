"use client";

import * as React from "react";
import { openCartDrawer, useCart } from "@/lib/store-cart";
import { localeDigits } from "@/lib/text";
import { openMenu, SearchBox, useStore } from "./StoreClient";
import { ArrowUpIcon, BagIcon, ChevronIcon, MenuIcon, SearchIcon } from "./icons";

/**
 * 087 — the client islands the themes add. Same rule as `StoreClient`: only
 * what needs the browser (scroll position, a toggled panel, the cart count).
 */

/* ── Product row slider ──────────────────────────────────────────────────── */

/**
 * One line of cards that scrolls sideways. Native scroll-snap does the
 * sliding (touch swipe for free); the arrows step one card. `arrows="head"`
 * puts them in the heading row (between the title and "view all"), `"sides"`
 * floats them over the row's two edges. Optional autoplay advances one card
 * every 5s, pauses on hover/focus, and never runs under reduced motion.
 */
export function RowSlider({
  head,
  arrows,
  autoplay = false,
  children,
}: {
  head?: React.ReactNode;
  arrows: "head" | "sides";
  autoplay?: boolean;
  children: React.ReactNode;
}) {
  const { copy } = useStore();
  const track = React.useRef<HTMLDivElement | null>(null);
  const paused = React.useRef(false);

  const step = React.useCallback((dir: 1 | -1) => {
    const el = track.current;
    if (!el) return;
    const first = el.firstElementChild as HTMLElement | null;
    const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
    const w = (first?.offsetWidth ?? el.clientWidth) + gap;
    const rtl = getComputedStyle(el).direction === "rtl";
    const max = el.scrollWidth - el.clientWidth;
    const at = Math.abs(el.scrollLeft);
    // At the end, "next" wraps to the start (the reference sliders loop).
    if (dir === 1 && at >= max - 2) {
      el.scrollTo({ left: 0, behavior: "smooth" });
      return;
    }
    el.scrollBy({ left: (rtl ? -1 : 1) * dir * w, behavior: "smooth" });
  }, []);

  // Arrows only when the row actually overflows (a two-product row has
  // nothing to slide to). One ResizeObserver, no per-scroll work.
  const [overflow, setOverflow] = React.useState(false);
  React.useEffect(() => {
    const el = track.current;
    if (!el) return;
    const check = () => setOverflow(el.scrollWidth > el.clientWidth + 2);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  React.useEffect(() => {
    if (!autoplay || !overflow) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => {
      if (!paused.current && document.visibilityState === "visible") step(1);
    }, 5000);
    return () => window.clearInterval(id);
  }, [autoplay, overflow, step]);

  const btns = (
    <>
      <button type="button" className="st-rs-btn st-rs-prev" onClick={() => step(-1)} aria-label={copy.prev}>
        <ChevronIcon size={18} />
      </button>
      <button type="button" className="st-rs-btn st-rs-next" onClick={() => step(1)} aria-label={copy.next}>
        <ChevronIcon size={18} />
      </button>
    </>
  );

  return (
    <div
      className="st-rs"
      data-arrows={arrows}
      data-overflow={overflow ? "1" : undefined}
      onMouseEnter={() => (paused.current = true)}
      onMouseLeave={() => (paused.current = false)}
      onFocus={() => (paused.current = true)}
      onBlur={() => (paused.current = false)}
    >
      {head || arrows === "head" ? (
        <div className="st-rs-headrow">
          {head}
          {arrows === "head" ? <div className="st-rs-arrows">{btns}</div> : null}
        </div>
      ) : null}
      <div className="st-rs-body">
        <div className="st-rs-track" ref={track}>
          {children}
        </div>
        {arrows === "sides" ? btns : null}
      </div>
    </div>
  );
}

/* ── Header behaviour ────────────────────────────────────────────────────── */

/**
 * Sets `data-scrolled` on the header once the page has moved — the overlay
 * header turns solid, the others gain their drop shadow. One passive
 * listener, state only flips on the threshold (no re-render per scroll px).
 */
export function ThemeHeader({
  className,
  compactPin = false,
  children,
}: {
  className: string;
  /**
   * Once the page has scrolled past the whole header, pin only its main row
   * (the theme's CSS hides the utility bar and menu row under
   * `data-pinned`). A spacer of the header's measured height keeps the page
   * from jumping when the header leaves the flow.
   */
  compactPin?: boolean;
  children: React.ReactNode;
}) {
  const ref = React.useRef<HTMLElement | null>(null);
  const [scrolled, setScrolled] = React.useState(false);
  const [pinned, setPinned] = React.useState<number | null>(null);
  React.useEffect(() => {
    let full = ref.current?.offsetHeight ?? 0;
    const on = () => {
      setScrolled(window.scrollY > 40);
      if (!compactPin) return;
      // Measure the FULL header only while it is in flow — never the
      // compact pinned bar (a pending un-pin can still be on screen).
      const el = ref.current;
      if (el && !el.dataset.pinned) full = el.offsetHeight;
      setPinned(window.scrollY > full ? full : null);
    };
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, [compactPin]);
  return (
    <>
      {pinned !== null ? <div className="st-th-spacer" style={{ height: pinned }} aria-hidden="true" /> : null}
      <header
        ref={ref}
        className={className}
        data-scrolled={scrolled ? "1" : undefined}
        data-pinned={pinned !== null ? "1" : undefined}
      >
        {children}
      </header>
    </>
  );
}

/** Hamburger, optionally with its "Menu" label beside it. */
export function MenuTrigger({ label = false }: { label?: boolean }) {
  const { copy } = useStore();
  return (
    <button type="button" className="st-th-menu" onClick={openMenu} aria-label={copy.menu}>
      <MenuIcon size={22} />
      {label ? <span>{copy.menu}</span> : null}
    </button>
  );
}

/** Bag/cart glyph with the item count — the themes' header cart. */
export function CartTrigger() {
  const { slug, locale, copy, landingMode } = useStore();
  const { count } = useCart(slug);
  if (landingMode) return null;
  return (
    <button type="button" className="st-th-icon st-th-cart" onClick={openCartDrawer} aria-label={copy.cart}>
      <BagIcon size={21} />
      <span className="st-th-count">{localeDigits(count, locale)}</span>
    </button>
  );
}

/** Search glyph that drops the search field under the header. */
export function SearchTrigger() {
  const { copy } = useStore();
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <>
      <button
        type="button"
        className="st-th-icon"
        onClick={() => setOpen((v) => !v)}
        aria-label={copy.search}
        aria-expanded={open}
      >
        <SearchIcon size={20} />
      </button>
      <div className="st-th-searchpop" data-open={open ? "1" : undefined}>
        <div className="st-wrap">
          <SearchBox />
        </div>
      </div>
    </>
  );
}

export function BackToTop() {
  const { copy } = useStore();
  return (
    <button
      type="button"
      className="st-th-totop"
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
    >
      <span>{copy.backToTop}</span>
      <ArrowUpIcon size={16} />
    </button>
  );
}
