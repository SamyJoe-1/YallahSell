"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { DARK_CARD, DarkLine } from "@/app/(dash)/orders/OrderStatusStrip";
import {
  fetchWalletOverview,
  formatMoney,
  formatUsd,
  type WalletOverview,
} from "@/lib/api/wallet";

/**
 * The six wallet cards above the transaction table (031, 080).
 *
 * Same tile treatment as the order-totals grid (`components/orders/TotalsCard`):
 * a tinted tile per concept, watermark icon, big tabular number + unit suffix —
 * colour is how you find the figure you want before reading a word.
 *
 *   1  Available Balance   emerald — approved, withdrawable (was "Withdrawn Balance")
 *   2  Pending Balance     amber   — settled money an accountant has parked
 *   3  Total Withdrawn     sky     — everything ever cashed out
 *   4  Unpaid Balance      orange  — delivered, cash not confirmed yet (080)
 *   5  Estimated Revenue   violet  — projected payout of orders still in flight
 *   6  Total Fees          rose    — every fee ever charged, net of resets
 *
 * A delivered Payment-ON order leaves Estimated Revenue the moment it delivers
 * and sits in Unpaid Balance until "Set as paid" moves it to Available Balance.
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
    | "pendingBase"
    | "withdrawnBase"
    | "estimatedBase"
    | "unpaidBase"
    | "totalWithdrawnBase"
    | "feesBase"
  >;
  label: string;
  sub: string;
  skin: string;
  text: string;
  icon: React.ReactNode;
};

const TILES: Tile[] = [
  {
    key: "estimatedBase",
    label: "Total Orders",
    sub: "Paid",
    skin: "bg-violet-50 dark:bg-violet-500/10",
    text: "text-violet-700 dark:text-violet-300",
    icon: <PulseIcon />,
  },
  {
    key: "feesBase",
    label: "Total Fees",
    sub: "all orders",
    skin: "bg-rose-50 dark:bg-rose-500/10",
    text: "text-rose-700 dark:text-rose-300",
    icon: <ReceiptIcon />,
  },
  {
    key: "totalWithdrawnBase",
    label: "Total Withdrawn",
    sub: "all time",
    skin: "bg-sky-50 dark:bg-sky-500/10",
    text: "text-sky-700 dark:text-sky-300",
    icon: <OutIcon />,
  },
  {
    key: "withdrawnBase",
    label: "Available Balance",
    sub: "withdrawable",
    skin: "bg-emerald-50 dark:bg-emerald-500/10",
    text: "text-emerald-700 dark:text-emerald-300",
    icon: <WalletIcon />,
  },
  {
    key: "unpaidBase",
    label: "Unpaid Orders",
    sub: "awaiting cash",
    skin: "bg-orange-50 dark:bg-orange-500/10",
    text: "text-orange-700 dark:text-orange-300",
    icon: <HourglassIcon />,
  },
  {
    key: "pendingBase",
    label: "Pending Balance",
    sub: "on hold",
    skin: "bg-amber-50 dark:bg-amber-500/10",
    text: "text-amber-700 dark:text-amber-300",
    icon: <ClockIcon />,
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
      unpaidBase: [data.unpaidLocal, data.unpaidCurrency],
      totalWithdrawnBase: [data.totalWithdrawnLocal, data.totalWithdrawnCurrency],
      feesBase: [data.feesLocal, data.feesCurrency],
    }[key];
    const [amount, currency] = m;
    return amount && currency && currency !== "USD" ? { amount, currency } : null;
  };

  // One pass computes every tile's label / skin / figure; the desktop grid and
  // the mobile card below both render from it, so they can never disagree.
  const views = TILES.map((tile) => {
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
        // 143 — staff hold part of the balance; the figure above is already
        // without it. Nothing at all when there is no hold.
        const hold =
          tile.key === "withdrawnBase" && !asInvoice && data?.holdLocal ? (
            <span className="whitespace-nowrap text-[10px] font-medium leading-none tabular-nums text-[var(--color-warning)]">
              Hold {formatMoney(data.holdLocal, null)}
              <sub>[{data.withdrawnCurrency ?? unit}]</sub>
            </span>
          ) : null;
        return { tile, label, sub, skin, text, value, valUnit, usdNote, asInvoice, hold };
  });

  return (
    <>
    <div className="hidden auto-rows-fr gap-2.5 sm:grid sm:grid-cols-2 md:grid-cols-3">
      {views.map(({ tile, label, sub, skin, text, value, valUnit, usdNote, hold }) => {
        return (
          <div
            key={tile.key}
            className={cn(
              "relative flex flex-col justify-between overflow-hidden rounded-[var(--radius-lg)] px-3.5 py-2.5",
              skin,
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <p className={cn("min-w-0 pe-14 text-xs font-semibold", text)}>
                {label}
                <span className="font-normal text-[var(--text-muted)]">
                  {" "}
                  • {sub}
                </span>
              </p>
              {/* Watermark: big, but taken out of the flow so it cannot add height. */}
              <span
                className={cn(
                  "pointer-events-none absolute end-2 top-1/2 h-14 w-14 -translate-y-1/2 opacity-20",
                  text,
                )}
              >
                {tile.icon}
              </span>
            </div>
            <p className={cn("mt-1 flex items-baseline gap-1.5", hold && "flex-wrap")}>
              <span
                className={cn(
                  "text-3xl font-extrabold leading-none tabular-nums",
                  text,
                )}
              >
                {value}
              </span>
              <span className={cn("text-sm font-bold", text)}>{valUnit}</span>
              {hold}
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

    {/* <640: the same treatment /orders uses for its status cards — ONE dark
        card, a line per figure (icon + name at the start, coloured value at
        the end) instead of six tall tiles stacked down the screen. */}
    <div className={cn(DARK_CARD, "flex flex-col gap-0.5 sm:hidden")}>
      {views.map(({ tile, label, text, value, valUnit, usdNote, hold }) => (
        <DarkLine
          key={tile.key}
          label={label}
          value={`${value} ${valUnit}`}
          approx={usdNote ? `≈ ${usdNote}` : null}
          count={hold}
          valueClass={text}
          icon={tile.icon}
        />
      ))}
    </div>
    </>
  );
}

const ICON = { className: "h-full w-full", fill: "none", viewBox: "0 0 24 24" } as const;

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
function OutIcon() {
  return (
    <svg {...ICON} aria-hidden="true">
      <path
        d="M12 4v11m0 0-4-4m4 4 4-4M5 19h14"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
function HourglassIcon() {
  return (
    <svg {...ICON} aria-hidden="true">
      <path
        d="M7 4h10M7 20h10M8 4c0 4 3 5 4 8-1 3-4 4-4 8M16 4c0 4-3 5-4 8 1 3 4 4 4 8"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
function ReceiptIcon() {
  return (
    <svg {...ICON} aria-hidden="true">
      <path
        d="M6 3h12v18l-3-2-3 2-3-2-3 2V3zM9 8h6M9 12h6"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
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
