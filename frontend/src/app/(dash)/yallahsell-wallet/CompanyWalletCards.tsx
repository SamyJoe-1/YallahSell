"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { DARK_CARD, DarkLine } from "@/app/(dash)/orders/OrderStatusStrip";
import { formatMoney, formatUsd } from "@/lib/api/wallet";
import type { CompanyWalletSummary } from "@/lib/api/company-wallet";

/**
 * The three cards, drawn like the merchant wallet's (`wallet/WalletCards`).
 * Total Fees is green here: it is what the company earns.
 */
const TILES = [
  {
    key: "orders",
    label: "Total Orders",
    skin: "bg-violet-50 dark:bg-violet-500/10",
    text: "text-violet-700 dark:text-violet-300",
    path: "M2 12h4l3 7 4-14 3 7h6",
  },
  {
    key: "fees",
    label: "Total Fees",
    skin: "bg-emerald-50 dark:bg-emerald-500/10",
    text: "text-emerald-700 dark:text-emerald-300",
    path: "M6 3h12v18l-3-2-3 2-3-2-3 2V3zM9 8h6M9 12h6",
  },
  {
    key: "withdrawn",
    label: "Total Withdrawn",
    skin: "bg-sky-50 dark:bg-sky-500/10",
    text: "text-sky-700 dark:text-sky-300",
    path: "M12 4v11m0 0-4-4m4 4 4-4M5 19h14",
  },
] as const;

const Watermark = ({ d }: { d: string }) => (
  <svg className="h-full w-full" fill="none" viewBox="0 0 24 24" aria-hidden="true">
    <path d={d} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export function CompanyWalletCards({
  data,
  failed,
}: {
  data: CompanyWalletSummary | null;
  failed: boolean;
}) {
  const views = TILES.map((tile) => {
    const c = data?.[tile.key];
    const local = c && c.currency !== "USD";
    return {
      tile,
      value: failed ? "—" : !c ? "…" : local ? formatMoney(c.amount, null) : formatUsd(c.base),
      unit: c?.currency ?? "USD",
      usd: local ? `≈ ${formatUsd(c.base)}` : null,
    };
  });

  return (
    <>
      <div className="hidden auto-rows-fr gap-2.5 sm:grid sm:grid-cols-3">
        {views.map(({ tile, value, unit, usd }) => (
          <div
            key={tile.key}
            className={cn(
              "relative flex flex-col justify-between overflow-hidden rounded-[var(--radius-lg)] px-3.5 py-2.5",
              tile.skin,
            )}
          >
            <p className={cn("min-w-0 pe-14 text-xs font-semibold", tile.text)}>{tile.label}</p>
            <span
              className={cn(
                "pointer-events-none absolute end-2 top-1/2 h-14 w-14 -translate-y-1/2 opacity-20",
                tile.text,
              )}
            >
              <Watermark d={tile.path} />
            </span>
            <p className="mt-1 flex flex-wrap items-baseline gap-1.5">
              <span className={cn("text-3xl font-extrabold leading-none tabular-nums", tile.text)}>
                {value}
              </span>
              <span className={cn("text-sm font-bold", tile.text)}>{unit}</span>
              {usd && (
                <span className="text-[11px] tabular-nums text-[var(--text-muted)]">{usd}</span>
              )}
            </p>
          </div>
        ))}
      </div>

      {/* <640: one dark card, a line per figure, as on the merchant wallet. */}
      <div className={cn(DARK_CARD, "flex flex-col gap-0.5 sm:hidden")}>
        {views.map(({ tile, value, unit, usd }) => (
          <DarkLine
            key={tile.key}
            label={tile.label}
            value={`${value} ${unit}`}
            approx={usd}
            valueClass={tile.text}
            icon={<Watermark d={tile.path} />}
          />
        ))}
      </div>
    </>
  );
}
