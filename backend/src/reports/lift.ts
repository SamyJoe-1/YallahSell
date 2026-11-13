/**
 * Lift presentation for exports (the pages do the same arithmetic client-side).
 *
 * `revenue` is the final-price total, `lift` the part of it above the primary
 * price, so primary = revenue - lift and lift% = lift / primary. A population
 * with no primary (0) has no meaningful percentage — returned as null.
 */
export function liftFraction(lift: string | number, revenue: string | number): number | null {
  const primary = Number(revenue) - Number(lift);
  return primary > 0 ? Number(lift) / primary : null;
}

/** `20.00 (20.0%)`, or just `20.00` when there is no primary to divide by. */
export function liftLabel(lift: string | number, revenue: string | number): string {
  const f = liftFraction(lift, revenue);
  const amount = Number(lift).toFixed(2);
  return f === null ? amount : `${amount} (${(f * 100).toFixed(1)}%)`;
}
