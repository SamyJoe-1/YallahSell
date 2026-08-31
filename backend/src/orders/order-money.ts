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
 *   primaryNet      = primaryTotal − primaryCostTotal − deliveryFee − rtoFee
 *   liftProfit      = liftTotal − liftCostTotal
 *
 * `deliveryFee` and `rtoFee` are the two outcomes of one journey and are
 * mutually exclusive on any single order: a delivered order carries a
 * `deliveryFee` and `rtoFee = 0`; a returned drop-shipping order carries an
 * `rtoFee` and `deliveryFee = 0`. Subtracting both is safe precisely because
 * one is always zero.
 *   marketerLift    = liftProfit × liftSplitBp / 10000
 *   companyLift     = liftProfit − marketerLift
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
const BP_SCALE = new D(10000);

/** Round half-up to 2dp. Applied once, at the boundary — never mid-chain. */
function money(v: Dec): Dec {
  return v.toDecimalPlaces(2, D.ROUND_HALF_UP);
}

/**
 * THE DROP-SHIPPING RATE. Basis points of MARKUP over the SKU's trader price —
 * an uplift, not a discount (renamed with the column in migration 024).
 *
 * On drop-shipping we own the stock, so we own the numbers: an up-sell and a
 * cross-sell are both `trader_price + 40%`, every product, every country, and
 * there is nothing to configure. That is what makes the price ALWAYS available
 * on that side, which is in turn why the Up-sell button is never hidden on a
 * drop-shipping order.
 *
 * ▲ THIS TABLE DOES NOT APPLY TO WHOLESALE. There the merchant owns the stock
 *   and sets both prices by hand per account (`product_sell_prices`); nothing
 *   is derived and nothing falls back to these numbers. A missing wholesale
 *   price means "not offered", never "use 40%".
 */
export const DROPSHIP_MARKUP_BP = {
  /** Up-sell: +40% on trader price. */
  up_sell: 4000,
  /** Cross-sell: +40% too — same rule, deliberately one number. */
  cross_sell: 4000,
  /** A free gift is free; it has no rate at all. */
  free_gift: 0,
  /** Primary lines are not priced per piece; their revenue is order-level. */
  primary: 0,
} as const;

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
export function rollUp(lines: readonly LineInput[], primaryTotal: Dec): Totals {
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

  return {
    primaryCostTotal: money(primaryCostTotal),
    liftTotal: money(liftTotal),
    liftCostTotal: money(liftCostTotal),
    freeGiftCost: money(freeGiftCost),
    grandTotal: money(primaryTotal.add(liftTotal)),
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
  liftTotal: Dec;
  liftCostTotal: Dec;
  freeGiftCost: Dec;
  /** Basis points of the lift going to the marketer. 5000 = 50/50. */
  liftSplitBp: number;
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
    .sub(i.rtoFee);

  // ROUNDING ORDER IS LOAD-BEARING, and getting it wrong invents money.
  //
  // The marketer's share is rounded FIRST, and the company takes what is
  // literally left. Rounding the two halves independently is the bug: a lift
  // profit of 0.01 splits into 0.005 and 0.005, each of which rounds half-up to
  // 0.01, and 0.01 has become 0.02. Across a day of orders that is a real,
  // unexplainable discrepancy between the ledger and the sum of its parts.
  //
  // Taking the remainder from an ALREADY-ROUNDED total means the two shares add
  // back to it exactly, by construction, whatever the split is.
  const liftProfit = money(i.liftTotal.sub(i.liftCostTotal));
  const marketerLift = money(
    liftProfit.mul(new D(i.liftSplitBp)).div(BP_SCALE),
  );
  const companyLift = liftProfit.sub(marketerLift);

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
 * The drop-shipping per-piece price: trader price PLUS the rate's basis points.
 *
 * `markedUpUnitPrice(100, 4000) = 140.00`.
 *
 * The result is written onto the line at creation, not enforced afterwards —
 * the operator may override it, which is why `rateBp` is snapshotted per row
 * rather than read from this constant at settlement time. Re-deriving the price
 * later from a since-edited rate is how a historical order silently reprices
 * itself.
 */
export function markedUpUnitPrice(traderPrice: Dec, markupBp: number): Dec {
  const multiplier = BP_SCALE.add(new D(markupBp));
  return money(traderPrice.mul(multiplier).div(BP_SCALE));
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
