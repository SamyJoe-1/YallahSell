"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { ProductBadge } from "@/lib/badges";

/**
 * The public catalog's product card, for the dashboard.
 *
 * THIS IS A PORT of `DefaultCard` in
 * `products-frontend/src/components/product/ProductCard.tsx` — same markup,
 * same classes, same 1:1 thumbnail, same badge (`lib/badges.tsx` is itself a
 * verbatim port), same one-line title, and the same card-only price rounding
 * and "price on request" fallback. The data comes from the backend's own
 * `toProductCard` mapper, so what shows here is exactly what a shopper sees.
 *
 * The only difference: it is a selectable button (the merchant picks cards)
 * instead of a link to the storefront. Keep it in step with the original.
 */

export interface CatalogMoney {
  amount: string;
  currencyCode: string;
  currencySymbol?: string | null;
}

export interface CatalogCardData {
  id: string;
  slug: string;
  title: string;
  thumbnail?: string | null;
  badge?: string | null;
  price?: CatalogMoney | null;
}

/** Card-only price tidying — see the original for the full reasoning. */
function roundCardAmount(amount: number): number {
  if (!Number.isFinite(amount)) return amount;
  const cents = Math.round(amount * 100);
  const whole = Math.floor(cents / 100);
  const frac = cents - whole * 100;
  if (frac >= 1 && frac <= 50) return whole;
  if (frac >= 95) return whole + 1;
  return amount;
}

function formatCardMoney(m: CatalogMoney, locale: "en" | "ar"): string {
  const n = roundCardAmount(Number(m.amount));
  const formatted = new Intl.NumberFormat(locale === "ar" ? "ar-SA" : "en-US", {
    minimumFractionDigits: n % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(n);
  return `${formatted} ${m.currencySymbol ?? m.currencyCode}`;
}

const PRICE_ON_REQUEST = { en: "Price on request", ar: "السعر عند الطلب" } as const;

function Thumb({ src, alt }: { src?: string | null; alt: string }) {
  const [settled, setSettled] = React.useState(false);
  const ref = React.useCallback((node: HTMLImageElement | null) => {
    if (node?.complete) setSettled(true);
  }, []);
  if (!src) {
    return (
      <div
        className="grid h-full w-full place-items-center text-3xl text-[var(--text-faint)]"
        aria-hidden
      >
        ⬚
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={ref}
      src={src}
      alt={alt}
      draggable={false}
      loading="lazy"
      decoding="async"
      onLoad={() => setSettled(true)}
      onError={() => setSettled(true)}
      className={cn(
        "h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.05]",
        settled ? "cs-media-in" : "cs-skeleton",
      )}
    />
  );
}

export function CatalogProductCard({
  product,
  selected = false,
  disabled = false,
  badgeNote,
  onSelect,
}: {
  product: CatalogCardData;
  selected?: boolean;
  disabled?: boolean;
  /** Small chip over the photo's bottom corner, e.g. "In My Products". */
  badgeNote?: string;
  onSelect?: () => void;
}) {
  const { locale } = useI18n();
  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled}
      aria-pressed={selected}
      className={cn(
        "group block w-full overflow-hidden rounded-[var(--radius-lg)] border bg-[var(--surface)] text-start",
        "transition-all duration-200 hover:-translate-y-0.5 hover:border-primary-300 hover:shadow-[var(--shadow-md)]",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
        "disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0",
        selected ? "border-primary-600 ring-2 ring-primary-600" : "border-[var(--border)]",
      )}
    >
      <div className="relative aspect-square overflow-hidden bg-[var(--surface-muted)]">
        <Thumb src={product.thumbnail} alt={product.title} />
        {product.badge && (
          <ProductBadge badge={product.badge} locale={locale} className="absolute start-2 top-2" />
        )}
        {badgeNote && (
          <span className="absolute bottom-2 start-2 rounded bg-success px-1.5 py-0.5 text-[10px] font-semibold text-white">
            {badgeNote}
          </span>
        )}
        {selected && (
          <span
            className="absolute end-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-primary-600 text-xs font-bold text-white"
            aria-hidden
          >
            ✓
          </span>
        )}
      </div>
      <div className="p-3">
        <h3 className="block max-w-full truncate text-sm font-semibold" title={product.title}>
          {product.title}
        </h3>
        {product.price ? (
          <p className="mt-1 text-sm font-bold text-primary-600 dark:text-primary-300">
            {formatCardMoney(product.price, locale)}
          </p>
        ) : (
          <span className="mt-1 inline-block text-sm font-semibold text-[var(--text-muted)]">
            {PRICE_ON_REQUEST[locale]}
          </span>
        )}
      </div>
    </button>
  );
}
