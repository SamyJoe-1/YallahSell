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
import { machineType, phasesOf, profileLegs } from './drop-phases';
import { LIFT_FEE_KEYS } from './lift-fees';
import { applyFinalPrice, rollUp, settle, unitsBySku, type LineInput } from './order-money';
import {
  POS_FEE_KEY,
  POS_FEE_LABEL,
  posFeeAmount,
  posFeeApplies,
  posFeeAppliesWhenOpen,
  posFeePercent,
} from './pos-fee';
import {
  StockBandService,
  type StockBand,
} from '../notifications/stock-band.service';
import type { StagedNotification } from '../notifications/notifications.types';
import { WalletWriteService } from '../wallet/wallet-write.service';
import { TraderWalletWriteService } from '../trader-wallet/trader-wallet-write.service';
import { listIdsOf, moveOfferUnits, moveTotals } from '../sku-list/sku-list.store';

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
function toBase(
  amount: Prisma.Decimal,
  exchangeRate: Prisma.Decimal,
): Prisma.Decimal {
  return exchangeRate.isZero()
    ? money(amount)
    : money(amount.div(exchangeRate));
}

/** Prisma transaction client — every method here demands one. */
type Tx = Prisma.TransactionClient;

/** `orders.payment` (094). */
export type OrderPaymentState = 'unpaid' | 'paid' | 'refunded';

/** The order columns this service needs. Narrow on purpose. */
export interface ApplyContext {
  id: bigint;
  epoch: number;
  type: OrderType;
  status: OrderStatus;
  merchantId: bigint;
  /** Destination country — keys the delivery / RTO / call-center fee lookup. */
  countryId: number;
  stockManaged: boolean;
  financeManaged: boolean;
  /** 117 — frozen copy of the profile's "deduct product cost" switch. */
  deductCost: boolean;
  /** 122 — frozen at creation: this order was granted free of fees. Accrues nothing, settles no fee leg. */
  feeFree: boolean;
  /** 130 — frozen at creation: the AGENCY that is charged this order's fees. null = the merchant. */
  feePayerId?: bigint | null;
  /**
   * 094 (was the boolean `paid`): `unpaid` → `paid` (Set as paid) → `refunded`
   * (Refund). Only `unpaid` on a delivered finance-managed order is read as
   * "awaiting payment" — see `awaitsPayment`.
   */
  payment: OrderPaymentState;
  feeProfileId: number | null;
  /**
   * 098. A PRIVATE drop-shipping profile. Its amounts replace the country_fees
   * legs at settlement; `feeProfileId` stays null so every "null = drop-shipping"
   * rule below still holds. Optional: absent / null = the default product, which
   * is exactly the pre-098 behaviour.
   */
  dropProfileId?: number | null;
  callCenterOn?: boolean;
  logisticOn?: boolean;
  primaryTotal: Prisma.Decimal;
  deliveryFee: Prisma.Decimal;
  rtoFee: Prisma.Decimal;
  /** Snapshot column. Resolved live at settlement for drop-shipping. */
  callcenterFee: Prisma.Decimal;
  /** Order currency (snapshot). Stamped onto the wallet transaction. */
  currencyCode: string;
  /** Units of local per 1 USD (snapshot). base = amount / exchangeRate. */
  exchangeRate: Prisma.Decimal;
}

/**
 * A delivered order whose cash we collect (Payment ON) but have not yet been
 * told arrived. It owes nothing and is owed nothing until "Set as paid" —
 * delivery alone moves no money (080). Returned orders are NOT covered: a
 * return settles its fees on the spot, exactly as before.
 */
export function awaitsPayment(
  o: Pick<ApplyContext, 'status' | 'financeManaged' | 'payment'>,
): boolean {
  return (
    o.status === 'delivered' && o.financeManaged && o.payment === 'unpaid'
  );
}

/** MySQL duplicate-key. The guard table's whole vocabulary. */
const DUPLICATE_KEY = 'P2002';

/**
 * A SKU this order just drew down to the danger zone. NOT an error — the move
 * SUCCEEDED — so it travels back to the resolver beside the success rather than
 * as an exception.
 */
export interface StockWarning {
  skuId: string;
  skuCode: string;
  /** Units left AFTER this order's deduction. */
  remaining: number;
  band: StockBand;
}

/** What a status entry produced: things to announce, and things to warn about. */
export interface ApplyOutcome {
  staged: StagedNotification[];
  warnings: StockWarning[];
  /** True when this entry really took units off (or put them back on) the shelf. */
  stockMoved?: boolean;
}

const EMPTY_OUTCOME: ApplyOutcome = { staged: [], warnings: [] };

/**
 * The order's stock position, read under a row lock.
 *
 * `appliedAt` is `orders.stock_applied_at` — THE GATE (see applyStock).
 * `unitsOut` and `overReturned` are the ledger's own account of the same
 * question, and the whole point of reading both is that they must agree.
 */
interface StockGate {
  appliedAt: Date | null;
  /** Units this order still holds off the shelf, summed across every SKU. */
  unitsOut: number;
  /** SKUs given back MORE than was ever taken. Non-empty is always corruption. */
  overReturned: bigint[];
  /** Per-SKU net, negative = still out. The quantity source for a give-back. */
  nets: Array<{ skuId: bigint; net: number }>;
}

@Injectable()
export class OrderApplyService {
  private static readonly logger = new Logger(OrderApplyService.name);

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly stockBands: StockBandService,
    private readonly wallet: WalletWriteService,
    private readonly traderWallet: TraderWalletWriteService,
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

  // ───────────────────────────────────────────────────────────────────────────
  // The gate
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Read this order's stock position under a ROW LOCK, from both sources.
   *
   * ═══════════════════════════════════════════════════════════════════════════
   * ▲ `orders.stock_applied_at` IS THE AUTHORITY ON *WHETHER*.
   *   `order_stock_moves`       IS THE AUTHORITY ON *HOW MANY*.
   * ═══════════════════════════════════════════════════════════════════════════
   *
   * The column answers the only question a human ever asks — "did this order
   * take its stock?" — in one indexed read, with no history to interpret. NULL
   * means it did not. That is the owner's ruling and it is the right one: the
   * scenario it defends against is somebody editing `status` to `delivered`
   * straight in the database and an operator then pressing Reset, which without
   * a gate would hand back units that were never taken and MINT inventory.
   *
   * The column cannot answer "how many", because the lines may legitimately
   * change between the take and the give-back — that is what `epoch` and the
   * signed move rows exist for. So the give-back quantity still comes from the
   * ledger, and the two are CROSS-CHECKED here on every single stock operation.
   *
   * The 016 schema note says never to branch a mutation on `stock_applied_at`.
   * That warning was about reading it OUTSIDE a transaction, where it is a
   * stale boolean and the classic double-apply. Read here it is neither: the
   * `FOR UPDATE` below serialises every concurrent stock operation on this
   * order, and `order_phase_applied`'s primary key remains the hard idempotency
   * guard underneath. Column, guard table and ledger must all three agree.
   */
  private async readStockGate(tx: Tx, orderId: bigint): Promise<StockGate> {
    // FOR UPDATE, not a plain read. This is the serialisation point for
    // everything below it: two agents pushing the same order to `wfd` in the
    // same millisecond queue here, so the second one reads the FIRST one's
    // committed result instead of racing it.
    const [row] = await tx.$queryRaw<{ stock_applied_at: Date | null }[]>`
      SELECT stock_applied_at FROM orders WHERE id = ${orderId} FOR UPDATE
    `;

    // Every epoch, deliberately — not just the current one. "Does this order
    // hold units?" is a question about physical goods, and goods do not care
    // which generation of the order took them. Scoping this to the current
    // epoch is how a reset could lose track of units taken under the last one.
    const moves = await tx.orderStockMove.groupBy({
      by: ['skuId'],
      where: { orderId },
      _sum: { qty: true },
    });

    const nets = moves.map((m) => ({
      skuId: m.skuId,
      net: m._sum.qty ?? 0,
    }));

    return {
      appliedAt: row?.stock_applied_at ?? null,
      unitsOut: nets.reduce((n, x) => (x.net < 0 ? n - x.net : n), 0),
      overReturned: nets.filter((x) => x.net > 0).map((x) => x.skuId),
      nets,
    };
  }

  /**
   * The column and the ledger disagree. STOP — do not guess.
   *
   * This is the "something is generating stock" alarm the owner asked for, and
   * it is deliberately a hard refusal rather than a self-heal: every way the
   * two can disagree means either somebody wrote to the database behind the
   * application, or there is a bug in this file. Both are cases where guessing
   * a correction writes a second wrong number on top of the first.
   */
  private refuseDrift(
    order: ApplyContext,
    gate: StockGate,
    what: string,
  ): never {
    const detail = {
      orderId: order.id.toString(),
      epoch: order.epoch,
      stockAppliedAt: gate.appliedAt?.toISOString() ?? null,
      unitsOut: gate.unitsOut,
      overReturned: gate.overReturned.map((s) => s.toString()),
    };
    OrderApplyService.logger.error(
      `STOCK DRIFT on order ${order.id}: ${what} — ${JSON.stringify(detail)}`,
    );
    throw AppException.conflict(
      "This order's stock records disagree with its stock flag, so the change " +
        'was refused to avoid creating or destroying inventory. An administrator ' +
        'must review it before it can move again.',
      detail,
    );
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Take
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Take the order's units off the shelf. Runs on the way into `wfd`, and
   * nowhere else (`stockAppliesAt`).
   *
   * ─────────────────────────────────────────────────────────────────────────
   * WHY THE WHOLE BASKET IS CHECKED BEFORE ANY OF IT IS DEDUCTED
   * ─────────────────────────────────────────────────────────────────────────
   * The old shape decremented SKU by SKU and threw on the first one that came
   * up short. That answered "an item is out of stock" when the operator needed
   * "WHICH items, and by how much" — and on a six-line order they discovered
   * the shortfalls one failed click at a time.
   *
   * So: lock every SKU in the basket in ascending id order, compare the whole
   * basket against what is on the shelf, and refuse with the COMPLETE list.
   * Locking first also removes the check-then-write window entirely — by the
   * time we have the locks, nothing else can move these numbers.
   *
   * Ascending id order is what makes that safe to do in bulk: two orders
   * touching the same pair of SKUs in opposite orders deadlock, and a total
   * order on the lock sequence makes that impossible rather than rare. The
   * caller retries the transaction on the ones that still collide
   * (`withDeadlockRetry`).
   *
   * Units are summed PER SKU across every line kind first: 4 primary + 12
   * up-sell of the same SKU is 16 units leaving the shelf and ONE decrement,
   * not two that can half-succeed.
   */
  async applyStock(
    tx: Tx,
    order: ApplyContext,
    actorId: bigint | null,
    // The wfd checkpoint: every check below runs exactly as always (drift,
    // basket lock, the full shortage list) but nothing is claimed or deducted.
    // The units leave the shelf later, on entry to dip.
    checkOnly = false,
  ): Promise<ApplyOutcome> {
    // ▲ STOCK OFF MEANS STOCK OFF. No lock, no read, no validation, no error —
    // an order for 999,999 units of something we hold none of is a legitimate
    // row when nobody asked us to hold the goods.
    if (!order.stockManaged) return EMPTY_OUTCOME;

    const gate = await this.readStockGate(tx, order.id);

    // Given back more than was ever taken: impossible through this file, so
    // something else wrote the rows. Refuse before touching anything.
    if (gate.overReturned.length > 0) {
      this.refuseDrift(order, gate, 'more units returned than were ever taken');
    }
    // The flag says we never deducted, yet units are out against this order.
    // Deducting again would take them twice.
    if (!gate.appliedAt && gate.unitsOut > 0) {
      this.refuseDrift(
        order,
        gate,
        'units are out but stock_applied_at is NULL',
      );
    }
    // Already holding stock. Not an error — a retried request, a double click,
    // or an order re-entering `wfd` after a partial failure. Nothing to do.
    if (gate.appliedAt) return EMPTY_OUTCOME;

    // The hard idempotency guard, underneath the gate. The primary key decides;
    // no SELECT, no window. Belt to the row lock's braces.
    if (!checkOnly && !(await this.claimPhase(tx, order, 'stock', actorId))) {
      return EMPTY_OUTCOME;
    }

    const lines = await tx.orderItem.findMany({
      where: { orderId: order.id },
      select: { skuId: true, qty: true },
    });
    if (lines.length === 0) return EMPTY_OUTCOME;

    const units = [...unitsBySku(lines).entries()].sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    );
    const skuIds = units.map(([skuId]) => skuId);

    // ── Lock the whole basket, ascending, and read what is really there ──────
    const placeholders = skuIds.map(() => '?').join(',');
    // 073: the code is read through sku_list; `FOR UPDATE OF s` locks only the
    // owner rows here (rows first, physical totals after — the one lock order
    // every stock writer follows).
    const shelf = await tx.$queryRawUnsafe<
      { id: bigint; code: string; stock: number; sku_list_id: bigint }[]
    >(
      `SELECT s.id, l.code, s.stock, s.sku_list_id FROM product_skus s
         JOIN sku_list l ON l.id = s.sku_list_id
        WHERE s.id IN (${placeholders})
        ORDER BY s.id
          FOR UPDATE OF s`,
      ...skuIds,
    );
    // ▲ `stock` COMES BACK AS A BigInt. The MariaDB driver maps INT UNSIGNED to
    // BigInt on a raw query (Prisma's typed client does not), and `bigint - number`
    // is a TypeError in JS — not a wrong number, a thrown one, which is how this
    // surfaced as "Something went wrong" on the first real dispatch. Normalised
    // once, here, so nothing downstream has to remember.
    const onShelf = new Map(
      shelf.map((s) => [s.id, { ...s, stock: Number(s.stock) }]),
    );

    // ── One pass: collect EVERY shortfall before rejecting anything ──────────
    const short: Array<{ code: string; need: number; have: number }> = [];
    for (const [skuId, qty] of units) {
      const row = onShelf.get(skuId);
      if (!row) {
        // The SKU vanished between the line being added and this moment. A
        // RESTRICT foreign key makes that near-impossible, so treat it as a
        // shortfall rather than crashing on an undefined.
        short.push({ code: `#${skuId}`, need: qty, have: 0 });
        continue;
      }
      if (row.stock < qty) {
        short.push({ code: row.code, need: qty, have: row.stock });
      }
    }

    if (short.length > 0) {
      // Nothing has been decremented — the pre-check is the whole point. The
      // message NAMES the SKUs, because "an item is out of stock" on a six-line
      // order is a puzzle, not an error.
      const list = short
        .map((s) => `${s.code} (need ${s.need}, have ${s.have})`)
        .join(', ');
      throw AppException.conflict(
        `Not enough stock to dispatch this order — ${list}`,
        {
          shortages: short.map((s) => ({
            skuCode: s.code,
            required: s.need,
            available: s.have,
          })),
        },
      );
    }

    // Checkpoint passed — the order may dispatch. Nothing is deducted here.
    if (checkOnly) return EMPTY_OUTCOME;

    // ── Deduct. The basket is locked, so none of these can fail ──────────────
    const warnings: StockWarning[] = [];
    // 073: every unit leaving an owner row leaves the physical shelf too.
    const totalDeltas: Array<[bigint, number]> = [];
    for (const [skuId, qty] of units) {
      const row = onShelf.get(skuId)!;
      // The `AND stock >= ?` guard is redundant now that the row is locked —
      // and it stays, as an assertion. If it ever matches zero rows the lock
      // did not do what this whole design assumes, and the correct response is
      // to abort the transaction rather than to write a number nobody checked.
      // `virtual_stock` — the storefront figure — moves with `stock`, or a
      // dispatch quietly leaves the shop promising units that are no longer on
      // the shelf. Same delta, clamped at 0 for a SKU whose public count was
      // deliberately throttled below the real one (`virtual_stock < qty`).
      // MySQL evaluates the assignments left to right, so this stays one atomic
      // conditional UPDATE — the `stock >= qty` guard is still the whole race
      // protection.
      const affected = await tx.$executeRaw`
        UPDATE product_skus
           SET stock = stock - ${qty},
               virtual_stock = GREATEST(CAST(virtual_stock AS SIGNED) - ${qty}, 0)
         WHERE id = ${skuId}
           AND stock >= ${qty}
      `;
      if (affected === 0) {
        this.refuseDrift(
          order,
          gate,
          `locked SKU ${row.code} refused its decrement`,
        );
      }
      totalDeltas.push([BigInt(row.sku_list_id), -qty]);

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

      // Succeeded, but left the shelf thin. The band is the SAME definition the
      // alert system uses (`critical` is 1–15, `out` is 0) rather than a second
      // literal 15 in this file that could drift away from it.
      const remaining = row.stock - qty;
      const band = StockBandService.bandOf(remaining);
      if (band === 'critical' || band === 'out') {
        warnings.push({
          skuId: skuId.toString(),
          skuCode: row.code,
          remaining,
          band,
        });
      }
    }

    // 073: the physical totals, after every owner row (lock order: rows → totals).
    await moveTotals(tx, totalDeltas);
    // …and the Products list / storefront rollup, in the same transaction.
    await moveOfferUnits(tx, units.map(([skuId, qty]) => [skuId, -qty]));

    // ▲ THE FLAG, written in the same transaction as the moves that justify it.
    // Nothing else in the system may set this column.
    await tx.order.update({
      where: { id: order.id },
      data: { stockAppliedAt: new Date() },
    });

    // Re-band the SKUs we just drew from, and stage a low-stock alert for any
    // that got WORSE. This must run HERE and not anywhere else: we hold an
    // exclusive row lock on every one of these SKUs, so two orders crossing a
    // threshold in the same millisecond serialise and exactly one of them
    // emits. Calling it before the decrement, or after the transaction,
    // reintroduces the double-alert it prevents.
    //
    // Returned rather than published: nothing may be announced while this
    // transaction can still roll back. The caller publishes after commit.
    const staged = await this.stockBands.apply(tx, skuIds, actorId);
    return { staged, warnings, stockMoved: true };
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
    // Stock was never ours to hold on this order, so there is nothing to give
    // back and nothing to check.
    if (!order.stockManaged) return;

    const gate = await this.readStockGate(tx, order.id);

    // Impossible through this file. Refuse before adding to it.
    if (gate.overReturned.length > 0) {
      this.refuseDrift(order, gate, 'more units returned than were ever taken');
    }

    // ▲ THE SCENARIO THIS EXISTS FOR, in the owner's words: somebody sets
    //   `status` to `delivered` directly in the database, an operator then
    //   presses Reset, and a give-back computed from the lines hands over units
    //   that were never taken. The flag says we never deducted, so we restore
    //   NOTHING — whatever the status happens to say.
    if (!gate.appliedAt) {
      if (gate.unitsOut > 0) {
        // …unless the ledger says units really are out. Then the two disagree
        // in the dangerous direction and a human has to look.
        this.refuseDrift(
          order,
          gate,
          'units are out but stock_applied_at is NULL',
        );
      }
      OrderApplyService.logger.log(
        `Order ${order.id}: ${reason} restored no stock — never deducted ` +
          '(stock_applied_at is NULL)',
      );
      return;
    }

    // Flag set but the ledger holds nothing. This CANNOT mint inventory, so it
    // is not worth blocking a return over — clear the flag so the two agree
    // again, and log it loudly enough to be found.
    if (gate.unitsOut === 0) {
      OrderApplyService.logger.warn(
        `Order ${order.id}: stock_applied_at was set but no units are out — ` +
          'clearing the flag, restoring nothing.',
      );
      await tx.order.update({
        where: { id: order.id },
        data: { stockAppliedAt: null },
      });
      return;
    }

    // THE QUANTITY COMES FROM THE LEDGER, never from the lines — see the gate's
    // header. Ascending id, same total lock order as `applyStock`.
    const outstanding = gate.nets
      .map((h) => ({ skuId: h.skuId, qty: -h.net }))
      .filter((h) => h.qty > 0)
      .sort((a, b) => (a.skuId < b.skuId ? -1 : a.skuId > b.skuId ? 1 : 0));

    // 073: units coming back to an owner row come back to the shelf total.
    const listOf = await listIdsOf(
      tx,
      outstanding.map((o) => o.skuId),
    );
    const totalDeltas: Array<[bigint, number]> = [];
    for (const { skuId, qty } of outstanding) {
      const listId = listOf.get(skuId);
      if (listId !== undefined) totalDeltas.push([listId, qty]);
      // Mirror the give-back onto `virtual_stock` too — capped at the new
      // `stock` so a SKU whose public count was throttled below the real one
      // never ends up promising MORE than exists. `stock` in the second
      // assignment already holds the incremented value (left-to-right).
      await tx.$executeRaw`
        UPDATE product_skus
           SET stock = stock + ${qty},
               virtual_stock = LEAST(virtual_stock + ${qty}, stock)
         WHERE id = ${skuId}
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
    await moveTotals(tx, totalDeltas);
    await moveOfferUnits(tx, outstanding.map((o) => [o.skuId, o.qty]));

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
  async accrueFee(tx: Tx, order: ApplyContext, feeKey: string): Promise<void> {
    if (order.feeFree || order.feeProfileId === null) return;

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
   * Which fee profile prices the PER-UNIT up-sell / cross-sell fee.
   *
   * A profiled order (services) uses its own. A drop-shipping order may not
   * store a profile (`ck_orders_dropship`), but the platform still charges the
   * per-item fee — it lives on the `dropshipping` profile: the one pinned to
   * the order's integration, else the country's own (public first, lowest id).
   * Every other event fee keeps its old rule: no profile, no charge.
   */
  private async unitFeeProfileId(
    tx: Tx,
    order: ApplyContext,
  ): Promise<number | null> {
    if (order.feeProfileId !== null) return order.feeProfileId;
    if (order.type !== 'drop_shipping') return null;
    // 098: a private profile prices its own per-unit lift fee too.
    if (order.dropProfileId) return order.dropProfileId;
    const o = await tx.order.findUnique({
      where: { id: order.id },
      select: { integrationId: true },
    });
    if (o?.integrationId) {
      const i = await tx.integration.findUnique({
        where: { id: o.integrationId },
        select: { feeProfileId: true },
      });
      if (i) return i.feeProfileId;
    }
    const p = await tx.profileFee.findFirst({
      where: { operation: 'dropshipping', countryId: order.countryId },
      orderBy: [{ public: 'desc' }, { id: 'asc' }],
      select: { id: true },
    });
    return p?.id ?? null;
  }

  /**
   * Accrue a per-unit fee: charges `rate × qty` once per (order, epoch, key).
   *
   * Used for up-sell and cross-sell where the charge is the per-unit rate
   * multiplied by the total units sold, not a flat event fee. The unique
   * constraint still deduplicates — safe to call at both `confirmed` and
   * `delivered` without double-charging.
   */
  async accrueUnitFee(
    tx: Tx,
    order: ApplyContext,
    feeKey: string,
    qty: number,
  ): Promise<void> {
    if (order.feeFree) return;
    const profileId = await this.unitFeeProfileId(tx, order);
    if (profileId === null || qty <= 0) return;

    const option = findFeeOption(feeKey);
    if (!option) {
      OrderApplyService.logger.error(
        `Unknown fee key "${feeKey}" — not accrued (order ${order.id})`,
      );
      return;
    }

    const profile = await tx.profileFee.findUnique({
      where: { id: profileId },
      select: { details: true },
    });
    if (!profile) return;

    const details = profile.details as Record<
      string,
      Record<string, string>
    > | null;
    const raw = details?.[option.group]?.[feeKey];
    if (raw === undefined) return;

    try {
      await tx.orderFee.create({
        data: {
          orderId: order.id,
          epoch: order.epoch,
          feeKey,
          amount: new Prisma.Decimal(raw).mul(qty),
          label: option.label,
        },
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === DUPLICATE_KEY
      ) {
        return;
      }
      throw e;
    }
  }

  /**
   * The amount Set as paid collects — the base POS Fees are a percentage of:
   * `finalTotal` when one was agreed, else `grandTotal`. ONE definition for both
   * the settlement and the Estimated-card projection so they can never differ.
   */
  private async posFeeBase(
    tx: Tx,
    orderId: bigint,
  ): Promise<Prisma.Decimal | null> {
    const row = await tx.order.findUnique({
      where: { id: orderId },
      select: { finalTotal: true, grandTotal: true },
    });
    return row ? (row.finalTotal ?? row.grandTotal) : null;
  }

  /**
   * POS Fees: `POS_FEES_PERCENT` % of the order's final price (`finalTotal`, else
   * `grandTotal` — the same figure Set as paid collects), written once per
   * (order, epoch) under `uq_fees_event`. Called only from `settleFinance`, i.e.
   * after the claim on the `finance` phase, so a retry can never double-charge.
   * No profile, no fee-key registry: the rate is the environment's, not a price
   * list's. 0 / unset percentage, or an order outside the rule, writes nothing.
   */
  async accruePosFee(tx: Tx, order: ApplyContext): Promise<void> {
    if (!posFeeApplies(order)) return;
    const percent = posFeePercent();
    if (percent.isZero()) return;

    const base = await this.posFeeBase(tx, order.id);
    if (base === null) return;
    const amount = posFeeAmount(base, percent);
    if (amount.isZero()) return;

    try {
      await tx.orderFee.create({
        data: {
          orderId: order.id,
          epoch: order.epoch,
          feeKey: POS_FEE_KEY,
          amount,
          label: POS_FEE_LABEL,
        },
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === DUPLICATE_KEY
      ) {
        return;
      }
      throw e;
    }
  }

  /**
   * Accrue a per-event fee using an additive upsert.
   *
   * Unlike `accrueFee` (which fires once per order per epoch), this adds the
   * rate to the running total each time it is called. Used for contact events
   * — phone calls, emails, WhatsApp messages — where every event is billable,
   * not just the first one. Twelve calls → one fee row with 12× the rate.
   *
   * `ON DUPLICATE KEY UPDATE amount = amount + rate` is atomic inside the
   * transaction so two concurrent calls on the same order never race.
   */
  async accruePerEventFee(
    tx: Tx,
    order: ApplyContext,
    feeKey: string,
  ): Promise<void> {
    if (order.feeFree || order.feeProfileId === null) return;

    const option = findFeeOption(feeKey);
    if (!option) {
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

    const details = profile.details as Record<
      string,
      Record<string, string>
    > | null;
    const raw = details?.[option.group]?.[feeKey];
    if (raw === undefined) return;

    const rate = new Prisma.Decimal(raw);
    const { id: orderId, epoch } = order;
    const label = option.label;

    await tx.$executeRaw`
      INSERT INTO order_fees (order_id, epoch, fee_key, amount, label)
      VALUES (${orderId}, ${epoch}, ${feeKey}, ${rate}, ${label})
      ON DUPLICATE KEY UPDATE amount = amount + ${rate}
    `;
  }

  /**
   * 130 — who is CHARGED this order's fees: the frozen `orders.fee_payer_id`, or
   * null = the merchant. A caller that built its context without the column (an
   * older CLI select) falls back to ONE primary-key read instead of silently
   * billing the merchant — a wrong payer is a money bug, not a missing field.
   */
  private async payerOf(tx: Tx, order: ApplyContext): Promise<bigint | null> {
    if (order.feePayerId !== undefined) return order.feePayerId;
    const row = await tx.order.findUnique({
      where: { id: order.id },
      select: { feePayerId: true },
    });
    return row?.feePayerId ?? null;
  }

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
    if (!isBillingPoint(machineType(order.type, phasesOf(order)), order.status)) return;
    // 080 — COD: delivery alone settles nothing. No phase claim, no ledger, no
    // fees; `markPaid` calls back in here with `payment: 'paid'` once the cash is
    // confirmed, and the claim below then goes through exactly as it used to.
    if (awaitsPayment(order)) return;
    if (!(await this.claimPhase(tx, order, 'finance', actorId))) return;

    // Up-sell / cross-sell per-unit fee, accrued here as well as at delivery.
    // `transition` accrues it on the way INTO delivered, but with Payment ON the
    // money settles LATER (Set as paid), and an order delivered before the fee rule
    // existed (or whose fee row is otherwise missing) would settle with no fee and
    // keep the marketer's whole lift. accrueUnitFee is idempotent (uq_fees_event),
    // so on every order that already has its fee this is a no-op.
    if (
      order.status === 'delivered' ||
      (order.status === 'confirmed' &&
        machineType(order.type, phasesOf(order)) === 'call_center')
    ) {
      const lift = await tx.orderItem.findMany({
        where: { orderId: order.id, kind: { in: ['up_sell', 'cross_sell'] } },
        select: { kind: true, qty: true },
      });
      const units = (k: string): number =>
        lift.filter((i) => i.kind === k).reduce((n, i) => n + i.qty, 0);
      await this.accrueUnitFee(tx, order, 'order.upsell', units('up_sell'));
      await this.accrueUnitFee(tx, order, 'order.crosssell', units('cross_sell'));
    }

    // POS Fees — a percentage of the final price, frozen as one fee row so it
    // is summed into `feesTotal` below with everything else.
    await this.accruePosFee(tx, order);

    const fees = await tx.orderFee.aggregate({
      where: { orderId: order.id, epoch: order.epoch },
      _sum: { amount: true },
    });
    const feesTotal = fees._sum.amount ?? new Prisma.Decimal(0);

    const rows: Prisma.OrderLedgerCreateManyInput[] = [];

    // 130 — BILLING ON AGENCY. Every fee row below that used to debit the
    // merchant debits the PAYER instead (an agency). The company side is
    // untouched, so company rows are byte-identical to a payer-less order, and
    // the order's ledger still sums to the same total (the merchant's net rises
    // by exactly what the payer's row falls by).
    const payerId = await this.payerOf(tx, order);
    const feeUserId = payerId ?? order.merchantId;

    // ── The operation fees (drop-shipping only) ─────────────────────────────
    // Drop-shipping carries no fee profile — WE are the operation. Its billable
    // events are the shipment itself (the delivery leg when the order arrives,
    // the return leg / RTO when it comes back — mutually exclusive on one
    // order) and, on a DELIVERED order, the call-center leg that confirmed it.
    // Resolve the in-force rates now and snapshot them onto the order; a
    // DELIVERED order's delivery + call-center fees are then carried inside
    // `marketerPrimaryNet` by `settle()` below, while a RETURNED order (which
    // earns no profit, so never reaches `settle()`) gets an explicit ledger
    // pair here for the RTO leg only.
    const ZERO = new Prisma.Decimal(0);
    let deliveryFee = order.deliveryFee;
    let rtoFee = order.rtoFee;
    let callcenterFee = order.callcenterFee;
    if (order.feeProfileId === null) {
      const resolved = await this.resolveShipmentFees(tx, order);
      if (order.status === 'returned') {
        deliveryFee = ZERO;
        rtoFee = resolved.rtoFee;
        // RTO is the return leg only. The call-center leg is charged on
        // delivery, not on a bounce (owner: "callcenter happens in case of
        // delivery only").
        callcenterFee = ZERO;
        if (!rtoFee.isZero()) {
          rows.push(
            {
              orderId: order.id,
              epoch: order.epoch,
              userId: feeUserId,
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
        callcenterFee = resolved.callcenterFee;
      }
    }

    // Fees are owed to us whether or not we handle the client's money — they
    // price the WORK, not the cash flow. `financeManaged` gates the profit
    // split only.
    // POS Fees come off the merchant's COD whoever pays the OTHER fees: with a
    // billing payer (an agency) the POS part gets its own merchant row, and the
    // payer carries only the rest. Without a payer both go to the same user, so
    // the rows stay exactly the single pair they always were.
    const posRow = await tx.orderFee.aggregate({
      where: { orderId: order.id, epoch: order.epoch, feeKey: POS_FEE_KEY },
      _sum: { amount: true },
    });
    const posTotal = payerId === null ? ZERO : (posRow._sum.amount ?? ZERO);
    const payerFees = feesTotal.sub(posTotal);
    const feePairs: Array<[bigint, Prisma.Decimal]> = [
      [feeUserId, payerFees],
      [order.merchantId, posTotal],
    ];
    for (const [uid, amt] of feePairs) {
      if (amt.isZero()) continue;
      rows.push({
        orderId: order.id,
        epoch: order.epoch,
        userId: uid,
        account: 'fees',
        amount: amt.negated(),
        reason: 'settle',
      });
      rows.push({
        orderId: order.id,
        epoch: order.epoch,
        userId: null,
        account: 'fees',
        amount: amt,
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
      const totals = await this.withFinalPriceLift(
        tx,
        order,
        rollUp(lines as LineInput[], order.primaryTotal, order.deductCost),
      );
      // 130 — with a payer, the drop-shipping delivery / call-center / RTO legs
      // are NOT subtracted from the merchant's primary net; the payer is charged
      // them as an explicit fees row below. (The snapshot columns still record
      // the TRUE legs, so reports and the Finance card stay right.)
      const legsToMerchant = payerId === null;
      const s = settle({
        primaryTotal: order.primaryTotal,
        primaryCostTotal: totals.primaryCostTotal,
        // The resolved rates, not the pre-settlement columns (which are still
        // 0.00 on a drop-shipping order that has never been here before).
        deliveryFee: legsToMerchant ? deliveryFee : ZERO,
        rtoFee: legsToMerchant ? rtoFee : ZERO,
        callcenterFee: legsToMerchant ? callcenterFee : ZERO,
        liftTotal: totals.liftTotal,
        liftCostTotal: totals.liftCostTotal,
        freeGiftCost: totals.freeGiftCost,
      });

      marketerPrimaryNet = s.marketerPrimaryNet;
      marketerLiftNet = s.marketerLiftNet;
      companyLiftNet = s.companyLiftNet;

      if (payerId !== null) {
        // A delivered drop-shipping order: the legs the merchant would have paid.
        // (RTO on a returned order never reaches this block — see `earns`.)
        const legs = deliveryFee.add(callcenterFee);
        if (!legs.isZero() && order.feeProfileId === null) {
          rows.push({
            orderId: order.id,
            epoch: order.epoch,
            userId: payerId,
            account: 'fees',
            amount: legs.negated(),
            reason: 'settle',
          });
        }
      }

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
          baseAmount: toBase(
            new D(r.amount as Prisma.Decimal.Value),
            order.exchangeRate,
          ),
        })),
      });
      await this.wallet.onSettled(tx, order);
      // 130 — the payer's own wallet row for this settlement (no-op without a payer).
      if (payerId !== null) await this.wallet.onAgencyFee(tx, order, payerId);
    }

    // 099 — the merchant's referrer earns his per-country commission on a
    // DELIVERED order only (a return settles fees, never commission). Outside the
    // `rows` gate on purpose: it does not depend on the merchant's own ledger.
    if (order.status === 'delivered') {
      await this.wallet.onCommission(tx, order);
    }

    await tx.order.update({
      where: { id: order.id },
      data: {
        financeSettledAt: new Date(),
        feesTotal,
        // Snapshot the operation fees that actually applied — immutable record,
        // and what the view-page projection and Finance card read back.
        deliveryFee,
        rtoFee,
        callcenterFee,
        marketerPrimaryNet,
        marketerLiftNet,
        companyLiftNet,
      },
    });
  }

  /**
   * The drop-shipping operation fees for this order's country: the delivery leg,
   * the return leg (RTO), and the call-center leg.
   *
   * Base rate is `country_fees` keyed on destination. A negotiated per-product
   * rate on `product_country_offers` overrides the SHIPMENT legs — but only when
   * the order is a SINGLE distinct primary product, because a mixed basket has
   * no one contract to read. Same precedence as `catalog.product.service`, each
   * fee resolved independently (delivery and RTO are separate line items here,
   * not a summed "fulfillment fee").
   *
   * `callcenterFee` has NO per-product override — the call-center rate always
   * rides the country rate — so it is read from `country_fees` and never
   * touched by the offer block below.
   */
  private async resolveShipmentFees(
    tx: Tx,
    order: ApplyContext,
  ): Promise<{
    deliveryFee: Prisma.Decimal;
    rtoFee: Prisma.Decimal;
    callcenterFee: Prisma.Decimal;
  }> {
    const ZERO = new Prisma.Decimal(0);

    // 122 — free of fees: no delivery / RTO / call-center leg, and no lookup.
    if (order.feeFree) {
      return { deliveryFee: ZERO, rtoFee: ZERO, callcenterFee: ZERO };
    }

    // 098 — a PRIVATE profile REPLACES the three legs (and the per-product
    // delivery/RTO overrides: a negotiated contract is one price, not a base
    // plus exceptions). A switched-off phase is 0. Orders with no private
    // profile never enter this branch and resolve exactly as before.
    if (order.dropProfileId) {
      const p = await tx.profileFee.findUnique({
        where: { id: order.dropProfileId },
        select: { details: true },
      });
      const legs = profileLegs(
        p?.details as Record<string, Record<string, string>> | null,
        phasesOf(order),
      );
      return {
        deliveryFee: new Prisma.Decimal(legs.deliveryFee),
        rtoFee: new Prisma.Decimal(legs.rtoFee),
        callcenterFee: new Prisma.Decimal(legs.callcenterFee),
      };
    }

    const cf = await tx.countryFee.findUnique({
      where: { countryId: order.countryId },
      select: { deliveryFee: true, rtoFee: true, callcenterFee: true },
    });
    let deliveryFee = cf?.deliveryFee ?? ZERO;
    let rtoFee = cf?.rtoFee ?? ZERO;
    const callcenterFee = cf?.callcenterFee ?? ZERO;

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
      if (pco?.deliveryFeeOverride != null)
        deliveryFee = pco.deliveryFeeOverride;
      if (pco?.rtoFeeOverride != null) rtoFee = pco.rtoFeeOverride;
    }
    return { deliveryFee, rtoFee, callcenterFee };
  }

  /**
   * The compensating rows that would zero this order's ledger: for every
   * (user, account) with a non-zero net, its negation — `amount` and the frozen
   * `baseAmount` together, so the wallet's sum of this order nets to zero
   * exactly. Shared by Reset (`reason: 'reverse'`) and Refund (`'refund'`).
   */
  private async compensationRows(
    tx: Tx,
    order: ApplyContext,
    reason: 'reverse' | 'refund',
  ): Promise<Prisma.OrderLedgerCreateManyInput[]> {
    // A refund takes back the REVENUE only. Fees were charged for work that was
    // done (the order was shipped and delivered), so the `fees` account is not
    // reversed here. The up-sell / cross-sell fee is the one exception: `refund`
    // posts its own rows to give it back.
    const nets = await tx.orderLedger.groupBy({
      by: ['userId', 'account'],
      where: { orderId: order.id },
      _sum: { amount: true, baseAmount: true },
    });

    return nets
      .filter((n) => n._sum.amount && !n._sum.amount.isZero())
      .filter((n) => reason !== 'refund' || n.account !== 'fees')
      .map((n) => ({
        orderId: order.id,
        epoch: order.epoch,
        userId: n.userId,
        account: n.account,
        amount: n._sum.amount!.negated(),
        baseAmount: (n._sum.baseAmount ?? new D(0)).negated(),
        reason,
      }));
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
  async reverseFinance(tx: Tx, order: ApplyContext): Promise<void> {
    const rows = await this.compensationRows(tx, order, 'reverse');

    if (rows.length > 0) {
      await tx.orderLedger.createMany({ data: rows });
      // Flip this order's current-epoch wallet transaction to 'rejected' and
      // back the money out of whichever card it was sitting in.
      await this.wallet.onReversed(tx, order);
    } else if (await this.wallet.isReferredMerchant(order.merchantId)) {
      // 099 — a referred merchant's delivered order may carry an affiliate
      // commission even when his own ledger nets to nothing. Organic merchants
      // (the rest) never take this branch: it is an in-memory lookup.
      await this.wallet.onReversed(tx, order);
    }

    await tx.order.update({
      where: { id: order.id },
      data: {
        financeSettledAt: null,
        feesTotal: null,
        // Back to the pre-settlement default — the fresh epoch has not been
        // delivered or returned, so no operation fee applies to it yet.
        deliveryFee: new Prisma.Decimal(0),
        rtoFee: new Prisma.Decimal(0),
        callcenterFee: new Prisma.Decimal(0),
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
    await this.traderWallet.onReset(tx, order, actorId);

    await tx.order.update({
      where: { id: order.id },
      data: {
        status: resetTo,
        epoch: { increment: 1 },
        // noAnswerStreak is deliberately NOT reset: it is the lifetime count of
        // no-answer calls, and 9 of them auto-cancels even across resets.
        cancelReasonId: null,
        delayedTo: null,
        confirmedAt: null,
        deliveredAt: null,
        cancelledAt: null,
        returnedAt: null,
        closedAt: null,
        // 095 stage clocks start over with the epoch. A logistic reset lands
        // back in `wfd`, so its warehouse clock restarts NOW; a call-center
        // reset lands in `pending`, where nobody has touched it yet.
        handledAt: resetTo === 'pending' ? null : undefined,
        wfdAt: resetTo === 'wfd' ? new Date() : null,
        shipHandledAt: null,
        dipAt: null,
        paidAt: null,
        // 080/094: the cash is no longer confirmed (or was refunded) — the wallet
        // reversal above already took the money back, this makes the state agree.
        payment: 'unpaid',
        // A logistic order resets back to `wfd`, so it also resets to the first
        // dispatch stage; every other type resets to a call-center status where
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
    // call-center reset to `pending` is not, and the null above already stands.
    await this.refreshProjection(tx, {
      ...order,
      status: resetTo,
      epoch: order.epoch + 1,
    });
  }

  /**
   * "Set as paid": the COD cash for a delivered order has arrived, so settle it
   * NOW — fees out, profit in, one wallet transaction — the same `settleFinance`
   * delivery used to run, just later.
   *
   * The caller has already locked the row and verified it is delivered,
   * finance-managed and unpaid; the flag flip is a conditional UPDATE on exactly
   * that, so two accountants ticking the same order cannot both settle it
   * (the loser sees `false`). The phase claim inside `settleFinance` is the
   * second, independent guard.
   *
   * Rates (country delivery / call-center fee) are resolved at THIS moment, the
   * same way delivery used to resolve them at its moment.
   */
  async markPaid(
    tx: Tx,
    order: ApplyContext,
    actorId: bigint | null,
  ): Promise<boolean> {
    if (!awaitsPayment(order)) return false;
    const flipped = await tx.order.updateMany({
      where: {
        id: order.id,
        epoch: order.epoch,
        status: 'delivered',
        financeManaged: true,
        payment: 'unpaid',
      },
      data: { payment: 'paid', paidAt: new Date() },
    });
    if (flipped.count === 0) return false;

    const paidCtx: ApplyContext = { ...order, payment: 'paid' };
    await this.settleFinance(tx, paidCtx, actorId);
    await this.traderWallet.onPaid(tx, order, actorId);
    // The estimate is spent: the money is real now.
    await this.refreshProjection(tx, paidCtx);
    return true;
  }

  /**
   * REFUND (094): a delivered, PAID order is taken back. Money, status and stock
   * move TOGETHER or not at all — every step runs on the caller's transaction, so
   * a failure anywhere (wallet row, ledger, stock drift) rolls the whole order
   * back to `delivered` + `paid`. There is no half-refunded state to repair.
   *
   *   1. the order flips `delivered/paid → returned/refunded` as ONE conditional
   *      UPDATE — two accountants ticking the same order cannot both refund it
   *      (the loser sees `false`);
   *   2. the ledger gets compensating rows (`reason = 'refund'`); the payout
   *      `wallet_txn` is marked REJECTED and a NEGATIVE `refund` txn carries the
   *      fees that stay charged (see `WalletWriteService.onRefunded`);
   *   3. the goods go back on the shelf (`restoreStock`, reason `return`).
   *
   * FEES STAY. A refund takes back the revenue (COD slashed, Total Orders falls
   * by it) but the fees charged for the delivery were for work that happened, so
   * the `fees` ledger account is NOT reversed: COD 160 / fees 23 → after the
   * refund Total Fees is still 23 and the merchant's position is -23 (-160 once
   * the 137 was withdrawn). EXCEPT the up-sell / cross-sell fee: it priced a sale
   * the refund cancelled, so it goes back to whoever paid it (merchant or
   * agency). No extra RTO fee is added. `financeSettledAt` is
   * KEPT — wallet rows exist, so the order must stay un-archivable.
   *
   * Returns false when the order is not (any more) delivered + paid.
   */
  async refund(
    tx: Tx,
    order: ApplyContext,
    actorId: bigint | null,
  ): Promise<boolean> {
    if (
      order.status !== 'delivered' ||
      !order.financeManaged ||
      order.payment !== 'paid'
    ) {
      return false;
    }
    // Expected refusals first, before a single write (the rest still rides the
    // transaction: any throw below rolls the whole order back).
    await this.wallet.assertRefundable(tx, order);
    const flipped = await tx.order.updateMany({
      where: {
        id: order.id,
        epoch: order.epoch,
        status: 'delivered',
        financeManaged: true,
        payment: 'paid',
      },
      data: { payment: 'refunded', status: 'returned', returnedAt: new Date() },
    });
    if (flipped.count === 0) return false;

    const refunded: ApplyContext = {
      ...order,
      status: 'returned',
      payment: 'refunded',
    };

    const rows = await this.compensationRows(tx, order, 'refund');
    const payerId = await this.payerOf(tx, order);
    // Give the up-sell / cross-sell fee back. The `order_fees` rows go too, so
    // `fees_total` stays their sum and every per-fee list agrees; the ledger
    // keeps the history (settled, then refunded).
    const liftFeeWhere = {
      orderId: order.id,
      epoch: order.epoch,
      feeKey: { in: [...LIFT_FEE_KEYS] },
    };
    const liftFees =
      (await tx.orderFee.aggregate({ where: liftFeeWhere, _sum: { amount: true } }))
        ._sum.amount ?? new D(0);
    const liftFeesBase = toBase(liftFees, order.exchangeRate);
    if (!liftFees.isZero()) {
      rows.push(
        {
          orderId: order.id,
          epoch: order.epoch,
          userId: payerId ?? order.merchantId,
          account: 'fees',
          amount: liftFees,
          baseAmount: liftFeesBase,
          reason: 'refund',
        },
        {
          orderId: order.id,
          epoch: order.epoch,
          userId: null,
          account: 'fees',
          amount: liftFees.negated(),
          baseAmount: liftFeesBase.negated(),
          reason: 'refund',
        },
      );
      await tx.orderFee.deleteMany({ where: liftFeeWhere });
    }
    // Drop-shipping carries its delivery + call-center legs INSIDE
    // `marketer_primary`, which was just reversed whole — so those legs would
    // quietly be handed back. They are fees for work done like any other: post
    // them as explicit `fees` rows so they stay charged.
    // 130 — with a payer the legs were never inside the merchant's primary net:
    // the payer's explicit fees row from settlement (-legs) already stands (fees
    // are not reversed by a refund), so the MERCHANT half of the pair is not
    // posted. The COMPANY half still is — it is what keeps the company's rows
    // identical to a payer-less refund, and (payer -legs, company +legs) nets to 0
    // exactly like the control's (merchant -legs, company +legs).
    if (order.feeProfileId === null) {
      const kept = order.deliveryFee.add(order.callcenterFee);
      if (!kept.isZero()) {
        const base = toBase(kept, order.exchangeRate);
        if (payerId === null) {
          rows.push({
            orderId: order.id,
            epoch: order.epoch,
            userId: order.merchantId,
            account: 'fees',
            amount: kept.negated(),
            baseAmount: base.negated(),
            reason: 'refund',
          });
        }
        rows.push(
          {
            orderId: order.id,
            epoch: order.epoch,
            userId: null,
            account: 'fees',
            amount: kept,
            baseAmount: base,
            reason: 'refund',
          },
        );
      }
    }
    if (rows.length > 0) {
      await tx.orderLedger.createMany({ data: rows });
    }
    // The payout row is rejected and the FEES (all the merchant's `fees` ledger
    // rows for this order, incl. any posted just above) become the refund row.
    const kept = await tx.orderLedger.aggregate({
      where: { orderId: order.id, userId: order.merchantId, account: 'fees' },
      _sum: { amount: true, baseAmount: true },
    });
    await this.wallet.onRefunded(
      tx,
      order,
      kept._sum.baseAmount ?? new D(0),
      kept._sum.amount ?? new D(0),
      actorId,
    );
    if (payerId !== null && !liftFees.isZero()) {
      await this.wallet.onAgencyFeeRefunded(
        tx,
        order,
        payerId,
        liftFeesBase,
        liftFees,
        actorId,
      );
    }

    await tx.order.update({
      where: { id: order.id },
      data: {
        // Revenue is reversed, fees stay charged: keep the fee snapshot
        // (delivery / call-center / RTO, and feesTotal less the up/cross-sell fee
        // just given back) and clear only the profit nets.
        ...(liftFees.isZero() ? {} : { feesTotal: { decrement: liftFees } }),
        marketerPrimaryNet: null,
        marketerLiftNet: null,
        companyLiftNet: null,
      },
    });

    await this.traderWallet.onRefunded(tx, order, actorId);
    await this.restoreStock(tx, refunded, 'return', actorId);
    await this.refreshProjection(tx, refunded);
    return true;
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
  ): Promise<ApplyOutcome> {
    let outcome: ApplyOutcome = EMPTY_OUTCOME;
    const machine = machineType(order.type, phasesOf(order));
    const stockPoint = stockAppliesAt(machine);
    // wfd keeps its original checkpoint but no longer deducts; the deduction
    // happens on entry to dip. `applyStock` is idempotent on stock_applied_at,
    // so an order that already took its units at wfd (before this change) is a
    // no-op at dip.
    if (stockPoint === 'wfd' && order.status === 'wfd') {
      outcome = await this.applyStock(tx, order, actorId, true);
    } else if (stockPoint === 'wfd' && order.status === 'dip') {
      outcome = await this.applyStock(tx, order, actorId);
    } else if (order.status === stockPoint) {
      outcome = await this.applyStock(tx, order, actorId);
    }
    if (order.status === 'returned') {
      await this.restoreStock(tx, order, 'return', actorId);
      outcome = { ...outcome, stockMoved: true };
    }
    if (isBillingPoint(machine, order.status)) {
      await this.settleFinance(tx, order, actorId);
    }
    // Keep card 3 (Estimated Revenue) honest: recompute the projection on entry
    // to confirmed/wfd/dip, clear it on the way out (delivered/returned/
    // cancelled). One call site for the whole status machine.
    await this.refreshProjection(tx, order);
    return outcome;
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Card 3 — the projected payout of an OPEN finance order, in USD
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * What the per-unit up-sell / cross-sell fee WILL be when a drop-shipping
   * order delivers — the dropshipping profile's rate × the units on the order.
   * Nothing is accrued before delivery, so the projection has to estimate it.
   */
  private async projectedUnitFees(
    tx: Tx,
    order: ApplyContext,
    lines: readonly { kind: string; qty: number }[],
  ): Promise<Prisma.Decimal> {
    if (order.feeFree) return new D(0);
    const profileId = await this.unitFeeProfileId(tx, order);
    if (profileId === null) return new D(0);
    const profile = await tx.profileFee.findUnique({
      where: { id: profileId },
      select: { details: true },
    });
    const details = profile?.details as Record<string, Record<string, string>> | null;
    const qtyOf = (kind: string): number =>
      lines.filter((l) => l.kind === kind).reduce((s, l) => s + l.qty, 0);
    let sum = new D(0);
    for (const [key, kind] of [
      ['order.upsell', 'up_sell'],
      ['order.crosssell', 'cross_sell'],
    ] as const) {
      const raw = details?.call_center?.[key];
      if (raw !== undefined) sum = sum.add(new D(raw).mul(qtyOf(kind)));
    }
    return sum;
  }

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
  /** {@link applyFinalPrice} with the order's final price read under the tx. */
  private async withFinalPriceLift<
    T extends { liftTotal: Prisma.Decimal; grandTotal: Prisma.Decimal },
  >(tx: Tx, order: ApplyContext, totals: T): Promise<T> {
    const row = await tx.order.findUnique({
      where: { id: order.id },
      select: { finalTotal: true },
    });
    return applyFinalPrice(totals, order.primaryTotal, row?.finalTotal);
  }

  async refreshProjection(tx: Tx, order: ApplyContext): Promise<void> {
    // A delivered-but-unpaid order is still money we owe the merchant, so it
    // stays on the Estimated card until "Set as paid" moves it to Withdrawn.
    const open =
      order.financeManaged &&
      (order.status === 'confirmed' ||
        order.status === 'wfd' ||
        order.status === 'dip' ||
        awaitsPayment(order));

    if (!open) {
      // Cheap no-op when it was already NULL — avoids a pointless row write on
      // every call-center transition.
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
    const totals = await this.withFinalPriceLift(
      tx,
      order,
      rollUp(lines as LineInput[], order.primaryTotal, order.deductCost),
    );

    // Drop-shipping carries no fee-profile column, so the delivery and
    // call-center legs are resolved live exactly as settlement does it for a
    // DELIVERED outcome (the outcome this projection estimates); every other
    // type already has the snapshot on the row.
    let deliveryFee = order.deliveryFee;
    let callcenterFee = order.callcenterFee;
    const payerId = await this.payerOf(tx, order);
    if (order.feeProfileId === null) {
      const resolved = await this.resolveShipmentFees(tx, order);
      deliveryFee = resolved.deliveryFee;
      callcenterFee = resolved.callcenterFee;
    }
    // 130 — the payer, not the merchant, bears every fee: the merchant's
    // estimate (Estimated Revenue card) carries none of them.
    if (payerId !== null) {
      deliveryFee = new D(0);
      callcenterFee = new D(0);
    }

    const s = settle({
      primaryTotal: order.primaryTotal,
      primaryCostTotal: totals.primaryCostTotal,
      deliveryFee,
      rtoFee: new D(0),
      callcenterFee,
      liftTotal: totals.liftTotal,
      liftCostTotal: totals.liftCostTotal,
      freeGiftCost: totals.freeGiftCost,
    });

    // Profile fees are charged to the merchant at settlement and reduce what
    // lands in his wallet; fold the accrual in so the estimate matches.
    const feesAccrued =
      payerId !== null
        ? new D(0)
        : order.feeProfileId === null
        ? await this.projectedUnitFees(tx, order, lines)
        : ((
            await tx.orderFee.aggregate({
              where: { orderId: order.id, epoch: order.epoch },
              _sum: { amount: true },
            })
          )._sum.amount ?? new D(0));

    // POS Fees are charged at Set as paid, never before — but the Estimated
    // card must already carry them, or it overstates what will land. Same
    // rule as `accruePosFee`, same base (the final price). The merchant pays it
    // even when an agency pays every other fee.
    const posBase =
      posFeeAppliesWhenOpen(order)
        ? await this.posFeeBase(tx, order.id)
        : null;
    const posProjected =
      posBase === null ? new D(0) : posFeeAmount(posBase, posFeePercent());

    const payoutSrc = s.payout.sub(feesAccrued).sub(posProjected);
    await tx.order.update({
      where: { id: order.id },
      data: { projectedPayoutBase: toBase(payoutSrc, order.exchangeRate) },
    });
  }
}
