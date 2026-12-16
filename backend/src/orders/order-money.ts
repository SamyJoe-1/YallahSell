/**
 * Order arithmetic. PURE — no Prisma, no injection, no I/O.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY EVERY NUMBER HERE IS A STRING-BACKED Decimal AND NEVER A JS `number`
 * ─────────────────────────────────────────────────────────────────────────────
 * `0.1 + 0.2 !== 0.3`. Money in IEEE-754 doubles drifts by a cent per few
 * thousand operations, and a wallet that disagrees with the sum of its own
 * ledger by a cent is a support ticket nobody can ever close. Prisma hands us
 * `Decimal` (decimal.js) for every DECIMAL(12,2) column; we keep it in that
 * type the whole way through and round ONCE, at the end, to 2dp.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE SETTLEMENT FORMULA
 * ─────────────────────────────────────────────────────────────────────────────
 *
 *   primaryNet      = primaryTotal − primaryCostTotal − deliveryFee − callcenterFee − rtoFee
 *   liftProfit      = liftTotal − liftCostTotal
 *
 * `deliveryFee` and `rtoFee` are the two outcomes of one journey and are
 * mutually exclusive on any single order: a delivered order carries a
 * `deliveryFee` and `rtoFee = 0`; a returned drop-shipping order carries an
 * `rtoFee` and `deliveryFee = 0`. Subtracting both is safe precisely because
 * one is always zero. `callcenterFee` is the call-center leg that rides
 * ALONGSIDE `deliveryFee` on a DELIVERED drop-shipping order (0 on a returned
 * one, 0 for every non-drop type), so it is subtracted next to it, not instead.
 *   marketerLift    = liftProfit            (the merchant keeps ALL of it)
 *   companyLift     = 0                     (our cut is the fee profile's per-unit
 *                                            up-sell / cross-sell fee, charged as a
 *                                            normal fee — never a share of profit)
 *   marketerLiftNet = max(0, marketerLift − freeGiftCost)
 *   payout          = primaryNet + marketerLiftNet
 *
 * Two rules inside that are the owner's, stated verbatim, and they pull in
 * opposite directions on purpose:
 *
 *   1. THE ORIGINAL PROFIT IS UNTOUCHABLE. A free gift is funded out of the
 *      extra profit it was handed over to win — the marketer's HALF of the
 *      lift — and never out of his primary margin. Hence the `max(0, …)`:
 *      a gift worth more than the lift it came with stops at zero and the
 *      overflow is the company's to absorb. `ck_orders_gift_floor` makes that
 *      structural; `giftOverflow` below reports it so the company can see what
 *      it just ate.
 *
 *   2. primaryNet ITSELF MAY GO NEGATIVE. A marketer who declares a selling
 *      price below cost has sold at a loss, and the wallet must say so rather
 *      than quietly clamping. Clamping here would mean the platform silently
 *      absorbs every mispriced order.
 *
 * `companyLift` is computed as a REMAINDER, never as its own percentage:
 * `liftProfit − marketerLift` cannot leave a stray cent unallocated, whereas
 * two independent roundings can and eventually will.
 */

import { Prisma } from '../prisma/catalog/generated';

type Dec = Prisma.Decimal;
const D = Prisma.Decimal;

const ZERO = new D(0);

/** Round half-up to 2dp. Applied once, at the boundary — never mid-chain. */
function money(v: Dec): Dec {
  return v.toDecimalPlaces(2, D.ROUND_HALF_UP);
}

/**
 * ▲ THE 40% IS GONE (035). `DROPSHIP_MARKUP_BP` and `markedUpUnitPrice` used to
 *   live here and priced every drop-shipping up-sell and cross-sell at
 *   `trader_price × 1.40`.
 *
 * A percentage of cost charges 4 units of margin on a 10-unit item and 400 on a
 * 1000-unit one, for identical work: one call, one extra piece in the same box,
 * one delivery. The business prices that work as a FLAT AMOUNT per country —
 * `country_fees.sell_merchant_profit + sell_system_fee` as the floor and
 * `sell_auto_uplift` as the default — and the whole rule now lives in
 * `pricing/`, where the admin dialog that CONFIGURES it and the order path that
 * READS it can only ever see one copy of it.
 *
 * Nothing derives a price by percentage any longer, which is why `rate_bp` is
 * written as 0 on every new line: the number was set outright. Historical rows
 * keep whatever they were stamped with — a snapshot is history, not a value to
 * be corrected.
 */

export interface LineInput {
  kind: 'primary' | 'up_sell' | 'cross_sell' | 'free_gift';
  qty: number;
  /** Snapshot of ProductSku.traderPrice at the time the line was created. */
  unitCost: Dec;
  /** NULL on primary (revenue is order-level), 0 on free_gift. */
  unitPrice: Dec | null;
}

export interface Totals {
  primaryCostTotal: Dec;
  liftTotal: Dec;
  liftCostTotal: Dec;
  freeGiftCost: Dec;
  grandTotal: Dec;
}

/**
 * Roll the lines up.
 *
 * `primaryTotal` is NOT derived — the marketer declares one number for the whole
 * order and never prices a primary line, which is why `unitPrice` is NULL on
 * those rows. It arrives as an argument and is only added in at the end.
 */
/**
 * @param deductCost 117 — `false` when the order's fee profile does not deduct
 *   product cost from the COD profit. The three cost totals then come out as 0,
 *   and since every downstream reader (settle(), the wallet, reports, rollups)
 *   works from THESE figures, none of them needs a second rule.
 */
export function rollUp(
  lines: readonly LineInput[],
  primaryTotal: Dec,
  deductCost = true,
): Totals {
  let primaryCostTotal = ZERO;
  let liftTotal = ZERO;
  let liftCostTotal = ZERO;
  let freeGiftCost = ZERO;

  for (const l of lines) {
    const qty = new D(l.qty);
    const cost = l.unitCost.mul(qty);

    switch (l.kind) {
      case 'primary':
        primaryCostTotal = primaryCostTotal.add(cost);
        break;
      case 'up_sell':
      case 'cross_sell':
        liftTotal = liftTotal.add((l.unitPrice ?? ZERO).mul(qty));
        liftCostTotal = liftCostTotal.add(cost);
        break;
      case 'free_gift':
        // Zero revenue by definition — deliberately NOT added to liftTotal.
        // Its cost is tracked apart because it is charged against one specific
        // bucket (the marketer's half of the lift) and nothing else.
        freeGiftCost = freeGiftCost.add(cost);
        break;
    }
  }

  if (!deductCost) {
    primaryCostTotal = ZERO;
    liftCostTotal = ZERO;
    freeGiftCost = ZERO;
  }

  return {
    primaryCostTotal: money(primaryCostTotal),
    liftTotal: money(liftTotal),
    liftCostTotal: money(liftCostTotal),
    freeGiftCost: money(freeGiftCost),
    grandTotal: money(primaryTotal.add(liftTotal)),
  };
}

/**
 * THE FINAL-PRICE RULE, for every order type: when a final price is set it IS
 * the order value, so `grandTotal = final` and `lift = final − primary`.
 * Lowering it removes up-sell revenue; costs are unaffected.
 */
export function applyFinalPrice<T extends { liftTotal: Dec; grandTotal: Dec }>(
  totals: T,
  primaryTotal: Dec,
  finalTotal: Dec | null | undefined,
): T {
  if (finalTotal == null) return totals;
  const lift = finalTotal.sub(primaryTotal);
  return {
    ...totals,
    liftTotal: lift.isNegative() ? ZERO : lift,
    grandTotal: finalTotal,
  };
}

export interface SettlementInput {
  primaryTotal: Dec;
  primaryCostTotal: Dec;
  deliveryFee: Dec;
  /**
   * Return-to-origin fee. Non-zero only on a RETURNED drop-shipping order, and
   * when it is, `deliveryFee` is zero — the caller picks one based on the
   * order's terminal status. Subtracted from `primaryNet` alongside
   * `deliveryFee`.
   */
  rtoFee: Dec;
  /**
   * Drop-shipping call-center operation fee. Non-zero only on a DELIVERED
   * drop-shipping order (0 on a returned one, 0 for every non-drop type, whose
   * call-center work is priced through the fee profile instead). Rides
   * ALONGSIDE `deliveryFee` — both apply to a delivered order — so it is
   * subtracted from `primaryNet` next to it, not as an alternative to it.
   */
  callcenterFee: Dec;
  liftTotal: Dec;
  liftCostTotal: Dec;
  freeGiftCost: Dec;
}

export interface Settlement {
  /** May be NEGATIVE — see rule 2 in the header. */
  marketerPrimaryNet: Dec;
  /** Floored at zero — see rule 1. */
  marketerLiftNet: Dec;
  companyLiftNet: Dec;
  /** What the marketer's wallet receives in total. */
  payout: Dec;
  /**
   * Free-gift cost the marketer's lift could not cover, absorbed by the
   * company. Non-zero here means someone gave away more than the up/cross-sell
   * profit that justified it — worth surfacing on the view page rather than
   * silently swallowing.
   */
  giftOverflow: Dec;
}

export function settle(i: SettlementInput): Settlement {
  const primaryNet = i.primaryTotal
    .sub(i.primaryCostTotal)
    .sub(i.deliveryFee)
    .sub(i.callcenterFee)
    .sub(i.rtoFee);

  // No split: the merchant takes the whole lift profit. The platform's cut on
  // an up-sell / cross-sell is the fee profile's per-unit fee, which settles as
  // a normal `fees` ledger row — taking a share of profit on top double-charged.
  const liftProfit = money(i.liftTotal.sub(i.liftCostTotal));
  const marketerLift = liftProfit;
  const companyLift = ZERO;

  const marketerLiftRaw = marketerLift.sub(i.freeGiftCost);
  const marketerLiftNet = marketerLiftRaw.isNegative()
    ? ZERO
    : marketerLiftRaw;
  const giftOverflow = marketerLiftRaw.isNegative()
    ? marketerLiftRaw.abs()
    : ZERO;

  return {
    marketerPrimaryNet: money(primaryNet),
    marketerLiftNet: money(marketerLiftNet),
    companyLiftNet: money(companyLift),
    payout: money(primaryNet.add(marketerLiftNet)),
    giftOverflow: money(giftOverflow),
  };
}

/**
 * Total units of one SKU across every line kind.
 *
 * This is what an up-sell MEANS: 4 primary + 12 up-sell of the same SKU is 16
 * units leaving the shelf, one stock movement, not two competing ones. It is
 * also why `order_items` needs no parent pointer — the join is `skuId`.
 */
export function unitsBySku(
  lines: readonly { skuId: bigint; qty: number }[],
): Map<bigint, number> {
  const out = new Map<bigint, number>();
  for (const l of lines) out.set(l.skuId, (out.get(l.skuId) ?? 0) + l.qty);
  return out;
}
