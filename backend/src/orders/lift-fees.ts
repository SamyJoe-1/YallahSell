/**
 * The per-unit UP-SELL / CROSS-SELL fee of a drop-shipping order.
 *
 * A drop-shipping order may not store a fee profile (`ck_orders_dropship`), but
 * the platform still charges a per-item fee on every up-sell / cross-sell unit.
 * The rate is the one on the `dropshipping` profile — the one pinned to the
 * order's integration, else the country's own. PURE: no Prisma, no I/O, so the
 * settlement, the order view and the queue badge all price it identically.
 */
import { Prisma } from '../prisma/catalog/generated';

type Dec = Prisma.Decimal;

export const LIFT_FEES = [
  { key: 'order.upsell', kind: 'up_sell', name: 'Up-sell' },
  { key: 'order.crosssell', kind: 'cross_sell', name: 'Cross-sell' },
] as const;

export const LIFT_FEE_KEYS: readonly string[] = LIFT_FEES.map((f) => f.key);

export interface LiftFeeRates {
  upsell: string | null;
  crosssell: string | null;
}

export interface LiftFeeLine {
  feeKey: string;
  label: string;
  amount: string;
}

/** `profile_fees.details` → the two per-unit rates (strings, never doubles). */
export function liftRatesOf(
  details: Record<string, Record<string, string>> | null | undefined,
): LiftFeeRates {
  const cc = details?.call_center;
  return {
    upsell: cc?.['order.upsell'] ?? null,
    crosssell: cc?.['order.crosssell'] ?? null,
  };
}

/**
 * Which profile prices a drop-shipping order's per-unit fee: the integration's
 * pinned profile, else the country's `dropshipping` profile (public first,
 * lowest id) — the same rule `OrderApplyService.unitFeeProfileId` applies.
 */
export function pickDropProfileId(
  profiles: readonly { id: number; countryId: number; public: boolean }[],
  countryId: number,
  pinnedId: number | null,
): number | null {
  if (pinnedId !== null) return pinnedId;
  const own = profiles
    .filter((p) => p.countryId === countryId)
    .sort((a, b) => Number(b.public) - Number(a.public) || a.id - b.id);
  return own[0]?.id ?? null;
}

// Short on purpose (1-3 words): the card's label column truncates anything
// longer, and rate × qty is already readable from the order lines.
const labelOf = (name: string, _rate: Dec, _qty: number): string => name;

/** Projected lines: rate × units, one per fee that has a rate and units. */
export function projectLiftFeeLines(
  rates: LiftFeeRates,
  qty: { upsell: number; crosssell: number },
): LiftFeeLine[] {
  const out: LiftFeeLine[] = [];
  for (const f of LIFT_FEES) {
    const raw = f.key === 'order.upsell' ? rates.upsell : rates.crosssell;
    const n = f.key === 'order.upsell' ? qty.upsell : qty.crosssell;
    if (raw === null || n <= 0) continue;
    const rate = new Prisma.Decimal(raw);
    out.push({
      feeKey: f.key,
      label: labelOf(f.name, rate, n),
      amount: rate.mul(n).toFixed(2),
    });
  }
  return out;
}

/** Accrued lines (the real `order_fees` rows), labelled with the per-item rate. */
export function accruedLiftFeeLines(
  rows: readonly { feeKey: string; amount: Dec }[],
  qty: { upsell: number; crosssell: number },
): LiftFeeLine[] {
  const out: LiftFeeLine[] = [];
  for (const f of LIFT_FEES) {
    const row = rows.find((r) => r.feeKey === f.key);
    if (!row) continue;
    const n = f.key === 'order.upsell' ? qty.upsell : qty.crosssell;
    out.push({
      feeKey: f.key,
      label: n > 0 ? labelOf(f.name, row.amount.div(n), n) : f.name,
      amount: row.amount.toFixed(2),
    });
  }
  return out;
}

export const sumLiftFeeLines = (lines: readonly LiftFeeLine[]): Dec =>
  lines.reduce((s, l) => s.add(l.amount), new Prisma.Decimal(0));
