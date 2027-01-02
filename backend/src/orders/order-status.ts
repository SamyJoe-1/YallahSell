/**
 * The order status machine: two phases, four types, one table of legal edges.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE MACHINE
 * ─────────────────────────────────────────────────────────────────────────────
 *
 *   CALL CENTRE            pending ──► processing ──► confirmed ──┐
 *                             │            │                     │
 *                             │            ├──► no_answer ───────┤
 *                             │            ├──► duplicated       │
 *                             │            └──► cancelled        │
 *                             └──► no_answer ──► cancelled       │
 *                                                                ▼
 *   LOGISTICS              pending ─────────────────► wfd ──► dip ──► delivered
 *                        (logistic only)               │        └───► returned
 *                                                      └──► cancelled
 *
 * Which phases an order walks is decided by its `type`, ONCE, at creation:
 *
 *   drop_shipping   both        stock ON  finance ON   (forced, no profile)
 *   call_center     call centre stock OFF finance OFF  (ends at confirmed)
 *   logistic        logistics   from the fee profile
 *   full_operation  both        from the fee profile
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY `logistic` ALSO STARTS AT `pending`
 * ─────────────────────────────────────────────────────────────────────────────
 * It used to be BORN at `wfd`, and that made the one rule this file exists to
 * express unstatable: STOCK LEAVES THE SHELF ON THE WAY INTO `wfd`, and a
 * status an order is born in has no "way in" to hang a check on. A logistic
 * order therefore had no gate at all — it could not be refused for being out of
 * stock, because there was no transition to refuse.
 *
 * Giving it a `pending` of its own restores the edge. `pending → wfd` is now
 * the SAME gate as `confirmed → wfd`, so all three stock-bearing types deduct
 * at exactly one place and an import creating 2,000 rows at `pending` moves
 * nothing, whatever its type.
 *
 * `pending` is therefore PHASE-NEUTRAL — it is the intake state every type
 * begins in, not a call-center state — which is why `statusAllowedForType`
 * treats it the way it treats `cancelled`.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY A TABLE AND NOT A PILE OF `if`s
 * ─────────────────────────────────────────────────────────────────────────────
 * Every question the rest of the module asks — may this edge be taken, is the
 * items editor open, is this the billing point, does stock move here — is a
 * lookup against the constants below. The service NEVER re-derives them. The
 * database enforces the same pairing independently through
 * `ck_orders_status_type`, so a bug here is caught rather than persisted.
 *
 * This file is PURE. No Prisma, no injection, no I/O — so the whole machine is
 * unit-testable without a database, which is the only way anyone will actually
 * test the reset path.
 */

export const ORDER_TYPES = [
  'drop_shipping',
  'call_center',
  'logistic',
  'full_operation',
] as const;
export type OrderType = (typeof ORDER_TYPES)[number];

export const ORDER_STATUSES = [
  'pending',
  'processing',
  'no_answer',
  'duplicated',
  'cancelled',
  'confirmed',
  'wfd',
  'dip',
  'delivered',
  'returned',
  'delayed',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** Which half of the business owns a status. */
export type Phase = 'call_center' | 'logistic';

export const STATUS_PHASE: Record<OrderStatus, Phase> = {
  pending: 'call_center',
  processing: 'call_center',
  no_answer: 'call_center',
  duplicated: 'call_center',
  cancelled: 'call_center',
  confirmed: 'call_center',
  wfd: 'logistic',
  dip: 'logistic',
  delivered: 'logistic',
  returned: 'logistic',
  // `delayed` is a pure clone of `processing` in every derived table on this
  // file — same phase, same editability, same permission. It is a call-center
  // parking state ("call back on this date"), never a logistics one.
  delayed: 'call_center',
};

/** Which phases each type walks, in order. */
export const TYPE_PHASES: Record<OrderType, readonly Phase[]> = {
  drop_shipping: ['call_center', 'logistic'],
  call_center: ['call_center'],
  logistic: ['logistic'],
  full_operation: ['call_center', 'logistic'],
};

/**
 * Where an order of each type BEGINS — and, just as importantly, where Reset
 * puts it back.
 *
 * ALL FOUR START AT `pending` (032). A logistic order used to be born at `wfd`,
 * which is the status its stock leaves in — so it had no gate. Reset lands it
 * back here too, which means a reset logistic order must walk `pending → wfd`
 * again and pass the stock check again, exactly like a fresh one.
 */
export const INITIAL_STATUS: Record<OrderType, OrderStatus> = {
  drop_shipping: 'pending',
  call_center: 'pending',
  logistic: 'pending',
  full_operation: 'pending',
};

/**
 * Legal edges, before type is considered. `confirmed → wfd` is the handoff
 * between the two phases and is filtered out below for types that stop at the
 * call centre.
 */
const EDGES: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ['processing', 'no_answer', 'duplicated', 'cancelled'],
  // `delayed` is reachable ONLY from `processing` — an agent working the order
  // decides it needs a scheduled call-back. Its own outgoing edges below are a
  // DELIBERATE, EXACT mirror of processing's — not the narrower legacy set —
  // so a delayed order can be rescued or killed exactly like a processing one.
  processing: ['no_answer', 'duplicated', 'cancelled', 'confirmed', 'delayed'],
  no_answer: ['processing', 'cancelled', 'confirmed'],
  duplicated: [],
  cancelled: [],
  confirmed: ['wfd'],
  wfd: ['dip', 'cancelled'],
  dip: ['delivered', 'returned'],
  delivered: [],
  returned: [],
  delayed: ['no_answer', 'duplicated', 'cancelled', 'confirmed'],
};

/**
 * Statuses from which nothing advances. Reset still works on them — that is the
 * whole point of Reset — but no forward edge exists.
 */
export const TERMINAL: ReadonlySet<OrderStatus> = new Set([
  'duplicated',
  'cancelled',
  'delivered',
  'returned',
]);

/**
 * Per-type edge overrides, for the one case the phase filter cannot express.
 *
 * `pending → wfd` must be legal for `logistic` and ILLEGAL for everything else:
 * a drop-shipping order reaching `wfd` without passing the call centre would
 * ship goods nobody confirmed. The phase filter cannot say that — `wfd` is in
 * drop-shipping's phases, so it would let the edge through — so the exception
 * is stated here, in one place, rather than as a condition inside the filter
 * where it would read as a special case of a general rule it is not.
 */
const TYPE_EDGES: Partial<
  Record<OrderType, Partial<Record<OrderStatus, readonly OrderStatus[]>>>
> = {
  logistic: {
    // No call centre to walk. Straight to dispatch, or dead.
    pending: ['wfd', 'cancelled'],
  },
};

/** Is this status reachable by an order of this type at all? */
export function statusAllowedForType(
  type: OrderType,
  status: OrderStatus,
): boolean {
  // `cancelled` is reachable in either phase: an order can die on the doorstep
  // as easily as on the phone, and a logistic order with no exit but delivery
  // would strand every bad row in `wfd` forever.
  //
  // `pending` is reachable for the same reason it is every type's
  // INITIAL_STATUS — it is the intake state, not a call-center state. Filtering
  // it by phase would make a logistic order unable to exist in the status it is
  // created in.
  if (status === 'cancelled' || status === 'pending') return true;
  return TYPE_PHASES[type].includes(STATUS_PHASE[status]);
}

/**
 * The forward edges available from `status` for an order of `type`.
 *
 * A call-center-only order stops at `confirmed`: there is no logistics phase to
 * hand it to, and `confirmed` is its billing point.
 */
export function nextStatuses(
  type: OrderType,
  status: OrderStatus,
): readonly OrderStatus[] {
  const override = TYPE_EDGES[type]?.[status];
  if (override) return override;
  return EDGES[status].filter((s) => statusAllowedForType(type, s));
}

export function canTransition(
  type: OrderType,
  from: OrderStatus,
  to: OrderStatus,
): boolean {
  return nextStatuses(type, from).includes(to);
}

/**
 * The items editor is open ONLY in the three states before anything has been
 * committed.
 *
 * `no_answer` belongs with the other two and not with the locked states: it is
 * where an order sits between call attempts, nothing has moved, and the agent
 * who finally reaches the customer edits the basket on that same call. Locking
 * it would have forced a Reset — which unwinds ledgers — to fix a typo on an
 * order that never committed anything. Past that point the lines are the basis of a stock movement and a
 * profit figure, and editing them is how you generate inventory out of nothing.
 *
 * Note this is a function of STATUS, not of `stockAppliedAt` — a
 * `stock_managed = false` order still locks at confirmation, because its lines
 * are equally the basis of the money.
 */
export function itemsEditable(status: OrderStatus): boolean {
  return (
    status === 'pending' ||
    status === 'processing' ||
    status === 'no_answer' ||
    // Delayed is a processing order parked for a call-back — nothing has been
    // committed yet, so the basket stays open exactly as it would if the
    // order had simply stayed in `processing`.
    status === 'delayed'
  );
}

/** The COD is sent to QS once and has no update call, so it can never change after. */
const AT_QS_LOCK =
  'This order already has a QS parcel — its products and prices can no longer change';

/**
 * Why the PRODUCTS (and the order total) can no longer change, or null.
 *
 * On top of `itemsEditable`, a CONFIRMED order that still has to ship stays
 * open: no stock has left yet and no money is settled. A call-center-only order
 * locks there, because confirmed is its billing point.
 *
 * `atQs` outlives a Reset: QS keeps ONE parcel per order and reuses it, so an
 * edit would leave the driver collecting the old amount.
 */
export function basketLock(
  machine: OrderType,
  status: OrderStatus,
  atQs: boolean,
): string | null {
  const open =
    itemsEditable(status) ||
    (status === 'confirmed' && machine !== 'call_center');
  if (!open) {
    return 'The products of this order are locked. Reset the order first.';
  }
  return atQs ? AT_QS_LOCK : null;
}

/** Why the FINAL price can no longer change, or null while it still can. */
export function finalPriceLock(
  machine: OrderType,
  status: OrderStatus,
  atQs: boolean,
): string | null {
  if (TERMINAL.has(status)) {
    return 'This order is closed — its final price can no longer change';
  }
  if (status === 'dip') {
    return 'This order is in DIP — its final price can no longer change';
  }
  if (status === 'confirmed' && machine === 'call_center') {
    return 'This order is confirmed — its final price can no longer change';
  }
  return atQs ? AT_QS_LOCK : null;
}

/** What `agentLocked` decides on, as read from the row. */
export interface AgentLockRow {
  status: OrderStatus;
  agent_id: bigint | null;
  confirmed_at: Date | null;
  wfd_at: Date | null;
}

const AGENT_LOCK_STATUSES: ReadonlySet<OrderStatus> = new Set([
  'confirmed',
  'wfd',
  'dip',
  'delivered',
  'returned',
]);

/**
 * From Confirmed on, the agent who holds the order keeps it: no change, no
 * unassign. An order that got there with NO agent can still be given one, once.
 * A cancelled order counts when it had passed Confirmed (or WFD, for a logistic
 * order, which has no Confirmed). Going back to pending reopens it.
 */
export function agentLocked(o: AgentLockRow): boolean {
  if (o.agent_id === null) return false;
  return (
    AGENT_LOCK_STATUSES.has(o.status) ||
    (o.status === 'cancelled' && (o.confirmed_at ?? o.wfd_at) !== null)
  );
}

/**
 * "Back to Pending" is a call-center correction and must not be a way to walk
 * an order backwards out of logistics — that would unwind a shipment with a
 * button that never touched the stock ledger. Reset is the tool for that, and
 * it does the unwinding properly.
 */
export function canGoBackToPending(
  type: OrderType,
  status: OrderStatus,
): boolean {
  return (
    STATUS_PHASE[status] === 'call_center' &&
    status !== 'pending' &&
    TYPE_PHASES[type].includes('call_center')
  );
}

/**
 * Where stock leaves the shelf: `wfd`, for every type that handles goods (032).
 *
 *   drop_shipping / full_operation — on `confirmed → wfd`
 *   logistic                       — on `pending → wfd`
 *   call_center                    — never. It handles no goods.
 *
 * ONE STATUS, ONE GATE, DELIBERATELY. It used to be `confirmed` for two types
 * and `wfd` for the third, which meant the check that refuses an out-of-stock
 * order lived in two places and did not exist at all for the type that was born
 * past it. Now every unit that ever leaves the shelf leaves it crossing this
 * single edge, so "was this order's stock taken?" has one answer and one
 * enforcement point.
 *
 * THE COST, STATED: nothing is reserved at `confirmed`. Two drop-shipping
 * orders can both be confirmed against the last unit, and the second one is
 * refused when it tries to move to `wfd`. That is the owner's ruling — a
 * confirmation is a customer saying yes, not a claim on inventory.
 *
 * Returned to the shelf ONLY at `returned`, and never at any earlier status:
 * through `wfd` and `dip` the units are genuinely gone.
 */
export function stockAppliesAt(type: OrderType): OrderStatus | null {
  return type === 'call_center' ? null : 'wfd';
}

/**
 * The billing point: where the work is finished and money may move.
 *
 *   call_center                        confirmed OR cancelled — the call centre
 *                                      did its job either way, and the fee
 *                                      profile prices both outcomes.
 *   logistic / full_operation          delivered OR returned.
 *   drop_shipping                      delivered OR returned. A returned
 *                                      drop-shipping order earns nobody a
 *                                      PROFIT, but it still incurs the RTO fee
 *                                      (the shipment back), so settlement must
 *                                      run to charge it — see
 *                                      OrderApplyService.settleFinance, where
 *                                      `earns = status !== 'returned'`
 *                                      suppresses the profit rows and leaves
 *                                      only the fee.
 */
export function isBillingPoint(type: OrderType, status: OrderStatus): boolean {
  switch (type) {
    case 'call_center':
      return status === 'confirmed' || status === 'cancelled';
    case 'drop_shipping':
    case 'logistic':
    case 'full_operation':
      return status === 'delivered' || status === 'returned';
  }
}

/**
 * Consecutive unanswered attempts before the order gives up on itself.
 * Nine, per the owner. Enforced in the contact service, not by a CHECK: a tenth
 * row must still be recordable if someone rings a cancelled order back.
 */
export const NO_ANSWER_STREAK_LIMIT = 9;

/**
 * `reasons`.`id` of "No Answer After Multiple Attempts" — what the auto-cancel
 * at the streak limit writes. A real row, not a magic string, so the cancelled
 * order groups with every manual no-answer cancellation in the same report.
 */
export const REASON_NO_ANSWER_STREAK = 56;

/**
 * Presentation only. The logistics phase reads differently to a merchant who
 * never sees a call centre, so `wfd`/`dip` get friendlier labels — but ONLY as
 * i18n keys, resolved in the frontend. No second enum, no column, no branch in
 * any query. `status.{type}.{code}` falls back to `status.{code}`.
 */
export const STATUS_LABEL_KEY = (
  type: OrderType,
  status: OrderStatus,
): string =>
  type === 'logistic' ? `status.logistic.${status}` : `status.${status}`;

/** Permission required to take a given edge. */
export function transitionPermission(to: OrderStatus): string {
  if (to === 'cancelled') return 'orders.status.cancel';
  return 'orders.status.advance';
}

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * DISPATCH SUB-STAGE — a label UNDER `wfd`, for `logistic`-type orders only.
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * This is NOT a status. It is absent from EDGES, it is never a billing point,
 * it never moves a unit of stock, `settle()` never sees it, and the database
 * refuses to store it on any row that is not a `logistic` order sitting in
 * `wfd` (`ck_orders_dispatch_stage`). Its ONLY jobs:
 *
 *   - tell a logistics operator, at a glance, which brand-new `wfd` orders
 *     nobody has touched yet (`label_created`) from the ones already being
 *     worked (`preparing` / `ready`) — the exact thing a single `wfd` state
 *     could not express;
 *   - carry that distinction into the queue as a real column, so the split is
 *     one indexed predicate and not an aggregate.
 *
 * A `logistic` order is BORN at status `wfd` + stage `label_created`. Every
 * OTHER type reaches `wfd` from `confirmed` — the call centre already did the
 * work — so it lands with NO stage and `dispatchStage` stays null for it
 * forever. The `wfd → dip` edge (the parcel physically moving) clears the
 * stage; `dip` already reads "In Transit".
 *
 * Forward-only, one step at a time. Walking it backwards is Reset's job, and
 * Reset drops it back to `label_created` with everything else it unwinds.
 */
export const DISPATCH_STAGES = ['label_created', 'preparing', 'ready'] as const;
export type DispatchStage = (typeof DISPATCH_STAGES)[number];

const DISPATCH_EDGES: Record<DispatchStage, readonly DispatchStage[]> = {
  label_created: ['preparing'],
  preparing: ['ready'],
  ready: [],
};

/** True only for a `logistic` order in `wfd` — the one place a stage exists. */
export function dispatchStageApplies(
  type: OrderType,
  status: OrderStatus,
): boolean {
  return type === 'logistic' && status === 'wfd';
}

/**
 * The stage an order takes when it ENTERS `wfd` — at creation, and again after
 * a Reset. Null wherever a stage does not apply, which keeps every caller from
 * having to special-case the three non-logistic types.
 */
export function dispatchStageOnEnter(
  type: OrderType,
  status: OrderStatus,
): DispatchStage | null {
  return dispatchStageApplies(type, status) ? 'label_created' : null;
}

/** Legal forward stages from here. Empty when no stage applies or none remain. */
export function nextDispatchStages(
  type: OrderType,
  status: OrderStatus,
  stage: DispatchStage | null,
): readonly DispatchStage[] {
  if (!dispatchStageApplies(type, status) || stage === null) return [];
  return DISPATCH_EDGES[stage];
}

export function canAdvanceDispatch(
  type: OrderType,
  status: OrderStatus,
  from: DispatchStage | null,
  to: DispatchStage,
): boolean {
  return from !== null && nextDispatchStages(type, status, from).includes(to);
}

/**
 * Presentation key, same contract as STATUS_LABEL_KEY: the client resolves it,
 * the server never ships a label. Always the logistics reading — this stage
 * only ever exists on a `logistic` order.
 */
export const DISPATCH_STAGE_LABEL_KEY = (stage: DispatchStage): string =>
  `status.dispatch.${stage}`;

/**
 * Union of the single `type` filter and the multi-select `types` filter, as a
 * sorted, de-duplicated list (stable for cache keys). `undefined` = no type
 * constraint.
 */
export function mergeOrderTypes(
  type?: OrderType | null,
  types?: readonly OrderType[] | null,
): OrderType[] | undefined {
  const set = new Set<OrderType>(types ?? []);
  if (type) set.add(type);
  return set.size > 0 ? [...set].sort() : undefined;
}

/** Queue filters that can be turned into exclusions (`OrderListFilter.exclude`). */
export const ORDER_EXCLUDE_KEYS = [
  'search',
  'status',
  'finished',
  'type',
  'country',
  'city',
  'merchant',
  'agent',
  'cancelReason',
  'product',
  'sku',
  'callCount',
  'payment',
  'trader',
] as const;
export type OrderExcludeKey = (typeof ORDER_EXCLUDE_KEYS)[number];
