/**
 * How an order is BORN. Pure — no Prisma, no injection, no I/O.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ THERE ARE TWO DOORS INTO THIS SYSTEM AND ONLY ONE SET OF RULES
 * ═════════════════════════════════════════════════════════════════════════════
 * The single-order form and the 2,000-row importer create the same thing. Every
 * decision that is a FUNCTION of the order's type — where it starts, whether we
 * hold its stock, whether we hold its money, which pool it may buy from — lives
 * here, once, so the bulk path cannot drift from the one an operator can see.
 *
 * The database asserts the same four rules independently through
 * `ck_orders_merchant_key`, `ck_orders_dropship`, `ck_orders_callcenter` and
 * `ck_orders_status_type`. A bug in this file is therefore a rejected INSERT,
 * not a corrupt row — which is the entire reason those CHECKs exist.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ A NEW ORDER MOVES NO STOCK. NONE. EVER.
 * ═════════════════════════════════════════════════════════════════════════════
 * `stockAppliesAt('logistic')` is `wfd`, and a logistic order is BORN at `wfd`
 * — so the obvious reading is that creating one should deduct its units on the
 * spot. It must not, and this is the owner's explicit ruling: creating a record
 * of an order is not the same act as committing goods to it.
 *
 * That is also the SAFE direction, and not by luck. `OrderApplyService`
 * returns stock by replaying the SIGNED rows of `order_stock_moves`, never by
 * reading the current lines. An order that never took a unit has no moves, so
 * the give-back at `returned` sums to zero and hands nothing back. Had we
 * reversed from `order_items` instead, importing 2,000 orders and returning
 * them would have MINTED 2,000 orders' worth of inventory out of nothing.
 *
 * The units leave the shelf when a human advances the order — which is where
 * `applyStock` already lives, guarded by `order_phase_applied`'s primary key.
 */

import {
  INITIAL_STATUS,
  dispatchStageOnEnter,
  type DispatchStage,
  type OrderStatus,
  type OrderType,
} from './order-status';

/* ══════════════════════════════════════════════════════════════════════════
 * SHAPE
 * ══════════════════════════════════════════════════════════════════════════ */

/** What the fee profile says about who handles what. */
export interface ProfileFlags {
  /** `profile_fees.inventory` — do WE hold the goods for this engagement? */
  inventory: boolean;
  /** `profile_fees.payment` — do WE hold the money for it? */
  payment: boolean;
  /** `profile_fees.deduct_cost` (117) — meaningful only while `payment` is on. */
  deductCost: boolean;
}

export interface OrderShape {
  status: OrderStatus;
  dispatchStage: DispatchStage | null;
  /** 0 = platform stock. Otherwise the merchant's own wholesale pool. */
  merchantKey: bigint;
  stockManaged: boolean;
  financeManaged: boolean;
  /** 117 — frozen copy of the profile's switch; always true unless Payment is on. */
  deductCost: boolean;
}

export class IntakeError extends Error {}

/**
 * Everything about a new order that follows from its type.
 *
 * ▲ `merchantKey` is DERIVED, never accepted from a caller. It is the stock
 *   pool the order may draw from, and `order_items` foreign-keys it — a
 *   caller-supplied key is a caller-supplied licence to sell another
 *   merchant's goods. `ck_orders_merchant_key` re-derives the same value in
 *   the database and refuses the row if it disagrees.
 *
 * @param type      the order type, chosen once and frozen
 * @param merchantId who owns the order — the marketer on drop-shipping, the
 *                   merchant on everything else
 * @param profile   the fee profile's flags, REQUIRED for every type except
 *                  drop-shipping (`ck_orders_profile` will not store the row
 *                  without a profile, so a missing one is refused here with a
 *                  sentence rather than there with a constraint name)
 */
export function orderShape(
  type: OrderType,
  merchantId: bigint,
  profile: ProfileFlags | null,
): OrderShape {
  const status = INITIAL_STATUS[type];
  const base = {
    status,
    dispatchStage: dispatchStageOnEnter(type, status),
    // Drop-shipping buys from the PLATFORM; every other type is a merchant
    // working his own stock. Mirrors ck_orders_merchant_key exactly.
    merchantKey: type === 'drop_shipping' ? 0n : merchantId,
  };

  switch (type) {
    case 'drop_shipping':
      // Our operation end to end. There is no third party to price it and no
      // way to switch either half off — ck_orders_dropship forbids both.
      if (profile) {
        throw new IntakeError(
          'A drop-shipping order is billed by us and cannot carry a fee profile',
        );
      }
      return { ...base, stockManaged: true, financeManaged: true, deductCost: true };

    case 'call_center':
      // Handles no goods and no money, whatever the profile happens to say.
      // ck_orders_callcenter enforces it; the profile is still REQUIRED,
      // because it is what prices the calls.
      if (!profile) throw new IntakeError('Pick a fee profile for this order');
      return { ...base, stockManaged: false, financeManaged: false, deductCost: true };

    case 'logistic':
    case 'full_operation':
      // The one case where the answer is genuinely configured rather than
      // implied: the profile is the contract, and it says which halves of the
      // operation are ours.
      if (!profile) throw new IntakeError('Pick a fee profile for this order');
      return {
        ...base,
        stockManaged: profile.inventory,
        financeManaged: profile.payment,
        // Only a Payment-ON contract has a profit to deduct from.
        deductCost: profile.payment ? profile.deductCost : true,
      };
  }
}

/**
 * Does this type need a fee profile? The form asks before it renders the field,
 * and the importer asks before it validates step 5.
 */
export function needsFeeProfile(type: OrderType): boolean {
  return type !== 'drop_shipping';
}

/**
 * Which half of the catalogue this type may buy from.
 *
 * Drop-shipping draws on the platform's `dropshipping` rows; every other type
 * is a merchant selling his OWN `wholesale` stock. Same split as `merchantKey`,
 * stated in the catalogue's vocabulary — the importer resolves 2,000 SKU codes
 * with it in one query.
 */
export function saleTypeFor(type: OrderType): 'dropshipping' | 'wholesale' {
  return type === 'drop_shipping' ? 'dropshipping' : 'wholesale';
}
