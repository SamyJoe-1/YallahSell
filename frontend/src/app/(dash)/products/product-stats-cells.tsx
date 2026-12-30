import { OrdersPaceCell } from "../users/merchant-cells";
import { Num, Pill } from "@/components/table/cells";
import type { AdminProductRow, ProductStats } from "@/lib/api/admin";
import type { useI18n } from "@/lib/i18n";

/** Cells for the Products Stats page. A row without `activity` shows a dash. */
export type ProductStatsRow = AdminProductRow & {
  activity?: ProductStats;
  /** The figures are all-time rather than 48h / 7d. */
  allTime?: boolean;
};

type T = ReturnType<typeof useI18n>["t"];

const dash = <span className="text-xs text-[var(--text-muted)]">—</span>;

/** 48h count with its pace against the 30-day average, or the all-time total. */
export function ProductOrdersCell({ row, t }: { row: ProductStatsRow; t: T }) {
  const s = row.activity;
  if (!s) return dash;
  if (row.allTime) return <Num>{s.ordersTotal}</Num>;
  return <OrdersPaceCell stats={s} t={t} />;
}

function ReturnIcon() {
  return (
    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h11a5 5 0 0 1 0 10h-3" />
    </svg>
  );
}

function TruckIcon() {
  return (
    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M14 18V6H2v12h3" />
      <path d="M14 9h4l4 4v5h-3M9 18h5" />
      <circle cx="7" cy="18" r="2" />
      <circle cx="17" cy="18" r="2" />
    </svg>
  );
}

/** Net order-driven movement: more returned than left (red), or shipped out (green). */
export function ProductStockCell({ row, t }: { row: ProductStatsRow; t: T }) {
  const net = row.activity?.stockNet ?? 0;
  if (net === 0) return dash;
  const returned = net > 0;
  return (
    <Pill
      tone={returned ? "danger" : "success"}
      title={t(returned ? "cell.stockReturned" : "cell.stockOut", { n: Math.abs(net) })}
    >
      {returned ? <ReturnIcon /> : <TruckIcon />}
      <span className="tabular-nums">{Math.abs(net)}</span>
    </Pill>
  );
}

/**
 * The list price the page already shows, over what one unit actually sold for.
 * One price only: the market in the list price's currency if it sold there,
 * otherwise the one that sold the most units (the server sorts them so).
 */
export function ProductPriceCell({
  row,
  price,
  currencyCode,
  currencySymbol,
  t,
}: {
  row: ProductStatsRow;
  price: React.ReactNode;
  currencyCode?: string | null;
  currencySymbol?: string | null;
  t: T;
}) {
  const all = row.activity?.selling ?? [];
  const sold =
    all.find((s) => s.currencyCode === currencyCode || s.currencySymbol === currencySymbol) ?? all[0];
  return (
    <span className="flex flex-col items-end leading-tight">
      {price}
      {/* Nothing sold: hidden, but the line keeps its height so rows line up. */}
      <span
        className={`mt-0.5 whitespace-nowrap text-[10.5px] text-[var(--text-muted)]${sold ? "" : " invisible"}`}
      >
        {t("cell.selling")}:{" "}
        <span className="font-semibold tabular-nums text-[var(--text-body)]">
          {sold?.price} {sold?.currencySymbol}
        </span>
      </span>
    </span>
  );
}

/**
 * Two DB columns collapse to three labels: not yet admin-approved → "Pending";
 * approved and listed → "Live"; approved but unlisted → "Hidden".
 */
export function ProductListedCell({ status, availability, t }: { status: string; availability: boolean; t: T }) {
  if (status !== "accepted_admin") return <Pill tone="warning">{t("status.pending")}</Pill>;
  return availability ? <Pill tone="success">{t("status.live")}</Pill> : <Pill tone="neutral">{t("status.hidden")}</Pill>;
}

/** Not admin-approved → Pending; otherwise whether anything ordered it in 48h. */
export function ProductActivityStatusCell({ row, t }: { row: ProductStatsRow; t: T }) {
  if (row.status !== "accepted_admin") return <Pill tone="warning">{t("status.pending")}</Pill>;
  if (!row.activity) return dash;
  return row.activity.orders48h === 0 ? (
    <Pill tone="neutral" title={t("cell.idleHint")}>
      {t("cell.idle")}
    </Pill>
  ) : (
    <Pill tone="success">{t("status.active")}</Pill>
  );
}
