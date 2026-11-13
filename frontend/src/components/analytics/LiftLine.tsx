import * as React from "react";
import { cn } from "@/lib/cn";
import { liftFraction, pct } from "@/lib/analytics/format";

/**
 * The LIFT under a revenue figure: how much the final price carries above the
 * primary price, and that as a % of the primary.
 *
 *   primary 100 · final 120  ->  "+20 · 20.0%"
 *
 * `revenue` is the final-price total this line sits under, `lift` the part of it
 * above the primary price (computed by the API over the SAME orders), so the
 * primary is `revenue - lift`. With no primary there is no percentage.
 */
export function LiftLine({
  lift,
  revenue,
  m,
  className,
}: {
  lift: number | string;
  revenue: number | string;
  m: (v: number | string) => string;
  className?: string;
}) {
  const l = Number(lift);
  if (!Number.isFinite(l)) return null;
  const f = liftFraction(l, revenue);
  const zero = l === 0;
  return (
    <span
      className={cn(
        "whitespace-nowrap text-[10.5px] font-semibold tabular-nums",
        zero ? "text-[var(--text-muted)]" : "text-emerald-600 dark:text-emerald-400",
        className,
      )}
      title="Lift = final price − primary price"
    >
      Lift: {m(l)}
      {f !== null && <span className="text-[var(--text-muted)]"> · </span>}
      {f !== null && pct(f)}
    </span>
  );
}
