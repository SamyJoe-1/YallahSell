import * as React from "react";
import { num } from "@/lib/analytics/format";

/**
 * "Leads" cell, shared by the Call-center and Merchants leaderboards so the two
 * can never drift: the lead count, and under it Hold (orange) · Delayed (amber).
 */
export function LeadsCell({ leads, hold, delayed }: { leads: number; hold: number; delayed: number }) {
  return (
    <span className="flex flex-col items-end leading-tight">
      <span className="font-medium tabular-nums">{num(leads)}</span>
      <span className="whitespace-nowrap text-[10.5px] font-semibold">
        <span style={{ color: "#f97316" }}>Hold: {num(hold)}</span>
        <span className="text-[var(--text-muted)]"> · </span>
        <span className="text-amber-600 dark:text-amber-400">Delayed: {num(delayed)}</span>
      </span>
    </span>
  );
}

/**
 * "Lift" cell: how many leads carry an up-sell or cross-sell (yes/no per lead,
 * quantity ignored) out of all leads, and the pieces sold under each kind.
 * `pc` = pieces — the shortest honest unit; the tooltip spells it out.
 */
export function LiftItemsCell({
  liftOrders,
  leads,
  up,
  cross,
}: {
  liftOrders: number;
  leads: number;
  up: number;
  cross: number;
}) {
  return (
    <span className="flex flex-col items-end leading-tight">
      <span className="font-medium tabular-nums" title="Orders with an up-sell or cross-sell, out of all orders">
        {num(liftOrders)}
        <span className="text-[11px] text-[var(--text-muted)]"> / {num(leads)}</span>
      </span>
      <span className="whitespace-nowrap text-[10.5px] font-semibold" title="pc = pieces sold">
        <span className="text-sky-600 dark:text-sky-400">Up: {num(up)}pc</span>
        <span className="text-[var(--text-muted)]"> · </span>
        <span className="text-violet-600 dark:text-violet-400">Cross: {num(cross)}pc</span>
      </span>
    </span>
  );
}
