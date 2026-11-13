import * as React from "react";
import { num } from "@/lib/analytics/format";
import { RateCell } from "@/components/analytics/RateCell";
import { LiftLine } from "@/components/analytics/LiftLine";
import { LeadsCell, LiftItemsCell } from "@/components/analytics/leadCells";
import type { RankColumn } from "@/components/analytics/RankTable";
import type { InsightsMerchant } from "@/lib/api/insights";

/**
 * The Merchants-leaderboard column set, shared so `/insights` (staff, with the
 * merchant name) and `/analytics` (an agent's own numbers, WITHOUT the merchant
 * name) can never drift apart.
 */
export function merchantColumns(
  m: (v: number | string) => string,
  opts: { showMerchant: boolean },
): Array<RankColumn<InsightsMerchant>> {
  const cols: Array<RankColumn<InsightsMerchant>> = [];

  if (opts.showMerchant) {
    cols.push({
      key: "merchant",
      label: "Merchant",
      render: (x) => (
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="truncate font-semibold text-[var(--text)]">{x.name}</span>
          <span className="truncate text-[10.5px] text-[var(--text-muted)]">#{x.merchantId}</span>
        </span>
      ),
    });
  }

  cols.push(
    {
      key: "leads",
      label: "Leads",
      align: "end",
      render: (x) => <LeadsCell leads={x.leads} hold={x.hold} delayed={x.delayed} />,
      bar: (x) => x.leads,
    },
    {
      key: "lift",
      label: "Lift",
      align: "end",
      render: (x) => <LiftItemsCell liftOrders={x.liftOrders} leads={x.leads} up={x.upPcs} cross={x.crossPcs} />,
    },
    {
      key: "confirmed",
      label: "Confirmation",
      align: "end",
      render: (x) => (
        <span className="flex flex-col items-end leading-tight">
          <span className="font-medium tabular-nums">
            {num(x.confirmed)}
            <span className="text-[11px] text-[var(--text-muted)]"> / {num(x.confirmDenom)}</span>
          </span>
          <RateCell value={x.confirmRate} denom={x.confirmDenom} kind="confirmation" className="text-[11px] font-semibold" />
        </span>
      ),
    },
    {
      key: "cancelled",
      label: "Cancellation",
      align: "end",
      render: (x) => (
        <span className="flex flex-col items-end leading-tight">
          <span className="font-medium tabular-nums">
            {num(x.cancelled)}
            <span className="text-[11px] text-[var(--text-muted)]"> / {num(x.leads)}</span>
          </span>
          <RateCell value={x.cancelRate} denom={x.leads} kind="rto" className="text-[11px] font-semibold" />
        </span>
      ),
    },
    {
      key: "delivery",
      label: "Delivery",
      align: "end",
      render: (x) => (
        <span className="flex flex-col items-end leading-tight">
          <span className="font-medium tabular-nums">
            {num(x.delivered)}
            <span className="text-[11px] text-[var(--text-muted)]"> / {num(x.deliveryDenom)}</span>
          </span>
          <RateCell value={x.deliveryRate} denom={x.deliveryDenom} kind="delivery" className="text-[11px] font-semibold" />
        </span>
      ),
    },
    {
      key: "return",
      label: "Return",
      align: "end",
      render: (x) => (
        <span className="flex flex-col items-end leading-tight">
          <span className="font-medium tabular-nums">
            {num(x.returned)}
            <span className="text-[11px] text-[var(--text-muted)]"> / {num(x.deliveryDenom)}</span>
          </span>
          <RateCell value={x.returnRate} denom={x.deliveryDenom} kind="rto" className="text-[11px] font-semibold" />
        </span>
      ),
    },
    {
      key: "expected",
      label: "Expected Revenue",
      align: "end",
      render: (x) => (
        <span className="flex flex-col items-end leading-tight">
          <span className="font-semibold tabular-nums text-[var(--text-muted)]">{m(x.expectedRevenue)}</span>
          <LiftLine lift={x.expectedLift} revenue={x.expectedRevenue} m={m} />
        </span>
      ),
      bar: (x) => Number(x.expectedRevenue),
    },
    {
      key: "sales",
      label: "Sales",
      align: "end",
      render: (x) => (
        <span className="flex flex-col items-end leading-tight">
          <span className="font-bold tabular-nums text-[var(--text)]">{m(x.sales)}</span>
        </span>
      ),
      bar: (x) => Number(x.sales),
    },
  );
  return cols;
}
