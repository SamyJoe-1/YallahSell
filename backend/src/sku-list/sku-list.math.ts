/**
 * 073 — the arithmetic of one physical SKU, kept pure so every rule is unit
 * tested without a database.
 *
 *   TOTAL        sku_list.stock — what is physically on the shelf.
 *   ROWS         product_skus.stock of the LIVE rows (drop-shipping + each
 *                Services merchant) — each owner's share.
 *   UNALLOCATED  TOTAL − Σ ROWS. Derived, never stored.
 *
 * Writers keep TOTAL and ROWS in step:
 *   order deduct / return, manual edit of a row, product save
 *        → row ± d  AND  total ± d          (unallocated unchanged)
 *   allocation of n to a row
 *        → row + n, total unchanged         (unallocated − n)
 *        → except the part of n beyond what was unallocated, which the person
 *          confirmed: total rises by exactly that excess
 *   QS sync, one live row → row = Q, total = Q
 *   QS sync, several rows → total = Q (the difference lands in unallocated)
 *   editing TOTAL itself (the SKU table on the product page) → total only
 */

export function unallocated(total: number, liveRows: readonly number[]): number {
  return total - liveRows.reduce((a, b) => a + b, 0);
}

export interface AllocationRow {
  skuId: string;
  /** Current share. Never negative. */
  stock: number;
}

export interface AllocationPlan {
  /** Per row: the new stock. Only rows that change. */
  rows: Array<{ skuId: string; from: number; to: number }>;
  /** Amount the TOTAL moves by (the confirmed excess; 0 within budget). */
  totalDelta: number;
  /** Units given beyond (or taken beyond) what was unallocated. */
  excess: number;
  /** Unallocated after the plan. */
  unallocatedAfter: number;
}

export class AllocationError extends Error {
  constructor(
    message: string,
    /** Set when the move needs the person's confirmation: the units beyond the budget. */
    readonly excessInfo?: { excess: number; totalDelta: number },
  ) {
    super(message);
  }
}

/**
 * Validate and price an allocation.
 *
 * `moves` are signed: +n gives n units to that row, −n takes n back into
 * unallocated. A row can never go below zero. Going past the unallocated
 * budget in the direction of the budget's sign is an EXCESS:
 *   unallocated +40, gives +45 → excess 5 → the total rises by 5 (confirmed).
 *   unallocated −20, takes −25 → excess 5 → the total falls by 5 (confirmed).
 * An excess without `confirmExcess` is refused — that is the warning pop-up.
 */
export function planAllocation(
  total: number,
  rows: readonly AllocationRow[],
  moves: ReadonlyMap<string, number>,
  confirmExcess: boolean,
): AllocationPlan {
  const before = unallocated(total, rows.map((r) => r.stock));
  const byId = new Map(rows.map((r) => [r.skuId, r]));
  const out: AllocationPlan['rows'] = [];
  let net = 0;
  for (const [skuId, n] of moves) {
    if (!Number.isInteger(n)) throw new AllocationError('Amounts must be whole units.');
    if (n === 0) continue;
    const r = byId.get(skuId);
    if (!r) throw new AllocationError('That owner row does not belong to this SKU.');
    const to = r.stock + n;
    if (to < 0) {
      throw new AllocationError(`Cannot take ${-n} units — that owner holds only ${r.stock}.`);
    }
    out.push({ skuId, from: r.stock, to });
    net += n;
  }
  // Allocating `net` uses `net` of the unallocated budget. The excess is the
  // part of the move that the budget did not cover, in either direction.
  let excess = 0;
  if (net > 0) excess = Math.max(0, net - Math.max(0, before));
  else if (net < 0) excess = Math.max(0, -net - Math.max(0, -before));
  if (excess > 0 && !confirmExcess) {
    throw new AllocationError(
      net > 0
        ? `Only ${Math.max(0, before)} units are unallocated — ${excess} more would be added to the physical stock.`
        : `Only ${Math.max(0, -before)} units are missing — taking ${excess} more would lower the physical stock.`,
      { excess, totalDelta: net > 0 ? excess : -excess },
    );
  }
  const totalDelta = excess === 0 ? 0 : net > 0 ? excess : -excess;
  return {
    rows: out,
    totalDelta,
    excess,
    unallocatedAfter: total + totalDelta - (rows.reduce((a, r) => a + r.stock, 0) + net),
  };
}

export type SyncDecision =
  | { kind: 'single'; skuId: string; from: number; to: number; totalTo: number }
  | { kind: 'pooled'; totalFrom: number; totalTo: number; unallocatedAfter: number };

/**
 * QS sync for one physical SKU. One live owner → that owner's row and the
 * total both become Q. Several → only the total becomes Q; the difference is
 * unallocated until a person allocates it. (No live owner at all → the total
 * still records the shelf.)
 */
export function planSync(
  total: number,
  liveRows: readonly AllocationRow[],
  qsQuantity: number,
): SyncDecision {
  const q = Math.max(0, Math.floor(qsQuantity));
  if (liveRows.length === 1) {
    return { kind: 'single', skuId: liveRows[0].skuId, from: liveRows[0].stock, to: q, totalTo: q };
  }
  return {
    kind: 'pooled',
    totalFrom: total,
    totalTo: q,
    unallocatedAfter: unallocated(q, liveRows.map((r) => r.stock)),
  };
}
