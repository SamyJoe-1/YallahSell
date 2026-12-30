"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { num, pct } from "@/lib/analytics/format";
import type { InsightsStatusGroup } from "@/lib/api/insights";

/** Order status mix: one 100% bar plus one row per group. */

const COLORS: Record<string, string> = {
  on_hold: "#f97316",
  delayed: "#d946ef",
  cancelled: "#94a3b8",
  confirmed: "#14b8a6",
  in_transit: "#0ea5e9",
  delivered: "#16a34a",
  returned: "#ef4444",
  // Purchase orders. Their cancelled is red; the one above stays grey for Insights.
  pending: "#f97316",
  purchase_cancelled: "var(--color-danger)",
  payment_approval: "#eab308",
  processing: "var(--color-primary-500)",
  finished: "#16a34a",
};

export function StatusBreakdown({
  groups,
  loading,
}: {
  groups: InsightsStatusGroup[];
  loading?: boolean;
}) {
  const total = groups.reduce((a, g) => a + g.count, 0);

  if (!loading && total === 0) {
    return (
      <p className="py-10 text-center text-[12.5px] text-[var(--text-muted)]">
        No orders in this window.
      </p>
    );
  }

  return (
    <div>
      {/* The mix, as one bar. Zero-width groups are dropped rather than drawn
          as a 0px sliver that still shows a tooltip. */}
      <div
        className="flex h-3 w-full overflow-hidden rounded-full bg-[var(--surface-muted)]"
        role="img"
        aria-label={`Order status mix over ${num(total)} orders`}
      >
        {groups
          .filter((g) => g.count > 0)
          .map((g) => (
            <span
              key={g.key}
              title={`${g.label}: ${num(g.count)} (${pct(g.share)})`}
              style={{
                width: `${g.share * 100}%`,
                background: COLORS[g.key] ?? "#94a3b8",
              }}
            />
          ))}
      </div>

      <ul className="mt-3 divide-y divide-[var(--border)]/50">
        {groups.map((g) => {
          const kids = g.children ?? [];
          return (
            <li key={g.key} className="py-2">
              <div className="flex items-center gap-3">
              <span
                aria-hidden
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ background: COLORS[g.key] ?? "#94a3b8" }}
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12.5px] font-semibold text-[var(--text)]">
                  {g.label}
                </span>
              </span>

              {/* A per-row bar against the LARGEST group, not against the
                  total: with one group at 70% every other bar would be an
                  invisible stub, which is the opposite of a comparison. */}
              <span className="hidden h-1.5 w-24 shrink-0 overflow-hidden rounded-full bg-[var(--surface-muted)] sm:block">
                <span
                  className="block h-full rounded-full"
                  style={{
                    width: `${
                      (g.count / Math.max(1, ...groups.map((x) => x.count))) * 100
                    }%`,
                    background: COLORS[g.key] ?? "#94a3b8",
                  }}
                />
              </span>

              <span className="w-16 shrink-0 text-end text-[13px] font-bold tabular-nums text-[var(--text)]">
                {num(g.count)}
              </span>
              <span className="w-14 shrink-0 text-end text-[11.5px] tabular-nums text-[var(--text-muted)]">
                {pct(g.share)}
              </span>
              </div>

              {/* Merged statuses, each as a share of THIS group's total. */}
              {kids.length > 0 && (
                <ul className="mt-1.5 space-y-1 ps-[22px]">
                  {kids.map((c) => (
                    <li key={c.key} className="flex items-center gap-3 text-[12px]">
                      <span
                        aria-hidden
                        className="h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{ background: COLORS[g.key] ?? "#94a3b8" }}
                      />
                      <span className="min-w-0 flex-1 truncate text-[var(--text-muted)]">
                        {c.label}
                      </span>
                      <span className="w-16 shrink-0 text-end font-semibold tabular-nums text-[var(--text)]">
                        {num(c.count)}
                      </span>
                      <span className="w-14 shrink-0 text-end text-[11.5px] tabular-nums text-[var(--text-muted)]">
                        {pct(c.share)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
