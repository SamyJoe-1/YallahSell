/**
 * Order mutations: status transitions, Reset, and the call flow.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * EVERY TRANSITION IS AN ATOMIC CONDITIONAL UPDATE
 * ─────────────────────────────────────────────────────────────────────────────
 *
 *     UPDATE orders SET status = ? WHERE id = ? AND status = ? AND epoch = ?
 *
 * `affected_rows = 0` means somebody moved it first, or Reset bumped the epoch
 * under us → 409. There is NO read-then-decide-then-write anywhere in this
 * file. Two agents confirming the same order in the same millisecond is the
 * exact case that otherwise deducts stock twice, and it is not rare in a call
 * centre where a queue is shared.
 *
 * The status guard and the phase guard (`order_phase_applied`) are BOTH needed
 * and neither is redundant: this one stops the transition happening twice, that
 * one stops its side effects happening twice even if a future caller finds
 * another route into them.
 */

import { OrderMoneyRollupService } from './order-money-rollup.service';
import { Injectable, Logger } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { AppException } from '../common/errors/app.exception';
import { ActivityService } from '../activity/activity.service';
import { CacheService } from '../cache/cache.service';
import {
  OrderApplyService,
  type ApplyContext,
  type StockWarning,
} from './order-apply.service';
import { withDeadlockRetry } from '../common/db/retry-transaction';
import {
  agentLocked,
  type AgentLockRow,
  canAdvanceDispatch,
  canGoBackToPending,
  canTransition,
  dispatchStageOnEnter,
  INITIAL_STATUS,
  finalPriceLock,
  NO_ANSWER_STREAK_LIMIT,
  REASON_NO_ANSWER_STREAK,
  type DispatchStage,
  type OrderStatus,
  type OrderType,
} from './order-status';
import { machineType, phasesOf } from './drop-phases';
import { cancelPendingPriceRequests, lockOrder } from './order-lock';
import {
  INSIGHTS_CACHE_NS,
  AGENT_PERF_CACHE_NS,
  OPS_PERF_CACHE_NS,
  ORDER_COUNTS_NS,
  ORDER_LIST_NS,
  noteOrderAssignee,
  REPORTS_CACHE_NS,
  orderCacheKey,
  orderFinKey,
  bumpOrderViews,
} from './orders.cache';
import { WALLET_LIST_NS, walletFeesNs } from '../wallet/wallet.cache';
import { INVOICES_LIST_NS } from '../invoices/invoices.cache';
import { ActorLabelService } from './actor-label.service';
import { OrdersService } from './orders.service';
import { InHouseMerchantsService } from '../settings/in-house-merchants.service';
import { DispatchGateRegistry, type DispatchSource } from './dispatch-gate';
import { NotificationsService } from '../notifications/notifications.service';
import type { StagedNotification } from '../notifications/notifications.types';

type Tx = Prisma.TransactionClient;

/** Columns every mutation needs before it decides anything. */
const CONTEXT_SELECT = {
  id: true,
  epoch: true,
  type: true,
  status: true,
  dispatchStage: true,
  merchantId: true,
  /// Rendered into the notification body at emit time. Captured now, not
  /// resolved on read: the feed must still read correctly after the order is
  /// archived or the client renamed.
  clientName: true,
  /// The confirm checkpoint reads these four — see `transition`.
  clientPhone: true,
  clientAddress: true,
  clientCity: true,
  clientCityId: true,
  clientAreaId: true,
  /// Needed by the notification addressed arm: the assigned agent is one of the
  /// two people an order event is delivered to by name.
  agentId: true,
  stockManaged: true,
  financeManaged: true,
  /// 117. Frozen "deduct product cost" switch — settle() reads it.
  deductCost: true,

  feeFree: true,
  feePayerId: true,
  payment: true,
  feeProfileId: true,
  /// 098. Private drop-shipping profile + its frozen phase switches.
  dropProfileId: true,
  callCenterOn: true,
  logisticOn: true,
  primaryTotal: true,
  /// The confirm checkpoint refuses a zero price — see `transition`.
  grandTotal: true,
  finalTotal: true,
  /// Destination country — keys the delivery / RTO fee lookup at settlement.
  countryId: true,
  /// Snapshot pair. `exchangeRate` (units of local per 1 USD) converts every
  /// ledger row to its frozen `base_amount`; `currencyCode` is stamped onto the
  /// wallet transaction for display. See 031.
  currencyCode: true,
  exchangeRate: true,
  deliveryFee: true,
  rtoFee: true,
  callcenterFee: true,
  liftSplitBp: true,
} satisfies Prisma.OrderSelect;

export interface ContactInput {
  orderId: bigint;
  channel: 'phone' | 'whatsapp' | 'email';
  result: 'answered' | 'no_answer' | 'sent';
  note?: string | null;
  /**
   * WHEN THE CALL HAPPENED, which is not when the row was written.
   *
   * An agent logs this morning's call after lunch, and the timeline the
   * customer experienced is the first of those two. NULL = now. A future date
   * is refused: a call log that runs ahead of the clock breaks every "calls in
   * the last hour" report and is always a mistyped year.
   */
  occurredAt?: Date | null;
}

@Injectable()
export class OrderMutationsService {
  private readonly perOrderLogger = new Logger('OrderBulk');

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly apply: OrderApplyService,
    private readonly activity: ActivityService,
    private readonly cache: CacheService,
    private readonly actorLabels: ActorLabelService,
    private readonly orders: OrdersService,
    private readonly notifications: NotificationsService,
    private readonly gates: DispatchGateRegistry,
    private readonly rollup: OrderMoneyRollupService,
    private readonly inHouse: InHouseMerchantsService,
  ) {}

  // ───────────────────────────────────────────────────────────────────────────

  private async load(tx: Tx, id: bigint) {
    const order = await tx.order.findFirst({
      where: { id, deletedAt: null },
      select: CONTEXT_SELECT,
    });
    if (!order) throw AppException.notFound('Order not found');
    return order;
  }

  /**
   * The conditional update. Returns silently on success, throws 409 otherwise —
   * and the 409 message deliberately does NOT say what the current status is,
   * because by the time the client reads it that may already be stale too. The
   * client refetches; it does not patch its guess.
   */
  private async moveStatus(
    tx: Tx,
    order: {
      id: bigint;
      status: string;
      epoch: number;
      type: string;
      callCenterOn: boolean;
      logisticOn: boolean;
    },
    to: OrderStatus,
    // UNCHECKED, not the checked variant: `cancelReasonId` is a foreign key,
    // and Prisma exposes FK scalars only on the unchecked inputs (the checked
    // ones want `cancelReason: { connect }`, which updateMany cannot express).
    extra: Prisma.OrderUncheckedUpdateManyInput = {},
  ): Promise<void> {
    // 095 stage clocks, stamped HERE because every status edge goes through
    // this one method (transition, auto-advance on a logged call, back-to-
    // pending). Back-to-pending restarts every clock, like confirmed_at.
    const now = new Date();
    const from = order.status as OrderStatus;
    const clocks: Prisma.OrderUncheckedUpdateManyInput =
      to === 'pending'
        ? { handledAt: null, wfdAt: null, shipHandledAt: null, dipAt: null, paidAt: null }
        : {
            ...(from === 'pending' ? { handledAt: now } : {}),
            ...(to === 'wfd' ? { wfdAt: now } : {}),
            ...(to === 'dip' ? { dipAt: now } : {}),
          };
    const affected = await tx.order.updateMany({
      where: {
        id: order.id,
        status: from,
        epoch: order.epoch,
      },
      data: { status: to, ...clocks, ...extra },
    });
    if (affected.count === 0) {
      throw AppException.conflict(
        'This order changed while you were working on it. Reload and try again.',
      );
    }
    // Leaving `wfd` is the first logistics move unless a dispatch-stage advance
    // already was — only-if-NULL, so it cannot be one combined update.
    if (from === 'wfd') await this.stampShipHandled(tx, order.id, now);
    // The price just locked: a request still waiting could never be approved.
    const machine = machineType(order.type as OrderType, phasesOf(order));
    if (finalPriceLock(machine, to, false)) {
      await cancelPendingPriceRequests(
        tx,
        order.id,
        `the order moved to ${to === 'dip' ? 'DIP' : to}`,
      );
    }
  }

  /**
   * City + area must be set before a COLD SALES order is confirmed or sent to
   * WFD.
   * The area is only demanded when the city HAS active areas (idx_areas_city),
   * otherwise a city without an area list would block its orders forever.
   */
  private async assertPlace(
    tx: Tx,
    order: { clientCityId: bigint | null; clientAreaId: bigint | null },
    verb: string,
  ): Promise<void> {
    const missing: string[] = [];
    if (!order.clientCityId) {
      missing.push('city');
    } else if (!order.clientAreaId) {
      const hasAreas = await tx.area.findFirst({
        where: { cityId: order.clientCityId, active: true, deletedAt: null },
        select: { id: true },
      });
      if (hasAreas) missing.push('area');
    }
    if (missing.length > 0) {
      throw AppException.validation(
        `Cannot ${verb} — set the ${missing.join(' and ')} first`,
        { field: missing[0], missing, rule: 'place_required' },
      );
    }
  }

  /** 095 — first logistics move after `wfd`. Idempotent (only fills NULL). */
  private async stampShipHandled(tx: Tx, id: bigint, at: Date): Promise<void> {
    await tx.order.updateMany({
      where: { id, shipHandledAt: null },
      data: { shipHandledAt: at },
    });
  }

  /**
   * Post-write cache invalidation for ONE order.
   *
   * Always `del`s the single-order doc (60s TTL otherwise). The queue LIST is
   * left to its own 30s window — a version bump there would cost more than it
   * saves (see the cache policy note on the Order model).
   *
   * `countsMoved` — pass `true` when the write changed the order's `status`, so
   * the status-strip namespace is bumped and the cards rebuild on the next read
   * instead of after their 5m TTL. Dispatch-stage and operator changes leave it
   * `false`: they do not move the order between status buckets.
   */
  private async invalidate(id: bigint, countsMoved = false): Promise<void> {
    // EVERY order write ends here, so this is the one place the money rollup
    // hears about status / agent / total changes. Fire-and-forget (see
    // OrderMoneyRollupService); a failure never fails the write.
    this.rollup.touch([id]);

    // Every operation below is independent, so they run TOGETHER: one round-trip
    // of latency instead of ~ten in a row (measured: a status move cost about
    // twice as much when they were awaited one by one).
    const ops: Array<Promise<unknown>> = [
      this.cache.del(orderCacheKey(id), orderFinKey(id)),
      // The queue rows show more than the status - agent, calls, totals, client -
      // so EVERY write orphans the cached list AND the status counts (both filter
      // on those fields), not only the ones that move a status bucket.
      bumpOrderViews(this.cache),
      // Operation Performance: dispatch advances and assignments move it too.
      this.cache.bumpVersion(OPS_PERF_CACHE_NS),
    ];
    if (countsMoved) {
      ops.push(
        // A status move can post (or reverse) ledger fees for the merchant
        // WITHOUT moving his wallet balance (Payment OFF), which is all the
        // lifetime figures used to listen to. Raise his fees signal so Total Fees
        // and Available Balance rebuild.
        this.bumpOwnerFees(id),
        // A status move can settle or reverse the order's finance, writing wallet
        // transactions + roll-ups inside the order's own transaction, which the
        // Wallets table, the Invoices table and the balance cards must hear about.
        this.cache.bumpVersion(WALLET_LIST_NS),
        this.cache.bumpVersion(INVOICES_LIST_NS),
        // ...and it changes what every cached report sums. One INCR each, no
        // wildcard scan (see orders.cache.ts).
        this.cache.bumpVersion(REPORTS_CACHE_NS),
        this.cache.bumpVersion(INSIGHTS_CACHE_NS),
        this.cache.bumpVersion(AGENT_PERF_CACHE_NS),
      );
    }
    await Promise.all(ops);
  }

  /**
   * Stock moved on an order edge. The admin product / SKU lists (`admincount`)
   * and the order product picker (`sellcfg`) both show stock and are cached in
   * namespaces no order write used to touch, so they kept the old figure until
   * a TTL ran out. Best-effort: never fail a committed status move over it.
   */
  private async bumpStockViews(): Promise<void> {
    try {
      await Promise.all([
        this.cache.bumpVersion('admincount'),
        this.cache.bumpVersion('sellcfg'),
      ]);
    } catch {
      /* never fail the write over a cache signal */
    }
  }

  /** Best-effort: the rollup version and the TTL remain the backstop. */
  private async bumpOwnerFees(id: bigint): Promise<void> {
    try {
      const owner = await this.db.order.findUnique({
        where: { id },
        select: { merchantId: true },
      });
      if (owner) await this.cache.bumpVersion(walletFeesNs(owner.merchantId));
    } catch {
      /* never fail the write over a cache signal */
    }
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Status
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Advance the order one legal edge.
   *
   * `cancelReasonId` is REQUIRED when moving to `cancelled` — the database says
   * so too (`ck_orders_cancel_reason`), but catching it here turns a raw
   * constraint violation into a field-level validation error the form can show.
   */
  async transition(
    id: bigint,
    to: OrderStatus,
    actorId: bigint,
    cancelReasonId?: number | null,
    delayedTo?: Date | null,
    source: DispatchSource = 'manual',
    // Bulk callers invalidate ONCE for the whole batch (`invalidateMany`)
    // instead of ~9 Redis round-trips per order.
    deferInvalidate = false,
  ): Promise<StockWarning[]> {
    // ▲ CARRIER GATE (QS). While armed, WFD → DIP first makes the carrier accept
    // the parcel; a refusal stops the move here, before anything local changes.
    // Stock leaves the shelf on THIS edge, so the
    // order and its parcel exist together or not at all.
    const dipGate = to === 'dip' ? await this.gates.active() : null;
    let carrierInvolved = false;
    if (dipGate) {
      try {
        carrierInvolved = (await dipGate.before(id, actorId, source)).involved;
      } catch (e) {
        await dipGate.record(
          id,
          actorId,
          source,
          false,
          e instanceof Error ? e.message : String(e),
        );
        throw e;
      }
    }
    const actorLabel = await this.actorLabels.labelFor(actorId);
    // Filled inside the transaction, announced after it commits. Nothing may be
    // pushed to a browser while the transaction that caused it can still roll
    // back — see NotificationsService's two-phase emit.
    let staged: StagedNotification[] = [];
    // Non-fatal: "it worked, and SKU X is down to 4". Surfaced beside the
    // success, never as an error.
    let warnings: StockWarning[] = [];
    // Set when this move really took units off / put them back on the shelf.
    let stockMoved = false;
    // Cold sales = orders of the in-house accounts. Cache-first, read before
    // the transaction so no lock is held while asking; only the two gated edges.
    const coldMerchantIds =
      to === 'confirmed' || to === 'wfd' ? await this.inHouse.ids() : [];

    // ▲ RETRIED ON LOCK CONFLICTS ONLY. Entering `wfd` locks the order row and
    // every SKU in the basket; two of those interleaving is a transient
    // deadlock that costs nothing to redo, and an operator should never see it.
    // A business rejection (out of stock, 409, already applied) is NOT retried
    // — see withDeadlockRetry.
    try {
      await withDeadlockRetry(
        () =>
          this.db.$transaction(async (tx) => {
            // Re-read inside every attempt. A retry that reused state from the
            // rolled-back attempt would decide against a world that no longer
            // exists.
            staged = [];
            warnings = [];
            // Before the first read, so an edit that just committed is seen.
            await lockOrder(tx, id);
            const order = await this.load(tx, id);
            const type = order.type as OrderType;
            const from = order.status as OrderStatus;

            // 098: the WORKFLOW follows the order's frozen phase switches. For
            // every order without a private profile both are on and
            // `machineType` returns `type` unchanged.
            if (!canTransition(machineType(type, phasesOf(order)), from, to)) {
              throw AppException.validation(
                `An order cannot move from ${from} to ${to}`,
                // Lets the bulk caller tell "not a legal edge" (report as SKIPPED)
                // apart from "legal but refused" (out of stock, 409 — FAILED)
                // without string-matching the message.
                { rule: 'illegal_transition' },
              );
            }
            // ▲ CONFIRM CHECKPOINT. An order cannot be confirmed without a way to
          // reach and deliver to the customer: phone, country, city, address.
          // Every field missing is named at once, not one failed click each.
          if (to === 'confirmed') {
            const blank = (v: string | null | undefined): boolean =>
              !v || v.trim() === '';
            const missing: string[] = [];
            if (blank(order.clientPhone)) missing.push('phone');
            if (!order.countryId) missing.push('country');
            if (!order.clientCityId && blank(order.clientCity))
              missing.push('city');
            if (blank(order.clientAddress)) missing.push('address');
            if (missing.length > 0) {
              throw AppException.validation(
                `Cannot confirm — missing: ${missing.join(', ')}`,
                { field: missing[0], missing },
              );
            }
            // ▲ A ZERO-PRICE ORDER IS NEVER CONFIRMED. What the customer pays is
            // the agreed final total when one was set, else the grand total
            // (primary + up-sell + cross-sell lines). Zero or less means nobody
            // priced the basket — refuse rather than ship it free.
            const payable = order.finalTotal ?? order.grandTotal;
            if (!payable || payable.lessThanOrEqualTo(0)) {
              throw AppException.validation(
                'Cannot confirm — the order price is 0. Set the order price first.',
                { field: 'price', rule: 'zero_price' },
              );
            }
          }
          // ▲ PLACE CHECKPOINT (COLD SALES ONLY, confirmed AND wfd). A real city
          // from the list and, when that city has areas, one of them. Free-text cities (unmatched
          // imports) do not count: nobody can route them. WFD re-checks because
          // orders confirmed before this rule existed can still reach it.
          if (coldMerchantIds.includes(order.merchantId)) {
            await this.assertPlace(
              tx,
              order,
              to === 'confirmed' ? 'confirm' : 'move to WFD',
            );
          }
          if (to === 'cancelled' && !cancelReasonId) {
              throw AppException.validation(
                'A cancellation reason is required',
                {
                  field: 'cancelReasonId',
                },
              );
            }
            if (to === 'delayed') {
              if (!delayedTo) {
                throw AppException.validation('A call-back date is required', {
                  field: 'delayedTo',
                });
              }
              // `delayedTo` is a DATE (no time component) — compare at day
              // granularity so "today" is accepted but yesterday (or earlier)
              // is not, regardless of what time it is right now.
              const todayUtcMidnight = new Date();
              todayUtcMidnight.setUTCHours(0, 0, 0, 0);
              if (new Date(delayedTo).getTime() < todayUtcMidnight.getTime()) {
                throw AppException.validation(
                  'The call-back date cannot be in the past',
                  { field: 'delayedTo' },
                );
              }
            }

            const now = new Date();
            await this.moveStatus(tx, order, to, {
              ...(to === 'cancelled' ? { cancelReasonId } : {}),
              ...(to === 'confirmed' ? { confirmedAt: now } : {}),
              // Set ONLY on entry to `delayed`. Cleared in the SAME update the
              // order leaves it in (mirrors how `dispatchStage` is cleared on
              // the way out of `wfd` below) — a stale call-back date must not
              // survive the confirm/cancel/no-answer that resolves it.
              ...(to === 'delayed' ? { delayedTo } : {}),
              ...(from === 'delayed' ? { delayedTo: null } : {}),
              // Dedicated milestone columns (028) — filterable without also pinning
              // the status. Mirror `confirmedAt`; `closedAt` still covers all three
              // terminal kinds for the badge on the view page.
              ...(to === 'delivered' ? { deliveredAt: now } : {}),
              ...(to === 'cancelled' ? { cancelledAt: now } : {}),
              ...(to === 'returned' ? { returnedAt: now } : {}),
              ...(to === 'delivered' || to === 'returned' || to === 'cancelled'
                ? { closedAt: now }
                : {}),
              // ENTERING `wfd` starts the dispatch sub-stage — `label_created` for a
              // logistic order, null for every other type. Needed since 032: a
              // logistic order is born at `pending` now and reaches `wfd` through
              // THIS edge, where before it was stamped at creation.
              ...(to === 'wfd'
                ? { dispatchStage: dispatchStageOnEnter(type, 'wfd') }
                : {}),
              // Leaving `wfd` (only `dip` or `cancelled` lead out of it) ends the
              // dispatch sub-stage in the SAME update — a stray non-null stage on a
              // `dip` row is exactly what ck_orders_dispatch_stage rejects.
              ...(from === 'wfd' ? { dispatchStage: null } : {}),
            });

            // Side effects run against the NEW status, so the apply service can ask
            // "is this my stock point / billing point" without being told.
            const ctx: ApplyContext = { ...order, type, status: to };

            // ▲ FEES MUST BE ACCRUED BEFORE onStatusEntered.
            //
            // `settleFinance` (called inside `onStatusEntered` at the billing
            // point) sums order_fees for the current epoch and posts that total
            // to the ledger. Any fee accrued AFTER it runs is invisible to the
            // settlement — feesTotal ends up wrong, the ledger misses the
            // charge, and the wallet reflects nothing. Accruing first is safe:
            // uq_fees_event makes each key idempotent, and a failed transition
            // rolls back the whole transaction including any fee row that was
            // written, so a rejected move charges nothing.
            if (to === 'confirmed')
              await this.apply.accrueFee(tx, ctx, 'order.confirmed');
            if (to === 'delivered')
              await this.apply.accrueFee(tx, ctx, 'order.delivered');
            if (to === 'returned')
              await this.apply.accrueFee(tx, ctx, 'order.returned');
            // Fulfilment: charge at the terminal outcome so order types that
            // skip `wfd` are never missed. Exactly one of delivered/returned per
            // epoch, so this still bills once.
            if (to === 'delivered' || to === 'returned')
              await this.apply.accrueFee(tx, ctx, 'order.fulfilled');
            // Unpacking a returned parcel — the return leg only.
            if (to === 'returned')
              await this.apply.accrueFee(tx, ctx, 'order.rto_unpacking');
            // Per order handling: once at any terminal status.
            if (to === 'cancelled' || to === 'delivered' || to === 'returned')
              await this.apply.accrueFee(tx, ctx, 'order.handling');
            // Per confirmed order: fires at confirmed AND at delivered (for
            // order types that skip confirmed). uq_fees_event deduplicates.
            if (to === 'delivered')
              await this.apply.accrueFee(tx, ctx, 'order.confirmed');
            // Up-sell and cross-sell: per UNIT, not per DB row — and ONLY at the
            // order's billing point: `delivered` for orders that ship, but
            // `confirmed` for a call-center machine, which never reaches
            // delivered (its sale IS the confirmation). An order cancelled in
            // processing / after wfd moved no units, so it owes nothing here.
            // (Contrast order.confirmed / order.handling, which bill on reaching
            // that status regardless of later cancel.)
            if (
              to === 'delivered' ||
              (to === 'confirmed' &&
                machineType(type, phasesOf(order)) === 'call_center')
            ) {
              const items = await tx.orderItem.findMany({
                where: { orderId: order.id },
                select: { kind: true, qty: true },
              });
              const upsellQty = items
                .filter((i) => i.kind === 'up_sell')
                .reduce((s, i) => s + i.qty, 0);
              const crosssellQty = items
                .filter((i) => i.kind === 'cross_sell')
                .reduce((s, i) => s + i.qty, 0);
              if (upsellQty > 0)
                await this.apply.accrueUnitFee(
                  tx,
                  ctx,
                  'order.upsell',
                  upsellQty,
                );
              if (crosssellQty > 0)
                await this.apply.accrueUnitFee(
                  tx,
                  ctx,
                  'order.crosssell',
                  crosssellQty,
                );
            }

            // NOW settle: stock gate + settleFinance see the complete fee set.
            // Carries any low-stock alerts the decrement crossed a band on.
            const outcome = await this.apply.onStatusEntered(tx, ctx, actorId);
            staged = outcome.staged;
            warnings = outcome.warnings;
            stockMoved = outcome.stockMoved === true;

            // The reason is stored by TEXT so the status-history popup can show it
            // later even after a reset clears `cancel_reason_id` on the order.
            const cancelReasonText =
              to === 'cancelled' && cancelReasonId
                ? ((
                    await tx.reason.findUnique({
                      where: { id: cancelReasonId },
                      select: { content: true },
                    })
                  )?.content ?? null)
                : null;
            this.activity.record({
              action: 'order.status_changed',
              entityType: 'order',
              entityId: order.id,
              entityLabel: String(order.id),
              summary: `Order ${order.id}: ${from} → ${to}`,
              diff: {
                status: [from, to],
                ...(cancelReasonText ? { cancelReason: [null, cancelReasonText] } : {}),
              },
              actorId,
              actorLabel,
            });

            // TWO status edges notify, not ten. `confirmed` is the point the order
            // becomes real — stock is committed and the marketer is owed — and
            // `delivered` is the point it is done and paid. The seven states in
            // between are internal queue positions that nobody outside the operation
            // is waiting on, and firing on each would make the panel a status log
            // instead of a list of things that need attention.
            if (to === 'confirmed' || to === 'delivered') {
              staged.push(
                await this.notifications.stage(tx, {
                  type:
                    to === 'confirmed' ? 'order.confirmed' : 'order.delivered',
                  entityType: 'order',
                  entityId: order.id,
                  // The addressed arm: the merchant whose order this is and the agent
                  // working it. Everyone else reaches it through `orders.viewAll`, so
                  // an agent NOT assigned to this order never sees it — which is the
                  // rule orders.service.ts already enforces on the list, now holding
                  // for the feed without a second copy of the predicate.
                  targets: [order.merchantId, order.agentId],
                  title:
                    to === 'confirmed'
                      ? `Order ${order.id} confirmed`
                      : `Order ${order.id} delivered`,
                  // No dedicated notifications page — single truncated line. The
                  // title already says "confirmed"/"delivered", so the body's job is
                  // just to name WHOSE order this is; the old suffixes ("the parcel
                  // reached the customer") repeated the title's meaning in extra
                  // words that pushed the client's name toward the clip point.
                  body:
                    to === 'confirmed'
                      ? `${order.clientName} · items reserved`
                      : `${order.clientName} · delivered`,
                  data: {
                    orderId: order.id.toString(),
                    from,
                    to,
                  },
                  actorId,
                  actorLabel,
                }),
              );
            }
          }),
        'order.transition',
      );
    } catch (e) {
      if (dipGate && carrierInvolved) {
        await dipGate.record(
          id,
          actorId,
          source,
          false,
          e instanceof Error ? e.message : String(e),
        );
      }
      throw e;
    }
    if (dipGate && carrierInvolved) {
      await dipGate.record(id, actorId, source, true, null);
    }

    // After commit. Both halves — the status notification and any stock-band
    // alert its decrement triggered — go out together.
    this.notifications.publish(staged);
    if (!deferInvalidate) await this.invalidate(id, true); // status moved
    // Stock changed: the admin product lists and the order picker show it, and
    // they are versioned on their own namespaces (not the order ones above).
    if (stockMoved) await this.bumpStockViews();
    return warnings;
  }

  /**
   * `invalidate(id, true)` for a whole batch: the same keys and namespaces, but
   * each shared namespace is bumped ONCE (not once per order) and the per-order
   * docs go in a single DEL. A 100-order bulk move used to fire ~900 Redis calls
   * on the event loop that also serves every other request.
   */
  private async invalidateMany(
    ids: bigint[],
    countsMoved = true,
  ): Promise<void> {
    if (ids.length === 0) return;
    this.rollup.touch(ids);
    const keys = ids.flatMap((i) => [orderCacheKey(i), orderFinKey(i)]);
    let merchants: bigint[] = [];
    if (countsMoved) try {
      const rows = await this.db.order.findMany({
        where: { id: { in: ids } },
        select: { merchantId: true },
        distinct: ['merchantId'],
      });
      merchants = rows.map((r) => r.merchantId);
    } catch {
      /* never fail the write over a cache signal */
    }
    await Promise.all([
      this.cache.del(...keys),
      bumpOrderViews(this.cache),
      this.cache.bumpVersion(OPS_PERF_CACHE_NS),
      ...(countsMoved
        ? [
            ...merchants.map((m) => this.cache.bumpVersion(walletFeesNs(m))),
            this.cache.bumpVersion(WALLET_LIST_NS),
            this.cache.bumpVersion(INVOICES_LIST_NS),
            this.cache.bumpVersion(REPORTS_CACHE_NS),
            this.cache.bumpVersion(INSIGHTS_CACHE_NS),
            this.cache.bumpVersion(AGENT_PERF_CACHE_NS),
          ]
        : []),
    ]);
  }

  /**
   * Move a SELECTION of orders to one chosen target status.
   *
   * ─────────────────────────────────────────────────────────────────────────────
   * IT IS `transition()` IN A LOOP, AND THAT IS THE POINT
   * ─────────────────────────────────────────────────────────────────────────────
   * Every order goes through the exact same per-order path the single-order page
   * calls — same legality check, same stock gate into `wfd`, same fee accrual at
   * the billing points, same activity row, same notifications, same cache
   * invalidation. There is deliberately NO bulk `UPDATE` fast-path and NO outer
   * transaction: the stock deduction on `→ wfd` takes row locks on every SKU in
   * each basket and MUST resolve per order (two orders on the last unit is the
   * canonical race), and wrapping 200 of those in one transaction would hold
   * that many locks across the Orders hot path and turn one bad order into a
   * rollback of all 200.
   *
   * PARTIAL SUCCESS IS THE CONTRACT:
   *   moved   — the transition ran.
   *   skipped — the target is not a legal edge from this order's status/type.
   *             Reported, not an error; the selection is always mixed.
   *   failed  — legal, but refused (out of stock, a concurrent change). The
   *             user-safe reason rides in `message`.
   *
   * CONCURRENCY: a small fixed pool, not a serial loop and not `Promise.all`.
   * Serial makes a 200-order call a visible wait; unbounded fan-out stampedes
   * MySQL and the SKU locks. Each `transition()` opens its own transaction and
   * carries its own `withDeadlockRetry`, so pool members are independent and a
   * lock race between two of them is retried, not surfaced.
   */
  async bulkTransition(
    orderIds: bigint[],
    to: OrderStatus,
    actorId: bigint,
    cancelReasonId?: number | null,
    delayedTo?: Date | null,
    source: DispatchSource = 'bulk',
  ): Promise<{
    moved: number;
    skipped: number;
    failed: number;
    outcomes: Array<{
      orderId: string;
      kind: 'moved' | 'skipped' | 'failed';
      message: string | null;
    }>;
    stockWarnings: StockWarning[];
  }> {
    // De-dupe while preserving submit order — the report reads back in the
    // order the operator ticked.
    const ids = [...new Set(orderIds.map((id) => id.toString()))].map((s) =>
      BigInt(s),
    );

    // One existence check up front: the outcome list is keyed by order id, and
    // asking `transition()` to also return one would widen a hot single-order
    // path for a batch-only need. An id absent here was deleted or never
    // existed — recorded as failed, never silently dropped.
    const rows = await this.db.order.findMany({
      where: { id: { in: ids }, deletedAt: null },
      select: { id: true },
    });
    const existing = new Set(rows.map((r) => r.id.toString()));

    type Outcome = {
      orderId: string;
      kind: 'moved' | 'skipped' | 'failed';
      message: string | null;
    };
    const outcomes: Outcome[] = new Array(ids.length);
    // De-duplicated across the whole batch: 40 orders of the same SKU crossing
    // the critical band should say "BLU-M is down to 3" once, not 40 times.
    const warnByKey = new Map<string, StockWarning>();

    // Carrier pre-flight for the whole batch: one stock balance across the
    // selection, one parcel per order. An order it refuses never reaches
    // `transition` — it is reported failed with the carrier's own words.
    const dipGate = to === 'dip' ? await this.gates.active() : null;
    const refused = dipGate
      ? await dipGate.prepare(
          ids.filter((i) => existing.has(i.toString())),
          actorId,
          source,
        )
      : new Map<string, string>();

    // Small pool: leaves DB connections free for every other request while the
    // batch runs (a pool-wide hold is what made the app look offline).
    const POOL = 3;
    const movedIds: bigint[] = [];
    const t0 = Date.now();
    let slowest = 0;
    let cursor = 0;
    const worker = async (): Promise<void> => {
      for (;;) {
        const i = cursor++;
        if (i >= ids.length) return;
        const id = ids[i];
        const key = id.toString();

        if (!existing.has(key)) {
          outcomes[i] = {
            orderId: key,
            kind: 'failed',
            message: 'Order not found.',
          };
          continue;
        }

        const refusal = refused.get(key);
        if (refusal) {
          outcomes[i] = { orderId: key, kind: 'failed', message: refusal };
          continue;
        }

        const tOrder = Date.now();
        try {
          const warnings = await this.transition(
            id,
            to,
            actorId,
            cancelReasonId ?? null,
            delayedTo ?? null,
            source,
            true,
          );
          slowest = Math.max(slowest, Date.now() - tOrder);
          movedIds.push(id);
          for (const w of warnings) warnByKey.set(w.skuId.toString(), w);
          outcomes[i] = { orderId: key, kind: 'moved', message: null };
        } catch (e) {
          if (e instanceof AppException) {
            const illegal = e.details?.['rule'] === 'illegal_transition';
            outcomes[i] = {
              orderId: key,
              kind: illegal ? 'skipped' : 'failed',
              message: e.message,
            };
          } else {
            // Never leak an internal — mirror the envelope the GraphQL layer
            // would have produced. The real error is already logged upstream.
            outcomes[i] = {
              orderId: key,
              kind: 'failed',
              message: 'Something went wrong. Please try again.',
            };
          }
        }
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(POOL, ids.length) }, worker),
    );
    const tInv = Date.now();
    await this.invalidateMany(movedIds);
    // Checkpoint (debug ladder step 2): where does a bulk move spend its time?
    console.log(
      `[bulkTransition] to=${to} n=${ids.length} moved=${movedIds.length} ` +
        `loop=${tInv - t0}ms slowestOrder=${slowest}ms invalidate=${Date.now() - tInv}ms`,
    );

    const moved = outcomes.filter((o) => o.kind === 'moved').length;
    const skipped = outcomes.filter((o) => o.kind === 'skipped').length;
    const failed = outcomes.filter((o) => o.kind === 'failed').length;

    return {
      moved,
      skipped,
      failed,
      outcomes,
      stockWarnings: [...warnByKey.values()],
    };
  }

  /**
   * "Back to Pending" — a call-center correction for a mis-click.
   *
   * Deliberately NOT a way out of logistics. Once an order has shipped, the
   * only thing that may move it backwards is Reset, because Reset unwinds the
   * stock and the money on the way. A back-button that skipped that would leave
   * units deducted for an order sitting in `pending` with an open items editor
   * — the precise hole this whole design exists to close.
   */
  async backToPending(id: bigint, actorId: bigint): Promise<void> {
    const actorLabel = await this.actorLabels.labelFor(actorId);
    await this.db.$transaction(async (tx) => {
      const order = await this.load(tx, id);
      const type = order.type as OrderType;
      const from = order.status as OrderStatus;

      if (!canGoBackToPending(machineType(type, phasesOf(order)), from)) {
        throw AppException.validation(
          'Back to Pending is only available while the order is with the call centre. Use Reset instead.',
        );
      }

      await this.moveStatus(tx, order, 'pending', {
        cancelReasonId: null,
        delayedTo: null,
        confirmedAt: null,
        deliveredAt: null,
        cancelledAt: null,
        returnedAt: null,
        closedAt: null,
      });

      this.activity.record({
        action: 'order.status_changed',
        entityType: 'order',
        entityId: order.id,
        entityLabel: String(order.id),
        summary: `Order ${order.id} sent back to pending from ${from}`,
        diff: { status: [from, 'pending'] },
        actorId,
        actorLabel,
      });
    });

    await this.invalidate(id, true); // status moved
  }

  /**
   * Move a `logistic` order's dispatch sub-stage forward one step
   * (label_created → preparing → ready) while it sits in `wfd`.
   *
   * This is NOT a status transition. It moves no stock, settles no money, and
   * touches no ledger — `order_phase_applied` is not consulted. It is a
   * warehouse progress marker, and the only reason it is guarded like a real
   * transition is concurrency: two operators clicking "Preparing" on the same
   * parcel in the same second must not both think they moved it.
   *
   *   UPDATE orders SET dispatch_stage = ?
   *    WHERE id = ? AND status = 'wfd' AND epoch = ? AND dispatch_stage = ?
   *
   * `affected = 0` → somebody moved it, it left `wfd`, or Reset bumped the
   * epoch under us → 409, refetch. Same shape as `moveStatus`.
   */
  async advanceDispatchStage(
    id: bigint,
    to: DispatchStage,
    actorId: bigint,
  ): Promise<void> {
    const actorLabel = await this.actorLabels.labelFor(actorId);
    await this.db.$transaction(async (tx) => {
      const order = await this.load(tx, id);
      const from: DispatchStage | null = order.dispatchStage ?? null;

      if (!canAdvanceDispatch(order.type, order.status, from, to)) {
        throw AppException.validation(
          `Dispatch stage cannot move from ${from ?? 'none'} to ${to}`,
        );
      }

      const affected = await tx.order.updateMany({
        where: {
          id: order.id,
          status: 'wfd',
          epoch: order.epoch,
          dispatchStage: from,
        },
        data: { dispatchStage: to },
      });
      if (affected.count === 0) {
        throw AppException.conflict(
          'This order changed while you were working on it. Reload and try again.',
        );
      }
      await this.stampShipHandled(tx, order.id, new Date());

      // Kafka: same sink as every status change. `activity.v1`, at-least-once,
      // direct-write fallback — nothing about a dispatch move is special.
      this.activity.record({
        action: 'order.dispatch_changed',
        entityType: 'order',
        entityId: order.id,
        entityLabel: String(order.id),
        summary: `Order ${order.id}: dispatch ${from ?? 'none'} → ${to}`,
        diff: { dispatchStage: [from, to] },
        actorId,
        actorLabel,
      });
    });

    await this.invalidate(id);
  }

  /**
   * Reset: unwind everything, whatever state the order is in, and start over.
   *
   * Available from ANY status including terminal ones — that is the point of
   * it. Safety comes from the ledger replay inside OrderApplyService, not from
   * restricting when the button appears.
   */
  async reset(id: bigint, actorId: bigint): Promise<void> {
    const actorLabel = await this.actorLabels.labelFor(actorId);
    await this.db.$transaction(async (tx) => {
      const order = await this.load(tx, id);
      const type = order.type as OrderType;
      const from = order.status as OrderStatus;
      const to = INITIAL_STATUS[type];

      const ctx: ApplyContext = { ...order, type, status: from };
      await this.apply.reset(tx, ctx, to, actorId);

      this.activity.record({
        action: 'order.reset',
        entityType: 'order',
        entityId: order.id,
        entityLabel: String(order.id),
        summary: `Order ${order.id} reset from ${from} — stock and money unwound, epoch ${order.epoch} → ${order.epoch + 1}`,
        diff: {
          status: [from, to],
          epoch: [order.epoch, order.epoch + 1],
        },
        actorId,
        actorLabel,
      });
    });

    await this.invalidate(id, true); // status moved
    await this.bumpStockViews(); // reset unwinds the order's stock
  }

  /**
   * Run `fn` over `ids` on a small fixed pool and collect one outcome per id,
   * in submit order. Same shape and same reasoning as `bulkTransition`: each
   * order opens its OWN transaction (a bad order must not roll back 199 good
   * ones, and wrapping them in one would hold that many row locks), and
   * concurrency is bounded so a 200-order call neither serialises into a
   * visible wait nor stampedes MySQL.
   *
   * `fn` returns `null` for success or a user-safe reason for a SKIP; it
   * throws for a FAILURE. An `AppException`'s message is user-safe by
   * construction; anything else is reported generically (never leak internals).
   */
  private async runPerOrder(
    orderIds: bigint[],
    fn: (id: bigint) => Promise<string | null>,
  ): Promise<{
    moved: number;
    skipped: number;
    failed: number;
    outcomes: Array<{
      orderId: string;
      kind: 'moved' | 'skipped' | 'failed';
      message: string | null;
    }>;
    stockWarnings: StockWarning[];
  }> {
    const ids = [...new Set(orderIds.map((id) => id.toString()))].map((s) =>
      BigInt(s),
    );
    const rows = await this.db.order.findMany({
      where: { id: { in: ids }, deletedAt: null },
      select: { id: true },
    });
    const existing = new Set(rows.map((r) => r.id.toString()));

    type Outcome = {
      orderId: string;
      kind: 'moved' | 'skipped' | 'failed';
      message: string | null;
    };
    const outcomes: Outcome[] = new Array(ids.length);
    let cursor = 0;
    const worker = async (): Promise<void> => {
      for (;;) {
        const i = cursor++;
        if (i >= ids.length) return;
        const key = ids[i].toString();
        if (!existing.has(key)) {
          outcomes[i] = { orderId: key, kind: 'failed', message: 'Order not found.' };
          continue;
        }
        try {
          const skip = await fn(ids[i]);
          outcomes[i] = skip
            ? { orderId: key, kind: 'skipped', message: skip }
            : { orderId: key, kind: 'moved', message: null };
        } catch (e) {
          // The client only ever sees the generic line below, so the REAL cause
          // must reach the application log or it is lost for good.
          if (!(e instanceof AppException)) {
            this.perOrderLogger.error(
              `bulk action failed for order #${key}: ${
                e instanceof Error ? (e.stack ?? e.message) : String(e)
              }`,
            );
          }
          outcomes[i] = {
            orderId: key,
            kind: 'failed',
            message:
              e instanceof AppException
                ? e.message
                : 'Something went wrong. Please try again.',
          };
        }
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(3, ids.length) }, worker),
    );

    return {
      moved: outcomes.filter((o) => o.kind === 'moved').length,
      skipped: outcomes.filter((o) => o.kind === 'skipped').length,
      failed: outcomes.filter((o) => o.kind === 'failed').length,
      outcomes,
      stockWarnings: [],
    };
  }

  /**
   * "Set as paid", BULK ONLY (owner: "no single order to do it"). For each
   * delivered, finance-managed, unpaid order: flip `payment` to paid and settle —
   * fees out, profit in — in ONE transaction, via the same `settleFinance`
   * delivery used to run.
   *
   * Anything else in the selection (not delivered, Payment off, already paid)
   * is SKIPPED with a reason, not failed: a ticked selection is always mixed.
   * Row-locked per order so a concurrent Reset / second accountant can only
   * make this order a skip, never a double settlement.
   */
  async bulkMarkPaid(orderIds: bigint[], actorId: bigint) {
    const actorLabel = await this.actorLabels.labelFor(actorId);
    const touched: bigint[] = [];
    const res = await this.runPerOrder(orderIds, async (id) => {
      let skip: string | null = null;
      await withDeadlockRetry(() =>
        this.db.$transaction(async (tx) => {
          skip = null;
          await tx.$queryRaw`SELECT id FROM orders WHERE id = ${id} FOR UPDATE`;
          const order = await this.load(tx, id);
          const ctx: ApplyContext = {
            ...order,
            type: order.type as OrderType,
            status: order.status as OrderStatus,
          };
          if (ctx.status !== 'delivered') {
            skip = 'Only delivered orders can be set as paid.';
            return;
          }
          if (!ctx.financeManaged) {
            skip = 'Payment is off for this order — nothing to release.';
            return;
          }
          if (ctx.payment === 'refunded') {
            skip = 'Already refunded.';
            return;
          }
          if (ctx.payment === 'paid') {
            skip = 'Already paid.';
            return;
          }
          if (!(await this.apply.markPaid(tx, ctx, actorId))) {
            skip = 'This order changed while you were working on it.';
            return;
          }
        }),
        `bulkMarkPaid #${id}`,
      );
      if (skip === null) {
        // Money moved, so the audit row is written DIRECT and awaited, after the
        // commit — not through the buffered/Kafka path. That path is
        // fire-and-forget: if the activity consumer stops draining, events are
        // accepted by the broker and never reach `activity_log`, and nothing
        // falls back (prod, 2026-10-26: Set as paid settled orders, zero rows).
        // Same rule as `recordCritical`'s other callers; after the commit so a
        // deadlock-retried or rolled-back attempt can never leave a false row.
        await this.activity.recordCritical({
          action: 'order.paid',
          entityType: 'order',
          entityId: id,
          entityLabel: String(id),
          summary: `Order ${id} set as paid — profit and fees released to the wallet`,
          diff: { payment: ['unpaid', 'paid'] },
          actorId,
          actorLabel,
        });
        touched.push(id);
      }
      return skip;
    });
    await this.invalidateMany(touched);
    return res;
  }

  /**
   * "Refund", BULK ONLY (same rule as Set as paid). For each delivered order
   * whose payment is `paid`: ONE transaction flips it to `returned` + `refunded`,
   * posts the negative `refund` wallet transaction mirroring the payout, and puts
   * the stock back — all or nothing (see `OrderApplyService.refund`).
   *
   * Anything else in the selection is SKIPPED with a reason, never failed: not
   * delivered, not paid (unpaid / Payment off) or already refunded. Row-locked
   * per order so a concurrent Reset / second accountant can only turn this order
   * into a skip, never a double refund.
   */
  async bulkRefund(orderIds: bigint[], actorId: bigint) {
    const actorLabel = await this.actorLabels.labelFor(actorId);
    const touched: bigint[] = [];
    const res = await this.runPerOrder(orderIds, async (id) => {
      let skip: string | null = null;
      await withDeadlockRetry(
        () =>
          this.db.$transaction(async (tx) => {
            skip = null;
            await tx.$queryRaw`SELECT id FROM orders WHERE id = ${id} FOR UPDATE`;
            const order = await this.load(tx, id);
            const ctx: ApplyContext = {
              ...order,
              type: order.type as OrderType,
              status: order.status as OrderStatus,
            };
            if (ctx.payment === 'refunded') {
              skip = 'Already refunded.';
              return;
            }
            if (ctx.status !== 'delivered') {
              skip = 'Only delivered orders can be refunded.';
              return;
            }
            if (!ctx.financeManaged || ctx.payment !== 'paid') {
              skip = 'Only paid orders can be refunded — this one is not paid.';
              return;
            }
            if (!(await this.apply.refund(tx, ctx, actorId))) {
              skip = 'This order changed while you were working on it.';
              return;
            }
          }),
        `bulkRefund #${id}`,
      );
      if (skip === null) {
        // Money moved — audit row written direct and awaited, after the commit
        // (same reasoning as bulkMarkPaid).
        await this.activity.recordCritical({
          action: 'order.refunded',
          entityType: 'order',
          entityId: id,
          entityLabel: String(id),
          summary: `Order ${id} refunded — payout reversed in the wallet, stock returned`,
          diff: {
            payment: ['paid', 'refunded'],
            status: ['delivered', 'returned'],
          },
          actorId,
          actorLabel,
        });
        touched.push(id);
      }
      return skip;
    });
    await this.invalidateMany(touched);
    return res;
  }

  /**
   * Reset a selection. It is `reset()` in a loop for the same reason
   * `bulkTransition` is `transition()` in a loop: the stock + money unwind
   * takes row locks per order and must resolve per order. Reset is legal from
   * every status, so nothing here is ever "skipped" — an order either unwinds
   * or fails with its reason.
   */
  async bulkReset(orderIds: bigint[], actorId: bigint) {
    return this.runPerOrder(orderIds, async (id) => {
      await withDeadlockRetry(() => this.reset(id, actorId), `bulkReset #${id}`);
      return null;
    });
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Assignment
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Set (or clear) the OPERATOR of a batch of orders — `orders.agent_id`.
   *
   * From Confirmed on, an agent already set is locked (`agentLocked`): those
   * orders are skipped and the rest go through. The rows are locked while
   * deciding, so an order confirmed at the same moment, or two people setting
   * the first agent together, cannot slip past the rule.
   *
   * Returns how many orders were written; the caller reads the gap as skipped.
   *
   * Gated at the resolver on `orders.viewAll` (assigning work is a supervisory
   * act), which is why this does not re-scope the id set.
   */
  async assign(
    actorId: bigint,
    orderIds: bigint[],
    agentId: bigint | null,
  ): Promise<number> {
    if (agentId !== null && !(await this.orders.isAssignableAgent(agentId))) {
      throw AppException.validation(
        'That user is not an operations agent and cannot own orders.',
      );
    }

    const actorLabel = await this.actorLabels.labelFor(actorId);
    const targetLabel =
      agentId === null ? null : await this.actorLabels.labelFor(agentId);

    const ids = await withDeadlockRetry(
      () =>
        this.db.$transaction(async (tx) => {
          const rows = await tx.$queryRaw<Array<AgentLockRow & { id: bigint }>>`
            SELECT id, status, agent_id, confirmed_at, wfd_at FROM orders
             WHERE id IN (${Prisma.join(orderIds)}) AND deleted_at IS NULL
             ORDER BY id FOR UPDATE`;
          const open = rows.filter((o) => !agentLocked(o)).map((o) => o.id);
          if (open.length > 0) {
            await tx.order.updateMany({
              where: { id: { in: open } },
              // `assigned_at` tracks `agent_id`: stamped now when an operator is
              // set, cleared with the operator when it is removed (027). The
              // queue's Agent column reads it as the date under the name.
              data: {
                agentId,
                assignedAt: agentId === null ? null : new Date(),
              },
            });
          }
          return open;
        }),
      'assign',
    );
    if (ids.length === 0) return 0;

    // Each touched order's document carries `agentId`, so drop them all; the
    // queue's own 30s window covers the list side (see `invalidate`).
    await this.invalidateMany(ids, false);
    // Assignment moves `agent_id` and `assigned_at` — both are Reports filter
    // dimensions (agent filter, ASSIGNED date-type), so orphan the reports too.
    void noteOrderAssignee(this.cache, agentId);
    void this.cache.bumpVersion(REPORTS_CACHE_NS);
    void this.cache.bumpVersion(INSIGHTS_CACHE_NS);
    void this.cache.bumpVersion(AGENT_PERF_CACHE_NS);

    // One timeline entry per order — an agent opening one order must see "you
    // were assigned this" on its own history, not a batch summary filed
    // against a sibling.
    for (const id of ids) {
      this.activity.record({
        action: 'order.assigned',
        entityType: 'order',
        entityId: id,
        entityLabel: id.toString(),
        summary:
          agentId === null
            ? 'Operator cleared'
            : `Assigned to ${targetLabel ?? `user ${agentId}`}`,
        diff: { agentId: [null, agentId === null ? null : agentId.toString()] },
        actorId,
        actorLabel,
      });
    }

    return ids.length;
  }

  /**
   * Hide orders from the Merchants Orders pages (`orders.hidden`, 151).
   *
   * One idempotent UPDATE; a repeat changes nothing. Raw SQL so `updated_at`
   * stays put: Prisma would move it, and lists and the public API filter on it.
   * Cache: only the queue pages and their cards read the flag, so only those two
   * namespaces are bumped.
   */
  async hide(orderIds: bigint[], actorId: bigint): Promise<number> {
    const targets = await this.db.order.findMany({
      where: { id: { in: orderIds }, deletedAt: null, hidden: false },
      select: { id: true },
    });
    if (!targets.length) return 0;
    const ids = targets.map((o) => o.id);
    const affected = await this.db.$executeRaw`
      UPDATE orders SET hidden = 1, updated_at = updated_at
       WHERE id IN (${Prisma.join(ids)}) AND hidden = 0`;
    await bumpOrderViews(this.cache);

    const actorLabel = await this.actorLabels.labelFor(actorId);
    for (const id of ids) {
      this.activity.record({
        action: 'order.hidden',
        entityType: 'order',
        entityId: id,
        entityLabel: id.toString(),
        summary: 'Hidden from Merchants Orders',
        diff: { hidden: [false, true] },
        actorId,
        actorLabel,
      });
    }
    return affected;
  }

  // ───────────────────────────────────────────────────────────────────────────
  // The call flow
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Log a contact attempt and let it move the order by itself.
   *
   * The status only moves from pending / processing / no_answer — a call
   * logged on any other status never changes it.
   *
   *   pending|no_answer + answered → processing (Confirm stays MANUAL)
   *   pending + sent               → no_answer (streak untouched)
   *   pending|processing + no_answer → no_answer
   *   pending|processing|no_answer + 9th miss → cancelled (reason 56)
   *   any other status   → status untouched; only the streak/attempt counters
   *                        move.
   *
   * `answered` still zeroes the streak and `no_answer` still increments it
   * regardless of status — the counters track the calls, not the queue.
   *
   * The contact row, the counters and the status move are ONE transaction. Split
   * them and a crash between leaves a streak that disagrees with its own log —
   * and the streak is what auto-cancels a customer's order.
   */
  async logContact(input: ContactInput, actorId: bigint): Promise<void> {
    const actorLabel = await this.actorLabels.labelFor(actorId);
    let contactStaged: StagedNotification[] = [];
    // Set inside the tx when the logged call auto-advances the order out of
    // `pending`; drives the status-strip bump below.
    let statusMoved = false;

    await this.db.$transaction(async (tx) => {
      const order = await this.load(tx, input.orderId);
      const type = order.type as OrderType;
      const from = order.status as OrderStatus;

      const current = await tx.order.findUniqueOrThrow({
        where: { id: order.id },
        select: { noAnswerStreak: true, callAttempts: true },
      });

      const nowMs = Date.now();
      let occurredAt = input.occurredAt ?? new Date(nowMs);
      // Clock-skew tolerance, not a validation window: agents' PCs drift by
      // minutes, and the picker works in whole minutes. A time slightly ahead of
      // the server is clamped to the server's now; only a genuinely future time
      // (agent picked a later hour/day) is refused.
      const FUTURE_TOLERANCE_MS = 5 * 60_000;
      if (occurredAt.getTime() > nowMs + FUTURE_TOLERANCE_MS) {
        throw AppException.validation('A call cannot be logged in the future');
      }
      if (occurredAt.getTime() > nowMs) occurredAt = new Date(nowMs);

      await tx.orderContact.create({
        data: {
          orderId: order.id,
          epoch: order.epoch,
          channel: input.channel,
          result: input.result,
          note: input.note ?? null,
          occurredAt,
          agentId: actorId,
        },
      });

      let streak = current.noAnswerStreak;
      let next: OrderStatus | null = null;
      let cancelReasonId: number | null = null;

      // The no-answer run is tracked whatever the status — it is a fact about
      // the calls, not about where the order sits.
      // TOTAL misses over the order's whole life (every epoch, never zeroed by
      // an answered call or a reset back to pending) — counted from the log,
      // which already holds this call, so old orders self-heal too.
      if (input.result === 'no_answer') {
        const total = await tx.orderContact.count({
          where: { orderId: order.id, result: 'no_answer' },
        });
        streak = Math.min(255, total); // column is TINYINT UNSIGNED
      }

      // STATUS IS ONLY EVER MOVED OUT OF `pending`. A call logged on an order
      // that has already left the call-center queue (processing, no_answer,
      // confirmed, cancelled, …) records the contact and the streak and
      // nothing else — it is not this call's job to drag a moved order back.
      // `pending` and `processing` are interchangeable sources for a miss, and
      // `pending` and `no_answer` for a reached customer.
      if (input.result === 'answered') {
        if (from === 'pending' || from === 'no_answer') next = 'processing';
      } else if (input.result === 'sent') {
        // A sent WhatsApp/email proves nobody picked up: it is a no-answer for
        // the status, but not a miss for the streak (no auto-cancel from it).
        if (from === 'pending') next = 'no_answer';
      } else if (input.result === 'no_answer') {
        if (
          from === 'pending' ||
          from === 'processing' ||
          from === 'no_answer'
        ) {
          if (streak >= NO_ANSWER_STREAK_LIMIT) {
            next = 'cancelled';
            cancelReasonId = REASON_NO_ANSWER_STREAK;
          } else if (from !== 'no_answer') {
            next = 'no_answer';
          }
        }
      }

      await tx.order.update({
        where: { id: order.id },
        data: {
          noAnswerStreak: streak,
          callAttempts: { increment: 1 },
        },
      });

      // The billable event is the CONTACT — charged per event, every time.
      // `phone` maps to the stable fee key `contact.call` (named after the
      // event, not the channel). `accruePerEventFee` accumulates additively:
      // twelve calls → one fee row holding 12× the per-call rate.
      const ctx: ApplyContext = { ...order, type, status: from };
      const contactFeeKey =
        input.channel === 'phone' ? 'contact.call' : `contact.${input.channel}`;
      await this.apply.accruePerEventFee(tx, ctx, contactFeeKey);

      if (next && canTransition(machineType(type, phasesOf(order)), from, next)) {
        statusMoved = true;
        await this.moveStatus(tx, order, next, {
          ...(cancelReasonId
            ? { cancelReasonId, cancelledAt: new Date(), closedAt: new Date() }
            : {}),
        });
        // The auto-advance is a status movement like any other — without this
        // row the status history never showed pending → no_answer / processing.
        this.activity.record({
          action: 'order.status_changed',
          entityType: 'order',
          entityId: order.id,
          entityLabel: String(order.id),
          summary: `Order ${order.id}: ${from} → ${next}`,
          diff: {
            status: [from, next],
            ...(cancelReasonId
              ? {
                  cancelReason: [
                    null,
                    (
                      await tx.reason.findUnique({
                        where: { id: cancelReasonId },
                        select: { content: true },
                      })
                    )?.content ?? null,
                  ],
                }
              : {}),
          },
          actorId,
          actorLabel,
        });
        const entered: ApplyContext = { ...ctx, status: next };
        // No status this path can reach is a stock point today, so this is
        // normally empty — but it is collected and published rather than
        // dropped, because "the auto-advance can never move stock" is a fact
        // about the current status machine, not an invariant of this code.
        contactStaged = (await this.apply.onStatusEntered(tx, entered, actorId))
          .staged;
      }

      this.activity.record({
        action: 'order.contacted',
        entityType: 'order',
        entityId: order.id,
        entityLabel: String(order.id),
        summary:
          `${input.channel} — ${input.result}` +
          (statusMoved && next ? ` (order moved to ${next})` : ''),
        // Structured, alongside the prose summary: `channel` and `result`
        // (both NULL → value, never a real "before") let the timeline render
        // "Made [WhatsApp] call with status [Answered]" as two colour-coded
        // pills instead of parsing them back out of the sentence — the same
        // reason status_changed carries `diff: { status: [from, to] }`.
        diff: { channel: [null, input.channel], result: [null, input.result] },
        actorId,
        actorLabel,
      });
    });

    this.notifications.publish(contactStaged);
    await this.invalidate(input.orderId, statusMoved);
    /**
     * Insights counts the CONTACT itself — the calls card, the answer rate, the
     * leaderboard and the call-load grid all move on a logged call even when
     * the order never leaves `pending` and `invalidate` therefore bumps
     * nothing. Reports displays none of those, which is exactly why this is a
     * separate namespace: one INCR here would otherwise throw away every
     * cached money report on every phone call.
     */
    void this.cache.bumpVersion(INSIGHTS_CACHE_NS);
    void this.cache.bumpVersion(AGENT_PERF_CACHE_NS);
  }
}
