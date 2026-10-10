"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import {
  fetchWalletOverview,
  formatMoney,
  formatUsd,
  type WalletOverview,
} from "@/lib/api/wallet";

/**
 * The three wallet cards above the transaction table (031).
 *
 * Same tile treatment as the order-totals grid (`components/orders/TotalsCard`):
 * a tinted tile per concept, watermark icon, big tabular number + unit suffix —
 * colour is how you find the figure you want before reading a word.
 *
 *   1  Pending Balance     amber   — settled money an accountant has parked
 *   2  Withdrawn Balance    emerald — approved, available
 *   3  Estimated Revenue    violet  — projected payout of orders still in flight
 */

interface Props {
  /** Whose wallet — set when staff open a merchant's wallet. Null = mine. */
  userId?: string | null;
  /** Bump after an approve/hold/reject so the cards don't lag the table. */
  refreshKey?: number;
}

type Tile = {
  key: keyof Pick<
    WalletOverview,
    "pendingBase" | "withdrawnBase" | "estimatedBase"
  >;
  label: string;
  sub: string;
  skin: string;
  text: string;
  icon: React.ReactNode;
};

const TILES: Tile[] = [
  {
    key: "pendingBase",
    label: "Pending Balance",
    sub: "on hold",
    skin: "bg-amber-50 dark:bg-amber-500/10",
    text: "text-amber-700 dark:text-amber-300",
    icon: <ClockIcon />,
  },
  {
    key: "withdrawnBase",
    label: "Withdrawn Balance",
    sub: "available",
    skin: "bg-emerald-50 dark:bg-emerald-500/10",
    text: "text-emerald-700 dark:text-emerald-300",
    icon: <WalletIcon />,
  },
  {
    key: "estimatedBase",
    label: "Estimated Revenue",
    sub: "in flight",
    skin: "bg-violet-50 dark:bg-violet-500/10",
    text: "text-violet-700 dark:text-violet-300",
    icon: <PulseIcon />,
  },
];

export function WalletCards({ userId = null, refreshKey = 0 }: Props) {
  const [data, setData] = React.useState<WalletOverview | null>(null);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    // No synchronous reset — the page keys this component by `userId`, so a
    // different wallet is a fresh mount. `refreshKey` re-fetches in place.
    let cancelled = false;
    fetchWalletOverview(userId)
      .then((d) => !cancelled && setData(d))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [userId, refreshKey]);

  const unit = data?.baseCurrency ?? "USD";
  const invoiced = Boolean(data?.isInvoice);

  // Local-money view of a card (display only). Returns null ⇒ USD-only, which
  // is also what an older cached overview (no local fields) falls back to.
  const localOf = (key: Tile["key"]): { amount: string; currency: string } | null => {
    if (!data) return null;
    const m = {
      pendingBase: [data.pendingLocal, data.pendingCurrency],
      withdrawnBase: [data.withdrawnLocal, data.withdrawnCurrency],
      estimatedBase: [data.estimatedLocal, data.estimatedCurrency],
    }[key];
    const [amount, currency] = m;
    return amount && currency && currency !== "USD" ? { amount, currency } : null;
  };

  return (
    <div className="grid auto-rows-fr grid-cols-1 gap-2.5 sm:grid-cols-3">
      {TILES.map((tile) => {
        // 046 — a negative Withdrawn Balance is an INVOICE the merchant owes.
        // The tile turns red, is renamed, and shows the debt as a positive
        // figure in the invoice currency.
        const asInvoice = invoiced && tile.key === "withdrawnBase";
        const label = asInvoice ? "Invoice" : tile.label;
        const sub = asInvoice ? "amount due" : tile.sub;
        const skin = asInvoice
          ? "bg-red-50 dark:bg-red-500/10"
          : tile.skin;
        const text = asInvoice
          ? "text-red-700 dark:text-red-300"
          : tile.text;
        // Local money headlines only when the card is single-currency; the
        // USD truth then drops to a tiny line beneath. Otherwise USD alone.
        const local = asInvoice ? null : localOf(tile.key);
        const invoiceLocal =
          asInvoice && data && data.invoiceCurrency !== "USD"
            ? formatUsd(data.withdrawnBase.replace("-", ""))
            : null;
        const value =
          failed || !data
            ? failed
              ? "—"
              : "…"
            : asInvoice
              ? formatMoney(data.invoiceAmount, null)
              : local
                ? formatMoney(local.amount, null)
                : formatUsd(data[tile.key]);
        const valUnit = asInvoice
          ? (data?.invoiceCurrency ?? "USD")
          : local
            ? local.currency
            : unit;
        const usdNote =
          local && data ? formatUsd(data[tile.key]) : invoiceLocal;
        return (
          <div
            key={tile.key}
            className={cn(
              "relative flex flex-col justify-between overflow-hidden rounded-[var(--radius-lg)] p-3.5",
              skin,
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <p className={cn("min-w-0 text-xs font-semibold", text)}>
                {label}
                <span className="font-normal text-[var(--text-muted)]">
                  {" "}
                  • {sub}
                </span>
              </p>
              <span className={cn("shrink-0 opacity-20", text)}>
                {tile.icon}
              </span>
            </div>
            <p className="mt-1 flex items-baseline gap-1.5">
              <span
                className={cn(
                  "text-3xl font-extrabold leading-none tabular-nums",
                  text,
                )}
              >
                {value}
              </span>
              <span className={cn("text-sm font-bold", text)}>{valUnit}</span>
            </p>
            {usdNote && (
              <p className="mt-0.5 text-[11px] tabular-nums text-[var(--text-muted)]">
                ≈ {usdNote}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

const ICON = { className: "h-9 w-9", fill: "none", viewBox: "0 0 24 24" } as const;

function ClockIcon() {
  return (
    <svg {...ICON} aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M12 7v5l3 3"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
function WalletIcon() {
  return (
    <svg {...ICON} aria-hidden="true">
      <path
        d="M3 8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M16 12.5h4.5V17H16a2.25 2.25 0 0 1 0-4.5z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}
function PulseIcon() {
  return (
    <svg {...ICON} aria-hidden="true">
      <path
        d="M2 12h4l3 7 4-14 3 7h6"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
