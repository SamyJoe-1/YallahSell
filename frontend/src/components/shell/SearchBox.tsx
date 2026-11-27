"use client";
import { hasMerchantActions } from "@/lib/dashboard-kind";

import * as React from "react";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { quickSearch, type QuickSearchResult } from "@/lib/api/search";
import { useDashboardUser } from "@/components/shell/DashboardShell";
import { Icon } from "./icons";

// The public catalog is its own Next app on the products subdomain (same
// constant used by the /products list's "View"/"Marketplace" actions), so a
// merchant's product hit leaves the dashboard rather than routing within it.
const PRODUCTS_URL = process.env.NEXT_PUBLIC_PRODUCTS_URL ?? "http://localhost:3001";

interface Hit {
  kind: "order" | "product";
  id: string;
  href: string;
  title: string;
  /** Second line — phone for an order, price for a product. */
  sub: string;
  thumbnail: string | null;
  /** True when `href` is a full URL on another app (opened in a new tab)
   * rather than an in-app route pushed through the router. */
  external?: boolean;
}

/**
 * Flatten the API's two lists into one keyboard-navigable sequence.
 *
 * A matched product's destination depends on WHO is searching, same as the
 * /products list's row actions: an admin/staff caller lands on the product's
 * edit page (they manage it); a merchant lands on its public marketplace
 * page (they browse it like anyone else — editing goes through the
 * moderation flow, not a navbar shortcut).
 */
function toHits(r: QuickSearchResult, locale: "ar" | "en", isMerchant: boolean): Hit[] {
  const orders: Hit[] = r.orders.map((o) => ({
    kind: "order",
    id: o.id,
    // Merchants have no full-details page: they land on the orders list
    // filtered to this order. Staff go to the order's detail page.
    href: isMerchant ? `/orders?search=${encodeURIComponent(o.id)}&open=1` : `/orders/${o.id}`,
    title: o.clientName || `#${o.id}`,
    sub: o.phone ?? "",
    thumbnail: o.thumbnail,
  }));
  const products: Hit[] = r.products.map((p) => ({
    kind: "product",
    id: p.id,
    href: isMerchant ? `${PRODUCTS_URL}/product/${p.slug}` : `/products/${p.id}/edit`,
    title: (locale === "ar" ? p.titleAr : p.titleEn) || p.titleEn || p.titleAr,
    sub: p.price ?? "",
    thumbnail: p.thumbnail,
    external: isMerchant,
  }));
  return [...orders, ...products];
}

export function SearchBox({
  className,
  autoFocus,
  onDone,
}: {
  className?: string;
  autoFocus?: boolean;
  /** Called after a result is picked (lets a popup host close itself). */
  onDone?: () => void;
}) {
  const { t, locale } = useI18n();
  const router = useAppRouter();
  const me = useDashboardUser();
  const isMerchant = hasMerchantActions(me?.roleKey);
  const [q, setQ] = React.useState("");
  const [hits, setHits] = React.useState<Hit[] | null>(null);
  const [open, setOpen] = React.useState(false);
  const [active, setActive] = React.useState(0);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const seqRef = React.useRef(0);

  const onInput = (value: string) => {
    setQ(value);
    if (value.trim().length < 2) {
      seqRef.current++; // cancel any in-flight query
      setHits(null);
      setOpen(false);
    }
  };

  // Query after the user stops typing (300ms). The backend caches per term, so
  // a fast typist round-tripping the same prefix is one Redis GET, not a scan.
  React.useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return;
    const seq = ++seqRef.current;
    const timer = setTimeout(() => {
      void quickSearch(term)
        .then((r) => {
          if (seqRef.current !== seq) return; // stale response
          setHits(toHits(r, locale, isMerchant));
          setActive(0);
          setOpen(true);
        })
        .catch(() => {
          if (seqRef.current !== seq) return;
          setHits([]); // degrade to "no matches", never throw the shell
          setOpen(true);
        });
    }, 300);
    return () => clearTimeout(timer);
  }, [q, locale, isMerchant]);

  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  const go = (h: Hit) => {
    setOpen(false);
    setQ("");
    setHits(null);
    onDone?.();
    if (h.external) {
      window.open(h.href, "_blank", "noopener");
      return;
    }
    router.push(h.href);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open || !hits || hits.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => (i + 1) % hits.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (i - 1 + hits.length) % hits.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const h = hits[active];
      if (h) go(h);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  const firstProductIdx = hits?.findIndex((h) => h.kind === "product") ?? -1;

  return (
    <div ref={rootRef} className={cn("cs-search-box relative", className)}>
      <span className="pointer-events-none absolute inset-y-0 start-3 flex items-center text-[var(--text-faint)]">
        <Icon name="search" size={14} strokeWidth={2} />
      </span>
      <input
        type="search"
        autoFocus={autoFocus}
        value={q}
        onChange={(e) => onInput(e.target.value)}
        onFocus={() => hits && setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder={t("shell.search")}
        aria-label={t("shell.search")}
        role="combobox"
        aria-expanded={open}
        aria-controls="cs-search-results"
        className={cn(
          "h-9 w-full rounded-full border border-[var(--border-default,var(--border))] bg-[var(--surface-card)]/70 ps-9 pe-3",
          "text-[13px] font-medium text-[var(--text-heading)] placeholder:text-[var(--text-faint)]",
          "outline-none transition-all focus:border-primary-500 focus:ring-2 focus:ring-[var(--ring)]/30",
        )}
      />
      {open && hits && (
        <div
          id="cs-search-results"
          role="listbox"
          className="cs-glass cs-pop absolute start-0 end-0 top-[calc(100%+8px)] z-[70] overflow-hidden rounded-2xl p-1.5"
        >
          {hits.length === 0 && (
            <p className="px-3 py-2.5 text-[12.5px] font-medium text-[var(--text-muted)]">
              {t("shell.searchNoResults")}
            </p>
          )}
          {hits.map((h, i) => (
            <React.Fragment key={`${h.kind}-${h.id}`}>
              {i === 0 && h.kind === "order" && (
                <p className="px-3 pb-1 pt-1.5 text-[10px] font-bold uppercase tracking-wide text-[var(--text-faint)]">
                  {t("nav.orders")}
                </p>
              )}
              {i === firstProductIdx && (
                <p className="px-3 pb-1 pt-1.5 text-[10px] font-bold uppercase tracking-wide text-[var(--text-faint)]">
                  {t("nav.products")}
                </p>
              )}
              <button
                type="button"
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onClick={() => go(h)}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-start transition-colors",
                  i === active
                    ? "bg-[var(--surface-sunken)]"
                    : "hover:bg-[var(--surface-sunken)]",
                )}
              >
                <span className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-lg bg-[var(--surface-sunken)] text-[var(--text-faint)]">
                  {h.thumbnail ? (
                    // eslint-disable-next-line @next/next/no-img-element -- remote upload host, not a static asset
                    <img
                      src={h.thumbnail}
                      alt=""
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <Icon
                      name={h.kind === "order" ? "cart" : "products"}
                      size={14}
                    />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-bold text-[var(--text-heading)]">
                    {h.title}
                  </span>
                  {h.sub && (
                    <span className="block truncate text-[11px] font-medium text-[var(--text-muted)]">
                      {h.sub}
                    </span>
                  )}
                </span>
              </button>
            </React.Fragment>
          ))}
        </div>
      )}
    </div>
  );
}
