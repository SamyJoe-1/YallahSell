"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { formatMoney, formatUsd } from "@/lib/api/wallet";
import type { TraderWalletOverview, TraderWalletStage } from "@/lib/api/trader-wallet";

/**
 * The four trader cards, 2x2:
 *   Pieces Sold       delivered pieces, with dispatching / delivered / returned
 *   Due COD           earned on delivered paid orders, same three stages in money
 *   Withdrawn Balance everything paid out
 *   Available Balance Due COD minus Withdrawn
 */

const STAGES = [
  {
    key: "dispatching",
    label: "Dispatching",
    skin: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
    title: "Orders waiting for dispatch or on the way (estimated)",
  },
  {
    key: "delivered",
    label: "Delivered",
    skin: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
    title: "Delivered since the trader wallet started, including those not paid yet (estimated)",
  },
  {
    key: "returned",
    label: "Returned",
    skin: "bg-rose-500/15 text-rose-800 dark:text-rose-300",
    title: "Returned and refunded since the trader wallet started",
  },
] as const;

function Pills({
  data,
  value,
}: {
  data: TraderWalletOverview | null;
  value: (s: TraderWalletStage) => string;
}) {
  return (
    <div className="mt-2.5 flex flex-wrap gap-1.5">
      {STAGES.map((s) => (
        <span
          key={s.key}
          title={s.title}
          className={cn(
            "inline-flex items-baseline gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs",
            s.skin,
          )}
        >
          <span className="font-medium">{s.label}</span>
          <span className="font-bold tabular-nums">{data ? value(data[s.key]) : "…"}</span>
        </span>
      ))}
    </div>
  );
}

/** Also used by the purchase orders' cards. */
export function Card({
  label,
  sub,
  value,
  unit,
  usd,
  skin,
  text,
  children,
}: {
  label: string;
  sub?: string;
  value: string;
  unit: string;
  /** The USD figure, only when the headline is in another currency. */
  usd?: string | null;
  skin: string;
  text: string;
  children?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex flex-col justify-between rounded-[var(--radius-lg)] px-3.5 py-3",
        skin,
      )}
    >
      <p className={cn("text-xs font-semibold", text)}>
        {label}
        {sub && <span className="font-normal text-[var(--text-muted)]"> • {sub}</span>}
      </p>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-1.5">
        <span className={cn("text-3xl font-extrabold leading-none tabular-nums", text)}>
          {value}
        </span>
        <span className={cn("text-sm font-bold", text)}>{unit}</span>
        {usd && (
          <span className="text-[11px] tabular-nums text-[var(--text-muted)]">≈ {usd}</span>
        )}
      </p>
      {children}
    </div>
  );
}

export function TraderWalletCards({
  data,
  filtered,
}: {
  data: TraderWalletOverview | null;
  /** The table's filters are on, so the totals are not the whole wallet. */
  filtered: boolean;
}) {
  const cur = data?.currencyCode ?? "USD";
  const money = (src?: string): string => (src == null ? "…" : formatMoney(src));
  const usd = (base?: string): string | null =>
    base != null && cur !== "USD" ? formatUsd(base) : null;
  const owes = data?.availableBase.startsWith("-") ?? false;

  return (
    <div className="grid gap-2.5 sm:auto-rows-fr sm:grid-cols-2">
      <Card
        label="Pieces Sold"
        sub="delivered"
        value={data ? data.delivered.pieces.toLocaleString("en-US") : "…"}
        unit="pcs"
        skin="bg-violet-50 dark:bg-violet-500/10"
        text="text-violet-700 dark:text-violet-300"
      >
        <Pills data={data} value={(s) => s.pieces.toLocaleString("en-US")} />
      </Card>
      <Card
        label="Due COD"
        sub="delivered and paid"
        value={money(data?.dueSrc)}
        unit={cur}
        usd={usd(data?.dueBase)}
        skin="bg-amber-50 dark:bg-amber-500/10"
        text="text-amber-700 dark:text-amber-300"
      >
        <Pills data={data} value={(s) => formatMoney(s.src, s.currencyCode)} />
      </Card>
      <Card
        label="Withdrawn Balance"
        sub={filtered ? "filtered" : "all time"}
        value={money(data?.withdrawnSrc)}
        unit={cur}
        usd={usd(data?.withdrawnBase)}
        skin="bg-sky-50 dark:bg-sky-500/10"
        text="text-sky-700 dark:text-sky-300"
      />
      <Card
        label="Available Balance"
        sub={filtered ? "filtered" : owes ? "the trader owes this back" : "withdrawable"}
        value={money(data?.availableSrc)}
        unit={cur}
        usd={usd(data?.availableBase)}
        skin={owes ? "bg-red-50 dark:bg-red-500/10" : "bg-emerald-50 dark:bg-emerald-500/10"}
        text={owes ? "text-red-700 dark:text-red-300" : "text-emerald-700 dark:text-emerald-300"}
      />
    </div>
  );
}
