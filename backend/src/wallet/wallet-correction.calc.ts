import { Prisma } from '../prisma/catalog/generated';

const D = Prisma.Decimal;
type Dec = Prisma.Decimal;
const ZERO = new D(0);

/** up-sell / cross-sell fee keys — the "lift" fees (see wallet-fee-details.ts). */
export const LIFT_FEE_KEYS = new Set(['order.upsell', 'order.crosssell']);

export const MONEY_RE = /^-?\d{1,10}(\.\d{1,2})?$/;

export interface CorrectionFee {
  feeKey: string;
  label: string;
  amount: string;
}
export interface CorrectionCostLine {
  productId: number;
  kind: 'primary' | 'up_sell' | 'cross_sell' | 'free_gift';
  qty: number;
  unitCost: string;
}

/** Everything the admin edits on an order settlement. Decimal strings. */
export interface OrderCorrectionDraft {
  primaryTotal: string;
  primaryCostTotal: string;
  deliveryLegFee: string;
  callcenterFee: string;
  rtoFee: string;
  /** Signed. Whatever the order's own settle() carved out of the primary net
   *  that the lines above do not explain — 0 for a plain order. */
  primaryOther: string;
  liftTotal: string;
  liftCostTotal: string;
  freeGiftCost: string;
  /** Signed, same idea for the lift side (e.g. the company's lift share). */
  liftOther: string;
  costLines: CorrectionCostLine[];
  fees: CorrectionFee[];
}

export interface CorrectedBreakdown {
  primaryTotal: string;
  primaryCostTotal: string;
  deliveryFee: string;
  callcenterFee: string;
  deliveryLegFee: string;
  rtoFee: string;
  primaryNet: string;
  liftTotal: string;
  liftCostTotal: string;
  liftProfit: string;
  marketerLiftNet: string;
  liftFeesTotal: string;
  liftNetAfterFees: string;
  companyLiftNet: string;
  freeGiftCost: string;
  feesTotal: string;
  payout: string;
  exchangeRate: string;
}

export interface CorrectedOrderResult {
  breakdown: CorrectedBreakdown;
  costLines: {
    productId: number;
    kind: string;
    qty: number;
    unitCost: string;
    lineCost: string;
  }[];
  fees: CorrectionFee[];
  /** The wallet movement, order currency. */
  payout: Dec;
}

const m = (v: Dec): string => v.toFixed(2);

/**
 * The settle() math, applied to the admin's numbers — ONE function, used by the
 * live preview and the confirm path so the two can never disagree.
 *
 *   primaryNet      = primaryTotal − primaryCost − delivery − callcenter − rto + primaryOther
 *   marketerLiftNet = liftTotal − liftCost − freeGift + liftOther
 *   liftNetAfterFees= marketerLiftNet − (up/cross-sell fee rows)
 *   payout          = primaryNet + liftNetAfterFees − (every other fee row)
 *
 * When cost lines are supplied the three cost totals are DERIVED from them
 * (primary / up+cross / free_gift) and the typed totals are ignored.
 */
export function computeOrderCorrection(
  d: OrderCorrectionDraft,
  exchangeRate: string,
): CorrectedOrderResult {
  let primaryCost = new D(d.primaryCostTotal);
  let liftCost = new D(d.liftCostTotal);
  let freeGift = new D(d.freeGiftCost);

  const costLines = d.costLines.map((l) => ({
    productId: l.productId,
    kind: l.kind,
    qty: l.qty,
    unitCost: new D(l.unitCost).toFixed(2),
    lineCost: new D(l.unitCost).mul(l.qty).toFixed(2),
  }));
  if (d.costLines.length > 0) {
    const sum = (kinds: string[]): Dec =>
      costLines
        .filter((l) => kinds.includes(l.kind))
        .reduce((s, l) => s.add(l.lineCost), ZERO);
    primaryCost = sum(['primary']);
    liftCost = sum(['up_sell', 'cross_sell']);
    freeGift = sum(['free_gift']);
  }

  const delivery = new D(d.deliveryLegFee);
  const callcenter = new D(d.callcenterFee);
  const rto = new D(d.rtoFee);
  const primaryNet = new D(d.primaryTotal)
    .sub(primaryCost)
    .sub(delivery)
    .sub(callcenter)
    .sub(rto)
    .add(new D(d.primaryOther));

  const liftTotal = new D(d.liftTotal);
  const marketerLiftNet = liftTotal
    .sub(liftCost)
    .sub(freeGift)
    .add(new D(d.liftOther));

  const liftFees = d.fees
    .filter((f) => LIFT_FEE_KEYS.has(f.feeKey))
    .reduce((s, f) => s.add(f.amount), ZERO);
  const otherFees = d.fees
    .filter((f) => !LIFT_FEE_KEYS.has(f.feeKey))
    .reduce((s, f) => s.add(f.amount), ZERO);
  const liftNetAfterFees = marketerLiftNet.sub(liftFees);
  const payout = primaryNet.add(liftNetAfterFees).sub(otherFees);

  return {
    breakdown: {
      primaryTotal: m(new D(d.primaryTotal)),
      primaryCostTotal: m(primaryCost),
      deliveryFee: m(delivery.add(callcenter)),
      callcenterFee: m(callcenter),
      deliveryLegFee: m(delivery),
      rtoFee: m(rto),
      primaryNet: m(primaryNet),
      liftTotal: m(liftTotal),
      liftCostTotal: m(liftCost),
      liftProfit: m(liftTotal.sub(liftCost)),
      marketerLiftNet: m(marketerLiftNet),
      liftFeesTotal: m(liftFees),
      liftNetAfterFees: m(liftNetAfterFees),
      companyLiftNet: m(ZERO),
      freeGiftCost: m(freeGift),
      feesTotal: m(liftFees.add(otherFees)),
      payout: m(payout),
      exchangeRate: new D(exchangeRate).toFixed(6),
    },
    costLines,
    fees: d.fees.map((f) => ({
      feeKey: f.feeKey,
      label: f.label,
      amount: new D(f.amount).toFixed(2),
    })),
    payout,
  };
}

/** Local → USD at the order's frozen rate, 2dp, the way settlement converts. */
export function toBase(src: Dec, exchangeRate: string): Dec {
  const rate = new D(exchangeRate);
  if (rate.lte(0)) return src;
  return src.div(rate).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

/**
 * Build the pre-fill for the edit form from what the details pop-up already
 * shows. `primaryOther` / `liftOther` absorb whatever the order's own settle()
 * carved out that the visible lines do not explain, and a residual fee row
 * covers any remaining gap — so an UNEDITED draft reproduces the original
 * payout to the cent.
 */
export function buildOrderDraft(src: {
  breakdown: CorrectedBreakdown;
  costLines: {
    productId: number;
    kind: string;
    qty: number;
    unitCost: string;
  }[];
  fees: CorrectionFee[];
  /**
   * What the wallet row ACTUALLY holds (`wallet_txn.gross_src`). The displayed
   * breakdown is derived from the order and can disagree with it (a returned
   * order, a Reset-then-settled epoch); the real money is the target, so an
   * unedited draft always reproduces the row.
   */
  targetPayout?: string | null;
}): OrderCorrectionDraft {
  const b = src.breakdown;
  const base: OrderCorrectionDraft = {
    primaryTotal: b.primaryTotal,
    primaryCostTotal: b.primaryCostTotal,
    deliveryLegFee: b.deliveryLegFee,
    callcenterFee: b.callcenterFee,
    rtoFee: b.rtoFee,
    primaryOther: '0.00',
    liftTotal: b.liftTotal,
    liftCostTotal: b.liftCostTotal,
    freeGiftCost: b.freeGiftCost,
    liftOther: '0.00',
    costLines: src.costLines.map((l) => ({
      productId: l.productId,
      kind: l.kind as OrderCorrectionDraft['costLines'][number]['kind'],
      qty: l.qty,
      unitCost: l.unitCost,
    })),
    fees: src.fees.map((f) => ({ ...f })),
  };
  const once = computeOrderCorrection(base, b.exchangeRate).breakdown;
  base.primaryOther = m(new D(b.primaryNet).sub(once.primaryNet));
  base.liftOther = m(new D(b.marketerLiftNet).sub(once.marketerLiftNet));
  const twice = computeOrderCorrection(base, b.exchangeRate);
  const residual = new D(src.targetPayout ?? b.payout).sub(twice.payout);
  if (!residual.isZero()) {
    base.fees.push({
      feeKey: 'adjustment',
      label: 'Other fees',
      amount: m(residual.negated()),
    });
  }
  return base;
}
