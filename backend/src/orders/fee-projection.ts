import { Prisma } from '../prisma/catalog/generated';
import { findFeeOption } from '../finance/fee-options';

/**
 * The fees an order on a FEE PROFILE will owe if it is delivered — the single
 * source for the queue's badge and the view pop-up, so the two can never
 * disagree.
 *
 * Mirrors what the move to `delivered` accrues in OrderMutationsService:
 * the flat per-order events once each (uq_fees_event), and up-sell /
 * cross-sell per UNIT. A fee that has ALREADY accrued this epoch counts at its
 * real amount and is never added a second time; per-event contact fees
 * (calls / emails / WhatsApp) that already accrued stay as they are.
 */
const DELIVERED_FLAT = [
  'order.confirmed',
  'order.delivered',
  'order.fulfilled',
  'order.handling',
] as const;

export interface ProjectedFeeLine {
  feeKey: string;
  label: string;
  amount: Prisma.Decimal;
  /** True when this exact charge has already been booked on the order. */
  accrued: boolean;
}

export function projectDeliveredFeeLines(input: {
  /** `profile_fees.details` — `{ group: { feeKey: "amount" } }`. */
  details: Record<string, Record<string, string>> | null;
  /** Current-epoch rows already in `order_fees`, by fee key. */
  accrued: ReadonlyMap<string, Prisma.Decimal>;
  upsellQty: number;
  crosssellQty: number;
}): ProjectedFeeLine[] {
  const lines: ProjectedFeeLine[] = [];
  for (const [feeKey, amount] of input.accrued) {
    lines.push({
      feeKey,
      label: findFeeOption(feeKey)?.label ?? feeKey,
      amount,
      accrued: true,
    });
  }
  const rateOf = (feeKey: string): Prisma.Decimal | null => {
    const opt = findFeeOption(feeKey);
    const raw = opt ? input.details?.[opt.group]?.[feeKey] : undefined;
    return raw === undefined ? null : new Prisma.Decimal(raw);
  };
  const add = (feeKey: string, qty: number): void => {
    if (input.accrued.has(feeKey) || qty <= 0) return;
    const rate = rateOf(feeKey);
    if (!rate) return;
    lines.push({
      feeKey,
      label: findFeeOption(feeKey)?.label ?? feeKey,
      amount: rate.mul(qty),
      accrued: false,
    });
  };
  for (const key of DELIVERED_FLAT) add(key, 1);
  add('order.upsell', input.upsellQty);
  add('order.crosssell', input.crosssellQty);
  return lines;
}

export const sumFeeLines = (lines: readonly ProjectedFeeLine[]): Prisma.Decimal =>
  lines.reduce((s, l) => s.add(l.amount), new Prisma.Decimal(0));
