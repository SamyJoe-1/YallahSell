/**
 * Perishable stock — pure batch arithmetic (no DB). Every function returns new
 * arrays/objects and never lets a batch's remaining go below zero.
 */

export type Batch = { id: bigint; remaining: number; expiresAt: Date };

/**
 * Consume `units` from the batches, earliest expiresAt first. Returns new
 * batches in the INPUT order with updated remaining. Units beyond the total
 * are dropped (never negative).
 */
export function consume(batches: readonly Batch[], units: number): Batch[] {
  let left = Number.isFinite(units) ? Math.max(0, Math.floor(units)) : 0;
  const order = batches
    .map((b, i) => ({ b, i }))
    .sort((x, y) => x.b.expiresAt.getTime() - y.b.expiresAt.getTime() || x.i - y.i);
  const out: Batch[] = batches.map((b) => ({ ...b }));
  for (const { b, i } of order) {
    if (left <= 0) break;
    const take = Math.min(Math.max(0, b.remaining), left);
    out[i].remaining = Math.max(0, b.remaining) - take;
    left -= take;
  }
  return out;
}

/**
 * Units that left the shelf since the last look.
 *   residual = (stockNow − lastStock) − (orderIn − orderOut)   (unexplained change)
 *   consumed = orderOut + max(0, −residual)
 * Returns and unlogged increases are undated, so they consume nothing.
 */
export function reconcile(input: {
  lastStock: number;
  stockNow: number;
  orderOut: number;
  orderIn: number;
}): { consumed: number } {
  const residual = input.stockNow - input.lastStock - (input.orderIn - input.orderOut);
  return { consumed: input.orderOut + Math.max(0, -residual) };
}

/** If Σremaining exceeds `stock`, consume the excess (earliest expiry first). */
export function capToStock(batches: readonly Batch[], stock: number): Batch[] {
  const total = batches.reduce((a, b) => a + Math.max(0, b.remaining), 0);
  const cap = Math.max(0, stock);
  return total > cap ? consume(batches, total - cap) : batches.map((b) => ({ ...b }));
}

/** Units of this batch that can actually expire: min(remaining, stock). */
export function expiringN(batch: Batch, stock: number): number {
  return Math.max(0, Math.min(batch.remaining, stock));
}
