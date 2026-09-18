"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { num, pct } from "@/lib/analytics/format";
import type { InsightsStatusGroup } from "@/lib/api/insights";

/** Order status mix: one 100% bar plus one row per group. */

const COLORS: Record<string, string> = {
  pending: "#fa9c1b",
  processing: "#2563ff",
  no_answer: "#8b5cf6",
  cancelled: "#94a3b8",
  in_transit: "#0ea5e9",
  delivered: "#16a34a",
  returned: "#ef4444",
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
          const untouched = g.key === "pending";
          return (
            <li key={g.key} className="flex items-center gap-3 py-2">
              <span
                aria-hidden
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ background: COLORS[g.key] ?? "#94a3b8" }}
              />
              <span className="min-w-0 flex-1">
                <span
                  className={cn(
                    "block truncate text-[12.5px] font-semibold",
                    untouched && g.count > 0
                      ? "text-amber-700 dark:text-amber-300"
                      : "text-[var(--text)]",
                  )}
                >
                  {g.label}
                  {untouched && (
                    <span className="ms-1.5 rounded-full bg-amber-500/15 px-1.5 py-px text-[9.5px] font-semibold normal-case text-amber-700 dark:text-amber-300">
                      untouched
                    </span>
                  )}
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
            </li>
          );
        })}
      </ul>
    </div>
  );
}
