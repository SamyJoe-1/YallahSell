/**
 * The transactional core: stock in, stock out, money in, money out, and Reset.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THE ONE PROPERTY THIS FILE EXISTS TO GUARANTEE
 * ═════════════════════════════════════════════════════════════════════════════
 *
 *     RESET, AT ANY POINT, FROM ANY STATE, CANNOT MINT STOCK OR MONEY.
 *
 * Three mechanisms hold it up. None of them is "a boolean saying we already
 * did it" — that is exactly the design that fails, because Reset re-opens the
 * items editor, the lines then CHANGE, and a reversal computed from the current
 * lines gives back a quantity that was never taken. Take 4, reset, edit to 1,
 * reset again: three units created out of nothing.
 *
 *   1. APPEND-ONLY LEDGERS. `order_stock_moves` and `order_ledger` record what
 *      actually happened. Reversal REPLAYS THOSE ROWS — never `order_items`.
 *      `qty` is signed, so "what does this order still hold" is one SUM.
 *
 *   2. THE EPOCH. `orders.epoch` scopes every derived row. Reset unwinds the
 *      current epoch and increments it, so a re-confirm writes under N+1 and
 *      cannot collide with N. Nothing is ever UPDATEd or DELETEd to undo.
 *
 *   3. THE GUARD TABLE. Every apply OPENS by inserting into
 *      `order_phase_applied` (PK `order_id, epoch, phase`) and lets the primary
 *      key decide. Two agents confirming in the same millisecond, a retried
 *      request, a double-clicked button, a queue redelivery — one INSERT wins,
 *      the losers take a duplicate-key error and roll back before a single unit
 *      has moved. No SELECT, no application-level "did we already?", no window
 *      between the check and the write.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHY THE DECREMENT IS RAW SQL
 * ═════════════════════════════════════════════════════════════════════════════
 * `UPDATE product_skus SET stock = stock - ? WHERE id = ? AND stock >= ?`
 * with `affected_rows = 0` treated as rejection is the only correct shape.
 * Prisma's `update({ data: { stock: { decrement } } })` cannot express the
 * `AND stock >= ?` guard, so it would need a SELECT first — and two orders
 * taking the last unit in the same millisecond both pass that SELECT and the
 * column lands on −1. This is the canonical case in CLAUDE.md §5.
 */

import { Injectable, Logger } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { AppException } from '../common/errors/app.exception';
import { findFeeOption } from '../finance/fee-options';
import {
  dispatchStageOnEnter,
  isBillingPoint,
  stockAppliesAt,
  type OrderStatus,
  type OrderType,
} from './order-status';
import { rollUp, settle, unitsBySku, type LineInput } from './order-money';
import { StockBandService } from '../notifications/stock-band.service';
import type { StagedNotification } from '../notifications/notifications.types';
import { WalletWriteService } from '../wallet/wallet-write.service';

/** Round half-up to 2dp — money boundary rounding, applied once. */
const D = Prisma.Decimal;
function money(v: Prisma.Decimal): Prisma.Decimal {
  return v.toDecimalPlaces(2, D.ROUND_HALF_UP);
}
/**
 * One ledger row's `amount` in USD. `exchangeRate` is units of local per 1 USD
 * (a USD country's is 1.000000, so this is a no-op there); a zero rate is bad
 * data, and treating the amount as already-USD is the least-wrong fallback.
 */
function toBase(amount: Prisma.Decimal, exchangeRate: Prisma.Decimal): Prisma.Decimal {
  return exchangeRate.isZero() ? money(amount) : money(amount.div(exchangeRate));
}

/** Prisma transaction client — every method here demands one. */
type Tx = Prisma.TransactionClient;

/** The order columns this service needs. Narrow on purpose. */
export interface ApplyContext {
  id: bigint;
  epoch: number;
  type: OrderType;
  status: OrderStatus;
  merchantId: bigint;
  /** Destination country — keys the delivery / RTO fee lookup. */
  countryId: number;
  stockManaged: boolean;
  financeManaged: boolean;
  feeProfileId: number | null;
  primaryTotal: Prisma.Decimal;
  deliveryFee: Prisma.Decimal;
  rtoFee: Prisma.Decimal;
  liftSplitBp: number;
  /** Order currency (snapshot). Stamped onto the wallet transaction. */
  currencyCode: string;
  /** Units of local per 1 USD (snapshot). base = amount / exchangeRate. */
  exchangeRate: Prisma.Decimal;
}

/** MySQL duplicate-key. The guard table's whole vocabulary. */
const DUPLICATE_KEY = 'P2002';

@Injectable()
export class OrderApplyService {
  private static readonly logger = new Logger(OrderApplyService.name);

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly stockBands: StockBandService,
    private readonly wallet: WalletWriteService,
  ) {}

  // ───────────────────────────────────────────────────────────────────────────
  // The guard
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Claim a phase for this (order, epoch). Returns false if it was already
   * claimed — the caller must then do NOTHING, not "do it anyway".
   *
   * Swallowing only P2002 is deliberate: any other error is a real failure and
   * must abort the transaction rather than be read as "already applied".
   */
  private async claimPhase(
    tx: Tx,
    order: ApplyContext,
    phase: 'stock' | 'finance',
    actorId: bigint | null,
  ): Promise<boolean> {
    try {
      await tx.orderPhaseApplied.create({
        data: { orderId: order.id, epoch: order.epoch, phase, actorId },
      });
      return true;
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === DUPLICATE_KEY
      ) {
        return false;
      }
      throw e;
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Stock
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Take the order's units off the shelf.
   *
   * Units are summed PER SKU across every line kind first: 4 primary + 12
   * up-sell of the same SKU is 16 units and ONE conditional update, not two
   * that can half-succeed.
   *
   * SKUs are locked in ASCENDING ID ORDER. Two orders touching the same pair of
   * SKUs in opposite orders deadlock; a total order on the lock sequence makes
   * that impossible rather than rare.
   */
  async applyStock(
    tx: Tx,
    order: ApplyContext,
    actorId: bigint | null,
  ): Promise<StagedNotification[]> {
    if (!order.stockManaged) return [];
    if (!(await this.claimPhase(tx, order, 'stock', actorId))) return [];

    const lines = await tx.orderItem.findMany({
      where: { orderId: order.id },
      select: { skuId: true, qty: true },
    });
    if (lines.length === 0) return [];

    const units = [...unitsBySku(lines).entries()].sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    );

    for (const [skuId, qty] of units) {
      const affected = await tx.$executeRaw`
        UPDATE product_skus
           SET stock = stock - ${qty}
         WHERE id = ${skuId}
           AND stock >= ${qty}
      `;
      if (affected === 0) {
        // The whole transaction dies here. A partial deduction is worse than a
        // refused confirmation: it leaves stock missing for goods nobody sold.
        throw AppException.conflict(
          'Not enough stock to confirm this order',
          { skuId: skuId.toString(), required: qty },
        );
      }
      await tx.orderStockMove.create({
        data: {
          orderId: order.id,
          epoch: order.epoch,
          skuId,
          qty: -qty,
          reason: 'confirm',
          actorId,
        },
      });
    }

    await tx.order.update({
      where: { id: order.id },
      data: { stockAppliedAt: new Date() },
    });

    // Re-band the SKUs we just drew from, and stage a low-stock alert for any
    // that got WORSE. This must run HERE and not anywhere else: the conditional
    // decrements above already hold an exclusive row lock on every one of these
    // SKUs, so two orders crossing a threshold in the same millisecond
    // serialise and exactly one of them emits. Calling it before the decrement,
    // or after the transaction, reintroduces the double-alert it prevents.
    //
    // Returned rather than published: nothing may be announced while this
    // transaction can still roll back. The caller publishes after commit.
    return this.stockBands.apply(
      tx,
      units.map(([skuId]) => skuId),
      actorId,
    );
  }

  /**
   * Put back exactly what this order still holds — REPLAYED FROM THE MOVES, not
   * recomputed from the lines.
   *
   * `SUM(qty)` per SKU is the live exposure: negative means units are still
   * out. We give back the absolute value and the sum becomes zero. Running it
   * twice is therefore harmless by construction — the second run sums to zero
   * and writes nothing — which is the belt to the guard table's braces.
   *
   * `reason` distinguishes a correction from a real-world event:
   *   reset   — the operator unwound the order
   *   return  — the goods physically came back at `returned`
   *   archive — Reset-then-tombstone
   * A returns report must never sum the first two as one thing.
   */
  async restoreStock(
    tx: Tx,
    order: ApplyContext,
    reason: 'reset' | 'return' | 'archive',
    actorId: bigint | null,
  ): Promise<void> {
    const held = await tx.orderStockMove.groupBy({
      by: ['skuId'],
      where: { orderId: order.id },
      _sum: { qty: true },
    });

    const outstanding = held
      .map((h) => ({ skuId: h.skuId, qty: -(h._sum.qty ?? 0) }))
      .filter((h) => h.qty > 0)
      .sort((a, b) => (a.skuId < b.skuId ? -1 : a.skuId > b.skuId ? 1 : 0));

    for (const { skuId, qty } of outstanding) {
      await tx.$executeRaw`
        UPDATE product_skus SET stock = stock + ${qty} WHERE id = ${skuId}
      `;
      await tx.orderStockMove.create({
        data: {
          orderId: order.id,
          epoch: order.epoch,
          skuId,
          qty,
          reason,
          actorId,
        },
      });
    }

    if (outstanding.length > 0) {
      await tx.order.update({
        where: { id: order.id },
        data: { stockAppliedAt: null },
      });
      // Units came BACK, so the band moved up. Re-band silently — an upward
      // crossing never notifies (StockBandService), but it must still be
      // WRITTEN, because that is what re-arms the alert. Skipping it here is
      // the subtle bug: a SKU that sold out, then had a returned parcel put
      // units back, would stay marked `out` forever and never fire again on the
      // next real sell-out. `apply` returns nothing to publish on this path.
      await this.stockBands.apply(
        tx,
        outstanding.map((o) => o.skuId),
        actorId,
      );
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Fees
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Accrue one billable event.
   *
   * "Per call" in a fee profile means the fee is TRIGGERED by a call and
   * charged ONCE — twelve calls, one `contact.call` row. That is
   * `uq_fees_event (order_id, epoch, fee_key)`, and the duplicate-key swallow
   * below is the entire enforcement. No counter, no "have we already?" lookup,
   * nothing a service can forget.
   *
   * Drop-shipping has no fee profile: we ARE the operation and there is no
   * price list to charge against.
   */
  async accrueFee(
    tx: Tx,
    order: ApplyContext,
    feeKey: string,
  ): Promise<void> {
    if (order.feeProfileId === null) return;

    const option = findFeeOption(feeKey);
    if (!option) {
      // An unknown key is a bug in the caller, not a chargeable event. Loudly
      // ignored rather than stored: a stored typo reaches the invoice renderer
      // as a label nobody can explain.
      OrderApplyService.logger.error(
        `Unknown fee key "${feeKey}" — not accrued (order ${order.id})`,
      );
      return;
    }

    const profile = await tx.profileFee.findUnique({
      where: { id: order.feeProfileId },
      select: { details: true },
    });
    if (!profile) return;

    // `{ "call_center": { "order.confirmed": "12.00" }, … }` — amounts are
    // STRINGS in that document because JSON numbers are doubles and 12.10 does
    // not survive one.
    const details = profile.details as Record<
      string,
      Record<string, string>
    > | null;
    const raw = details?.[option.group]?.[feeKey];
    // Key absent = not charged. That is the correct default for a fee nobody
    // has agreed to.
    if (raw === undefined) return;

    try {
      await tx.orderFee.create({
        data: {
          orderId: order.id,
          epoch: order.epoch,
          feeKey,
          amount: new Prisma.Decimal(raw),
          label: option.label,
        },
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === DUPLICATE_KEY
      ) {
        return; // Already charged this epoch. Exactly as intended.
      }
      throw e;
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Money
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Move money at the billing point.
   *
   * Only ever sums fees at the order's CURRENT epoch — which is why Reset needs
   * no reversal rows in `order_fees`: bumping the epoch supersedes the whole
   * accrual in one increment while leaving it legible.
   *
   * `userId = null` means the company's own account.
   */
  async settleFinance(
    tx: Tx,
    order: ApplyContext,
    actorId: bigint | null,
  ): Promise<void> {
    if (!isBillingPoint(order.type, order.status)) return;
    if (!(await this.claimPhase(tx, order, 'finance', actorId))) return;

    const fees = await tx.orderFee.aggregate({
      where: { orderId: order.id, epoch: order.epoch },
      _sum: { amount: true },
    });
    const feesTotal = fees._sum.amount ?? new Prisma.Decimal(0);

    const rows: Prisma.OrderLedgerCreateManyInput[] = [];

    // ── The shipment fee (drop-shipping only) ────────────────────────────────
    // Drop-shipping carries no fee profile — WE are the operation. Its billable
    // event is the shipment itself: the delivery leg when the order arrives,
    // the return leg (RTO) when it comes back. They are mutually exclusive on
    // one order. Resolve the in-force rate now and snapshot it onto the order;
    // a DELIVERED order's fee is then carried inside `marketerPrimaryNet` by
    // `settle()` below, while a RETURNED order (which earns no profit, so never
    // reaches `settle()`) gets an explicit ledger pair here.
    const ZERO = new Prisma.Decimal(0);
    let deliveryFee = order.deliveryFee;
    let rtoFee = order.rtoFee;
    if (order.feeProfileId === null) {
      const resolved = await this.resolveShipmentFees(tx, order);
      if (order.status === 'returned') {
        deliveryFee = ZERO;
        rtoFee = resolved.rtoFee;
        if (!rtoFee.isZero()) {
          rows.push(
            {
              orderId: order.id,
              epoch: order.epoch,
              userId: order.merchantId,
              account: 'fees',
              amount: rtoFee.negated(),
              reason: 'settle',
            },
            {
              orderId: order.id,
              epoch: order.epoch,
              userId: null,
              account: 'fees',
              amount: rtoFee,
              reason: 'settle',
            },
          );
        }
      } else {
        deliveryFee = resolved.deliveryFee;
        rtoFee = ZERO;
      }
    }

    // Fees are owed to us whether or not we handle the client's money — they
    // price the WORK, not the cash flow. `financeManaged` gates the profit
    // split only.
    if (!feesTotal.isZero()) {
      rows.push({
        orderId: order.id,
        epoch: order.epoch,
        userId: order.merchantId,
        account: 'fees',
        amount: feesTotal.negated(),
        reason: 'settle',
      });
      rows.push({
        orderId: order.id,
        epoch: order.epoch,
        userId: null,
        account: 'fees',
        amount: feesTotal,
        reason: 'settle',
      });
    }

    let marketerPrimaryNet: Prisma.Decimal | null = null;
    let marketerLiftNet: Prisma.Decimal | null = null;
    let companyLiftNet: Prisma.Decimal | null = null;

    // A `returned` order earns nobody a profit; only its fees are owed.
    const earns = order.status !== 'returned';

    if (order.financeManaged && earns) {
      const lines = await tx.orderItem.findMany({
        where: { orderId: order.id },
        select: { kind: true, qty: true, unitCost: true, unitPrice: true },
      });
      const totals = rollUp(lines as LineInput[], order.primaryTotal);
      const s = settle({
        primaryTotal: order.primaryTotal,
        primaryCostTotal: totals.primaryCostTotal,
        // The resolved rate, not the pre-settlement column (which is still
        // 0.00 on a drop-shipping order that has never been here before).
        deliveryFee,
        rtoFee,
        liftTotal: totals.liftTotal,
        liftCostTotal: totals.liftCostTotal,
        freeGiftCost: totals.freeGiftCost,
        liftSplitBp: order.liftSplitBp,
      });

      marketerPrimaryNet = s.marketerPrimaryNet;
      marketerLiftNet = s.marketerLiftNet;
      companyLiftNet = s.companyLiftNet;

      if (!s.marketerPrimaryNet.isZero()) {
        rows.push({
          orderId: order.id,
          epoch: order.epoch,
          userId: order.merchantId,
          account: 'marketer_primary',
          amount: s.marketerPrimaryNet,
          reason: 'settle',
        });
      }
      if (!s.marketerLiftNet.isZero()) {
        rows.push({
          orderId: order.id,
          epoch: order.epoch,
          userId: order.merchantId,
          account: 'marketer_lift',
          amount: s.marketerLiftNet,
          reason: 'settle',
        });
      }
      if (!s.companyLiftNet.isZero()) {
        rows.push({
          orderId: order.id,
          epoch: order.epoch,
          userId: null,
          account: 'company_lift',
          amount: s.companyLiftNet,
          reason: 'settle',
        });
      }
    }

    if (rows.length > 0) {
      // Freeze each row's USD value NOW, from the order's snapshotted rate — the
      // only figure the wallet can sum across countries, and never recomputed
      // (031). Then let the wallet layer project this settlement into a
      // transaction row + the owner's rollup, in THIS transaction.
      await tx.orderLedger.createMany({
        data: rows.map((r) => ({
          ...r,
          baseAmount: toBase(new D(r.amount as Prisma.Decimal.Value), order.exchangeRate),
        })),
      });
      await this.wallet.onSettled(tx, order);
    }

    await tx.order.update({
      where: { id: order.id },
      data: {
        financeSettledAt: new Date(),
        feesTotal,
        // Snapshot the shipment fee that actually applied — immutable record,
        // and what the view-page projection and Finance card read back.
        deliveryFee,
        rtoFee,
        marketerPrimaryNet,
        marketerLiftNet,
        companyLiftNet,
      },
    });
  }

  /**
   * The drop-shipping shipment fee for this order's country: the delivery leg
   * and the return leg (RTO).
   *
   * Base rate is `country_fees` keyed on destination. A negotiated per-product
   * rate on `product_country_offers` overrides it — but only when the order is
   * a SINGLE distinct primary product, because a mixed basket has no one
   * contract to read. Same precedence as `catalog.product.service`, each fee
   * resolved independently (delivery and RTO are separate line items here, not
   * a summed "fulfillment fee").
   */
  private async resolveShipmentFees(
    tx: Tx,
    order: ApplyContext,
  ): Promise<{ deliveryFee: Prisma.Decimal; rtoFee: Prisma.Decimal }> {
    const ZERO = new Prisma.Decimal(0);
    const cf = await tx.countryFee.findUnique({
      where: { countryId: order.countryId },
      select: { deliveryFee: true, rtoFee: true },
    });
    let deliveryFee = cf?.deliveryFee ?? ZERO;
    let rtoFee = cf?.rtoFee ?? ZERO;

    const primaries = await tx.orderItem.findMany({
      where: { orderId: order.id, kind: 'primary' },
      select: { sku: { select: { productId: true } } },
    });
    const productIds = [...new Set(primaries.map((p) => p.sku.productId))];
    if (productIds.length === 1) {
      const pco = await tx.productCountryOffer.findUnique({
        where: {
          productId_countryId: {
            productId: productIds[0],
            countryId: order.countryId,
          },
        },
        select: { deliveryFeeOverride: true, rtoFeeOverride: true },
      });
      if (pco?.deliveryFeeOverride != null) deliveryFee = pco.deliveryFeeOverride;
      if (pco?.rtoFeeOverride != null) rtoFee = pco.rtoFeeOverride;
    }
    return { deliveryFee, rtoFee };
  }

  /**
   * Claw back everything this order's ledger still shows, as COMPENSATING ROWS.
   *
   * Read the net per (user, account) and post its negation. Nothing is deleted,
   * so "he was paid on the 3rd and it was clawed back on the 5th" stays
   * answerable — which is precisely what the marketer will ask. Idempotent for
   * the same reason `restoreStock` is: once the nets are zero, there is nothing
   * left to negate.
   */
  async reverseFinance(
    tx: Tx,
    order: ApplyContext,
  ): Promise<void> {
    const nets = await tx.orderLedger.groupBy({
      by: ['userId', 'account'],
      where: { orderId: order.id },
      _sum: { amount: true, baseAmount: true },
    });

    const rows = nets
      .filter((n) => n._sum.amount && !n._sum.amount.isZero())
      .map((n) => ({
        orderId: order.id,
        epoch: order.epoch,
        userId: n.userId,
        account: n.account,
        amount: n._sum.amount!.negated(),
        // The frozen USD figure claws back in lock-step with `amount`, so the
        // wallet's sum of this order nets to zero exactly.
        baseAmount: (n._sum.baseAmount ?? new D(0)).negated(),
        reason: 'reverse' as const,
      }));

    if (rows.length > 0) {
      await tx.orderLedger.createMany({ data: rows });
      // Flip this order's current-epoch wallet transaction to 'rejected' and
      // back the money out of whichever card it was sitting in.
      await this.wallet.onReversed(tx, order);
    }

    await tx.order.update({
      where: { id: order.id },
      data: {
        financeSettledAt: null,
        feesTotal: null,
        // Back to the pre-settlement default — the fresh epoch has not been
        // delivered or returned, so no shipment fee applies to it yet.
        deliveryFee: new Prisma.Decimal(0),
        rtoFee: new Prisma.Decimal(0),
        marketerPrimaryNet: null,
        marketerLiftNet: null,
        companyLiftNet: null,
      },
    });
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Reset
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Unwind the order completely and send it back to its type's starting status.
   *
   * ORDER OF OPERATIONS IS LOAD-BEARING. Stock and money are reversed at the
   * CURRENT epoch — the one their rows carry — and only then is the epoch
   * bumped. Bumping first would file the compensating rows under a generation
   * that never took anything, and the next settlement would sum an epoch whose
   * net is not zero.
   *
   * The starting status comes from INITIAL_STATUS, not the constant `pending`:
   * a logistic order has no `pending` and `ck_orders_status_type` would refuse
   * the row.
   */
  async reset(
    tx: Tx,
    order: ApplyContext,
    resetTo: OrderStatus,
    actorId: bigint | null,
  ): Promise<void> {
    await this.restoreStock(tx, order, 'reset', actorId);
    await this.reverseFinance(tx, order);

    await tx.order.update({
      where: { id: order.id },
      data: {
        status: resetTo,
        epoch: { increment: 1 },
        // The call flow starts over with a clean streak; the contact log keeps
        // every attempt, tagged with the epoch it belonged to.
        noAnswerStreak: 0,
        cancelReasonId: null,
        confirmedAt: null,
        deliveredAt: null,
        cancelledAt: null,
        closedAt: null,
        // A logistic order resets back to `wfd`, so it also resets to the first
        // dispatch stage; every other type resets to a call-centre status where
        // no stage applies, so this is null. ck_orders_dispatch_stage would
        // reject any other pairing.
        dispatchStage: dispatchStageOnEnter(order.type, resetTo),
        // Card 3 is recomputed from the fresh state just below; null it here so
        // a reset-to-`pending` order stops counting immediately even if the
        // recompute path early-returns.
        projectedPayoutBase: null,
      },
    });

    // Recompute the projection against the post-reset state: a logistic order
    // reset to `wfd` is still an open finance order and belongs on card 3; a
    // call-centre reset to `pending` is not, and the null above already stands.
    await this.refreshProjection(tx, {
      ...order,
      status: resetTo,
      epoch: order.epoch + 1,
    });
  }

  /**
   * Hook run after a status advance lands: move stock if this is the type's
   * stock point, give it back if the goods physically returned, and settle if
   * this is the billing point.
   *
   * `returned` restores stock and STILL settles — the fees for the work are
   * owed either way. That combination is why the two are separate calls rather
   * than one branch.
   */
  async onStatusEntered(
    tx: Tx,
    order: ApplyContext,
    actorId: bigint | null,
  ): Promise<StagedNotification[]> {
    let staged: StagedNotification[] = [];
    if (order.status === stockAppliesAt(order.type)) {
      staged = await this.applyStock(tx, order, actorId);
    }
    if (order.status === 'returned') {
      await this.restoreStock(tx, order, 'return', actorId);
    }
    if (isBillingPoint(order.type, order.status)) {
      await this.settleFinance(tx, order, actorId);
    }
    // Keep card 3 (Estimated Revenue) honest: recompute the projection on entry
    // to confirmed/wfd/dip, clear it on the way out (delivered/returned/
    // cancelled). One call site for the whole status machine.
    await this.refreshProjection(tx, order);
    return staged;
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Card 3 — the projected payout of an OPEN finance order, in USD
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Write (or clear) `orders.projected_payout_base` — the `settle()` payout this
   * order WOULD produce if it delivered right now, converted to USD. Card 3 is
   * SUM(this) over a merchant's open book (031), so it is a STORED column and
   * this is where it is kept current: on every status entry, and after Reset.
   *
   * Meaningful only while the order is an open finance order (confirmed / wfd /
   * dip, financeManaged). Anywhere else it is NULL and does not count.
   *
   * This deliberately mirrors `settleFinance`'s own math — same `rollUp` +
   * `settle`, same drop-shipping delivery-leg resolution — minus any accrued
   * profile fees, so the estimate lands within a rounding cent of what
   * settlement will actually post.
   */
  async refreshProjection(tx: Tx, order: ApplyContext): Promise<void> {
    const open =
      order.financeManaged &&
      (order.status === 'confirmed' ||
        order.status === 'wfd' ||
        order.status === 'dip');

    if (!open) {
      // Cheap no-op when it was already NULL — avoids a pointless row write on
      // every call-centre transition.
      await tx.order.updateMany({
        where: { id: order.id, projectedPayoutBase: { not: null } },
        data: { projectedPayoutBase: null },
      });
      return;
    }

    const lines = await tx.orderItem.findMany({
      where: { orderId: order.id },
      select: { kind: true, qty: true, unitCost: true, unitPrice: true },
    });
    const totals = rollUp(lines as LineInput[], order.primaryTotal);

    // Drop-shipping carries no fee-profile column, so the delivery leg is
    // resolved live exactly as settlement does it; every other type already has
    // the snapshot on the row.
    let deliveryFee = order.deliveryFee;
    if (order.feeProfileId === null) {
      deliveryFee = (await this.resolveShipmentFees(tx, order)).deliveryFee;
    }

    const s = settle({
      primaryTotal: order.primaryTotal,
      primaryCostTotal: totals.primaryCostTotal,
      deliveryFee,
      rtoFee: new D(0),
      liftTotal: totals.liftTotal,
      liftCostTotal: totals.liftCostTotal,
      freeGiftCost: totals.freeGiftCost,
      liftSplitBp: order.liftSplitBp,
    });

    // Profile fees are charged to the merchant at settlement and reduce what
    // lands in his wallet; fold the accrual in so the estimate matches.
    const feesAccrued =
      order.feeProfileId === null
        ? new D(0)
        : ((
            await tx.orderFee.aggregate({
              where: { orderId: order.id, epoch: order.epoch },
              _sum: { amount: true },
            })
          )._sum.amount ?? new D(0));

    const payoutSrc = s.payout.sub(feesAccrued);
    await tx.order.update({
      where: { id: order.id },
      data: { projectedPayoutBase: toBase(payoutSrc, order.exchangeRate) },
    });
  }
}
