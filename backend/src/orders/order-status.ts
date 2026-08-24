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
 *   LOGISTICS                                    wfd ──► dip ──► delivered
 *                                                          └───► returned
 *
 * Which phases an order walks is decided by its `type`, ONCE, at creation:
 *
 *   drop_shipping   both        stock ON  finance ON   (forced, no profile)
 *   call_center     call centre stock OFF finance OFF  (ends at confirmed)
 *   logistic        logistics   from the fee profile   (starts at wfd)
 *   full_operation  both        from the fee profile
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
 * puts it back. A logistic order has no `pending`; resetting one to `pending`
 * would produce a row `ck_orders_status_type` refuses to store.
 */
export const INITIAL_STATUS: Record<OrderType, OrderStatus> = {
  drop_shipping: 'pending',
  call_center: 'pending',
  logistic: 'wfd',
  full_operation: 'pending',
};

/**
 * Legal edges, before type is considered. `confirmed → wfd` is the handoff
 * between the two phases and is filtered out below for types that stop at the
 * call centre.
 */
const EDGES: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ['processing', 'no_answer', 'duplicated', 'cancelled'],
  processing: ['no_answer', 'duplicated', 'cancelled', 'confirmed'],
  no_answer: ['processing', 'cancelled', 'confirmed'],
  duplicated: [],
  cancelled: [],
  confirmed: ['wfd'],
  wfd: ['dip', 'cancelled'],
  dip: ['delivered', 'returned'],
  delivered: [],
  returned: [],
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

/** Is this status reachable by an order of this type at all? */
export function statusAllowedForType(
  type: OrderType,
  status: OrderStatus,
): boolean {
  // `cancelled` is reachable in either phase: an order can die on the doorstep
  // as easily as on the phone, and a logistic order with no exit but delivery
  // would strand every bad row in `wfd` forever.
  if (status === 'cancelled') return true;
  return TYPE_PHASES[type].includes(STATUS_PHASE[status]);
}

/**
 * The forward edges available from `status` for an order of `type`.
 *
 * A call-centre-only order stops at `confirmed`: there is no logistics phase to
 * hand it to, and `confirmed` is its billing point.
 */
export function nextStatuses(
  type: OrderType,
  status: OrderStatus,
): readonly OrderStatus[] {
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
    status === 'pending' || status === 'processing' || status === 'no_answer'
  );
}

/**
 * "Back to Pending" is a call-centre correction and must not be a way to walk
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
 * Where stock leaves the shelf, per type.
 *
 *   drop_shipping / full_operation — `confirmed`. The customer said yes.
 *   logistic                       — `wfd`, which is where that type's road
 *                                    starts; there is no confirmation step to
 *                                    hang it on.
 *   call_center                    — never. It handles no goods.
 *
 * Returned to the shelf ONLY at `returned`, and never at any earlier status:
 * through `wfd` and `dip` the units are genuinely gone.
 */
export function stockAppliesAt(type: OrderType): OrderStatus | null {
  switch (type) {
    case 'drop_shipping':
    case 'full_operation':
      return 'confirmed';
    case 'logistic':
      return 'wfd';
    case 'call_center':
      return null;
  }
}

/**
 * The billing point: where the work is finished and money may move.
 *
 *   call_center                        confirmed OR cancelled — the call centre
 *                                      did its job either way, and the fee
 *                                      profile prices both outcomes.
 *   logistic / full_operation          delivered OR returned.
 *   drop_shipping                      delivered only. A returned drop-shipping
 *                                      order earns nobody anything.
 */
export function isBillingPoint(type: OrderType, status: OrderStatus): boolean {
  switch (type) {
    case 'call_center':
      return status === 'confirmed' || status === 'cancelled';
    case 'drop_shipping':
      return status === 'delivered';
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
export const STATUS_LABEL_KEY = (type: OrderType, status: OrderStatus): string =>
  type === 'logistic' ? `status.logistic.${status}` : `status.${status}`;

/** Permission required to take a given edge. */
export function transitionPermission(to: OrderStatus): string {
  if (to === 'cancelled') return 'orders.status.cancel';
  return 'orders.status.advance';
}
