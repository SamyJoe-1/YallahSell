"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/lib/api/wallet";
import { useI18n } from "@/lib/i18n";
import { ProductBadge } from "@/lib/badges";
import type { LandingProductCard as CardData } from "@/lib/api/landing";

/**
 * Step 2's product card.
 *
 * EXACTLY five things render here, nothing else: photo, badge, title, price,
 * commission. No flag, no stock pill, no variety count, no "you set the
 * price" caption. If the price is absent the row is simply absent.
 *
 * The badge is `<ProductBadge>` — the SAME component the storefront's own
 * cards use (`lib/badges.tsx`, ported from `products-frontend` verbatim), not
 * a plain pill invented for this screen. `products.badge` is a raw content
 * column (`top_selling`, `limited`, …); rendering it through anything else is
 * how a merchant ends up looking at snake_case on one screen and a designed
 * pill on the other.
 *
 * Small footprint on purpose — this sits in a wall of eighteen, not a
 * browsing grid — and the price row is `justify-between`: the price at the
 * START, the commission as its own pill pinned to the END, never crowding it.
 */
export function LandingProductCard({
  product,
  selected,
  onSelect,
}: {
  product: CardData;
  selected: boolean;
  onSelect: () => void;
}) {
  const { locale } = useI18n();
  const price = product.suggestedPrice;

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        "group block overflow-hidden rounded-[var(--radius-md)] border bg-[var(--surface)] text-start",
        "transition-colors",
        selected
          ? "border-primary-500 ring-2 ring-primary-500/40"
          : "border-[var(--border)] hover:border-primary-300",
      )}
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-[var(--surface-muted)]">
        {product.thumbnail ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={product.thumbnail}
            alt={product.title}
            draggable={false}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
          />
        ) : (
          <div className="grid h-full w-full place-items-center text-xl text-[var(--text-faint)]" aria-hidden>
            ⬚
          </div>
        )}
        {product.badge ? (
          <ProductBadge
            badge={product.badge}
            locale={locale}
            className="absolute start-1.5 top-1.5 !px-1.5 !py-0.5 !text-[8px]"
          />
        ) : null}
      </div>

      <div className="p-1.5">
        <h3 className="cs-clamp-1 text-xs font-semibold" title={product.title}>
          {product.title}
        </h3>
        {price ? (
          <div className="mt-0.5 flex items-center justify-between gap-1">
            <span className="text-xs font-bold text-primary-600 dark:text-primary-300">
              {formatMoney(price.amount, price.currencyCode)}
            </span>
            {product.commission ? (
              <span className="shrink-0 rounded-full bg-success/12 px-1.5 py-0.5 text-[10px] font-bold leading-none text-success">
                +{formatMoney(product.commission.amount, product.commission.currencyCode)}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    </button>
  );
}
