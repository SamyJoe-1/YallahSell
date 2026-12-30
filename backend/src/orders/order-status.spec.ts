/**
 * The status machine. Pure, so every rule the owner stated is checkable without
 * a database — which is the only way the reset and phase rules will actually
 * stay tested.
 */

import {
  basketLock,
  canAdvanceDispatch,
  canGoBackToPending,
  canTransition,
  DISPATCH_STAGE_LABEL_KEY,
  dispatchStageApplies,
  dispatchStageOnEnter,
  finalPriceLock,
  INITIAL_STATUS,
  isBillingPoint,
  itemsEditable,
  nextDispatchStages,
  nextStatuses,
  statusAllowedForType,
  stockAppliesAt,
  STATUS_LABEL_KEY,
  transitionPermission,
} from './order-status';

describe('phases by type', () => {
  it('stops a call-center order at confirmed — it never ships', () => {
    expect(canTransition('call_center', 'processing', 'confirmed')).toBe(true);
    expect(canTransition('call_center', 'confirmed', 'wfd')).toBe(false);
    expect(nextStatuses('call_center', 'confirmed')).toEqual([]);
  });

  it('hands a full-operation order from confirmed into logistics', () => {
    expect(canTransition('full_operation', 'confirmed', 'wfd')).toBe(true);
  });

  it('never lets a logistic order see a call-center WORKING status', () => {
    // `pending` is the exception, and since 032 it is not a call-center status
    // at all — it is the intake state every type is born in. The states that
    // mean "an agent is working the phone" stay unreachable.
    expect(statusAllowedForType('logistic', 'processing')).toBe(false);
    expect(statusAllowedForType('logistic', 'no_answer')).toBe(false);
    expect(statusAllowedForType('logistic', 'duplicated')).toBe(false);
    expect(statusAllowedForType('logistic', 'confirmed')).toBe(false);
    expect(statusAllowedForType('logistic', 'wfd')).toBe(true);
  });

  it('allows cancellation in either phase — a bad order must have an exit', () => {
    expect(statusAllowedForType('logistic', 'cancelled')).toBe(true);
    expect(canTransition('logistic', 'wfd', 'cancelled')).toBe(true);
  });

  it('starts EVERY type at pending, so entering wfd is always a refusable edge', () => {
    expect(INITIAL_STATUS.logistic).toBe('pending');
    expect(INITIAL_STATUS.drop_shipping).toBe('pending');
    expect(INITIAL_STATUS.call_center).toBe('pending');
    expect(INITIAL_STATUS.full_operation).toBe('pending');
  });
});

describe('illegal edges', () => {
  it('refuses to skip processing straight to confirmed from pending', () => {
    expect(canTransition('drop_shipping', 'pending', 'confirmed')).toBe(false);
  });

  it('refuses to resurrect a terminal status', () => {
    expect(nextStatuses('drop_shipping', 'delivered')).toEqual([]);
    expect(nextStatuses('drop_shipping', 'cancelled')).toEqual([]);
    expect(nextStatuses('drop_shipping', 'duplicated')).toEqual([]);
    expect(nextStatuses('logistic', 'returned')).toEqual([]);
  });

  it('refuses to walk backwards', () => {
    expect(canTransition('drop_shipping', 'dip', 'wfd')).toBe(false);
    expect(canTransition('drop_shipping', 'confirmed', 'processing')).toBe(false);
  });

  it('lets a no-answer order be rescued or killed', () => {
    expect(canTransition('drop_shipping', 'no_answer', 'confirmed')).toBe(true);
    expect(canTransition('drop_shipping', 'no_answer', 'cancelled')).toBe(true);
  });
});

describe('delayed — a pure clone of processing', () => {
  it('is reachable only from processing', () => {
    expect(canTransition('drop_shipping', 'processing', 'delayed')).toBe(true);
    expect(canTransition('call_center', 'processing', 'delayed')).toBe(true);
    expect(canTransition('full_operation', 'processing', 'delayed')).toBe(true);
    // Not reachable from anywhere else.
    expect(canTransition('drop_shipping', 'pending', 'delayed')).toBe(false);
    expect(canTransition('drop_shipping', 'no_answer', 'delayed')).toBe(false);
    expect(canTransition('drop_shipping', 'confirmed', 'delayed')).toBe(false);
    // Unreachable for a logistic order — it never sees `processing` either.
    expect(statusAllowedForType('logistic', 'delayed')).toBe(false);
  });

  it("mirrors processing's own outgoing edges EXACTLY, not the narrower legacy set", () => {
    const type = 'drop_shipping';
    // processing's own outgoing edges, MINUS the one edge that points at
    // `delayed` itself (a status has no self-edge to mirror).
    expect(nextStatuses(type, 'delayed')).toEqual(
      nextStatuses(type, 'processing').filter((s) => s !== 'delayed'),
    );
    expect(canTransition(type, 'delayed', 'no_answer')).toBe(true);
    expect(canTransition(type, 'delayed', 'duplicated')).toBe(true);
    expect(canTransition(type, 'delayed', 'cancelled')).toBe(true);
    expect(canTransition(type, 'delayed', 'confirmed')).toBe(true);
    // Still illegal to jump straight into logistics from a call-center park.
    expect(canTransition(type, 'delayed', 'wfd')).toBe(false);
  });

  it('is a call-center status, so the items editor and permission match processing', () => {
    expect(itemsEditable('delayed')).toBe(true);
    expect(canGoBackToPending('drop_shipping', 'delayed')).toBe(true);
    expect(transitionPermission('delayed')).toBe('orders.status.advance');
    expect(isBillingPoint('call_center', 'delayed')).toBe(false);
    expect(stockAppliesAt('call_center')).toBeNull();
  });
});

describe('the final price', () => {
  it('stays open until DIP on an order that ships', () => {
    for (const s of ['pending', 'processing', 'no_answer', 'delayed', 'confirmed', 'wfd'] as const) {
      expect(finalPriceLock('drop_shipping', s, false)).toBeNull();
    }
    expect(finalPriceLock('drop_shipping', 'dip', false)).toMatch(/DIP/);
  });

  it('locks at confirmed on a call-center order', () => {
    expect(finalPriceLock('call_center', 'processing', false)).toBeNull();
    expect(finalPriceLock('call_center', 'confirmed', false)).toMatch(/confirmed/);
  });

  it('is locked on every closed status, duplicated included', () => {
    for (const s of ['delivered', 'returned', 'cancelled', 'duplicated'] as const) {
      expect(finalPriceLock('drop_shipping', s, false)).toMatch(/closed/);
    }
  });

  it('is locked once QS has the parcel, whatever the status', () => {
    for (const s of ['pending', 'wfd'] as const) {
      expect(finalPriceLock('drop_shipping', s, true)).toMatch(/QS/);
    }
  });
});

describe('the products', () => {
  it('stay open on confirmed, except on a call-center order', () => {
    for (const t of ['drop_shipping', 'full_operation'] as const) {
      expect(basketLock(t, 'confirmed', false)).toBeNull();
    }
    expect(basketLock('call_center', 'confirmed', false)).toMatch(/Reset/);
  });

  it('are locked from WFD on, and open again after a Reset', () => {
    for (const s of ['wfd', 'dip', 'delivered', 'returned', 'cancelled', 'duplicated'] as const) {
      expect(basketLock('full_operation', s, false)).toMatch(/Reset/);
    }
    expect(basketLock('full_operation', 'pending', false)).toBeNull();
  });

  it('stay locked after a Reset when QS already has the parcel', () => {
    expect(basketLock('full_operation', 'pending', true)).toMatch(/QS/);
  });
});

describe('the items editor', () => {
  it('is open only before anything has been committed', () => {
    expect(itemsEditable('pending')).toBe(true);
    expect(itemsEditable('processing')).toBe(true);
  });

  it('is SHUT the moment the order is confirmed — this is the whole vulnerability', () => {
    expect(itemsEditable('confirmed')).toBe(false);
    expect(itemsEditable('wfd')).toBe(false);
    expect(itemsEditable('dip')).toBe(false);
    expect(itemsEditable('delivered')).toBe(false);
    expect(itemsEditable('returned')).toBe(false);
    expect(itemsEditable('cancelled')).toBe(false);
  });
});

describe('back to pending', () => {
  it('is available inside the call-center phase', () => {
    expect(canGoBackToPending('drop_shipping', 'processing')).toBe(true);
    expect(canGoBackToPending('drop_shipping', 'confirmed')).toBe(true);
    expect(canGoBackToPending('drop_shipping', 'no_answer')).toBe(true);
  });

  it('is NEVER a way out of logistics — that would unwind a shipment without touching the stock ledger', () => {
    expect(canGoBackToPending('drop_shipping', 'wfd')).toBe(false);
    expect(canGoBackToPending('drop_shipping', 'dip')).toBe(false);
    expect(canGoBackToPending('drop_shipping', 'delivered')).toBe(false);
    expect(canGoBackToPending('logistic', 'wfd')).toBe(false);
  });

  it('is a no-op from pending itself', () => {
    expect(canGoBackToPending('drop_shipping', 'pending')).toBe(false);
  });
});

describe('where stock moves', () => {
  // 032: ONE gate for every type that handles goods. It used to be `confirmed`
  // for two types and `wfd` for the third, which put the out-of-stock refusal
  // in two places and left `logistic` — born at `wfd` — with no gate at all.
  it('deducts on the way into wfd, for every type that handles goods', () => {
    expect(stockAppliesAt('drop_shipping')).toBe('wfd');
    expect(stockAppliesAt('full_operation')).toBe('wfd');
    expect(stockAppliesAt('logistic')).toBe('wfd');
  });

  it('never touches goods for a call-center-only order', () => {
    expect(stockAppliesAt('call_center')).toBeNull();
  });
});

describe('logistic starts at pending (032)', () => {
  it('is born at pending, not wfd — so entering wfd is an edge that can be refused', () => {
    expect(INITIAL_STATUS.logistic).toBe('pending');
  });

  it('walks pending → wfd, with no call-center states in between', () => {
    expect(nextStatuses('logistic', 'pending')).toEqual(['wfd', 'cancelled']);
    expect(canTransition('logistic', 'pending', 'wfd')).toBe(true);
    expect(canTransition('logistic', 'pending', 'processing')).toBe(false);
    expect(canTransition('logistic', 'pending', 'confirmed')).toBe(false);
  });

  it('does NOT let any other type skip the call centre into wfd', () => {
    expect(canTransition('drop_shipping', 'pending', 'wfd')).toBe(false);
    expect(canTransition('full_operation', 'pending', 'wfd')).toBe(false);
    // The only legal way in stays confirmed → wfd.
    expect(canTransition('drop_shipping', 'confirmed', 'wfd')).toBe(true);
  });

  it('resets a logistic order back to pending, so it must pass the stock gate again', () => {
    expect(INITIAL_STATUS.logistic).toBe('pending');
    expect(dispatchStageOnEnter('logistic', 'pending')).toBeNull();
    // …and picks the first dispatch stage up again on the way back into wfd.
    expect(dispatchStageOnEnter('logistic', 'wfd')).toBe('label_created');
  });

  it('still refuses Back to Pending out of logistics — that is Reset’s job', () => {
    expect(canGoBackToPending('logistic', 'wfd')).toBe(false);
  });
});

describe('billing points', () => {
  it('bills a call-center order on confirmation OR cancellation — the work happened either way', () => {
    expect(isBillingPoint('call_center', 'confirmed')).toBe(true);
    expect(isBillingPoint('call_center', 'cancelled')).toBe(true);
    expect(isBillingPoint('call_center', 'processing')).toBe(false);
  });

  it('bills logistics on delivery OR return', () => {
    expect(isBillingPoint('logistic', 'delivered')).toBe(true);
    expect(isBillingPoint('logistic', 'returned')).toBe(true);
    expect(isBillingPoint('full_operation', 'returned')).toBe(true);
  });

  it('settles a returned drop-shipping order too — to charge the RTO fee, not to pay a profit', () => {
    expect(isBillingPoint('drop_shipping', 'delivered')).toBe(true);
    // Returned is now a billing point: settleFinance runs so the RTO fee is
    // posted. `earns = status !== 'returned'` still suppresses the profit rows.
    expect(isBillingPoint('drop_shipping', 'returned')).toBe(true);
    expect(isBillingPoint('drop_shipping', 'confirmed')).toBe(false);
  });
});

describe('status labels', () => {
  it('renames the logistics states for a logistic-only order, as KEYS not labels', () => {
    expect(STATUS_LABEL_KEY('logistic', 'wfd')).toBe('status.logistic.wfd');
    expect(STATUS_LABEL_KEY('full_operation', 'wfd')).toBe('status.wfd');
  });
});

describe('dispatch sub-stage', () => {
  it('exists ONLY for a logistic order in wfd', () => {
    expect(dispatchStageApplies('logistic', 'wfd')).toBe(true);
    expect(dispatchStageApplies('logistic', 'dip')).toBe(false);
    expect(dispatchStageApplies('logistic', 'delivered')).toBe(false);
    expect(dispatchStageApplies('drop_shipping', 'wfd')).toBe(false);
    expect(dispatchStageApplies('full_operation', 'wfd')).toBe(false);
    expect(dispatchStageApplies('call_center', 'confirmed')).toBe(false);
  });

  it('is born at label_created for a logistic order, and null for everyone else', () => {
    expect(dispatchStageOnEnter('logistic', 'wfd')).toBe('label_created');
    // A non-logistic order arriving in wfd from confirmed carries no stage —
    // the call centre already did the work.
    expect(dispatchStageOnEnter('drop_shipping', 'wfd')).toBeNull();
    expect(dispatchStageOnEnter('full_operation', 'wfd')).toBeNull();
    // Reset of a non-logistic order sends it back to pending, not wfd.
    expect(dispatchStageOnEnter('drop_shipping', 'pending')).toBeNull();
  });

  it('walks forward one step at a time and stops at ready', () => {
    expect(nextDispatchStages('logistic', 'wfd', 'label_created')).toEqual([
      'preparing',
    ]);
    expect(nextDispatchStages('logistic', 'wfd', 'preparing')).toEqual(['ready']);
    expect(nextDispatchStages('logistic', 'wfd', 'ready')).toEqual([]);
  });

  it('offers nothing once the order has left wfd, or when no stage is set', () => {
    expect(nextDispatchStages('logistic', 'dip', 'ready')).toEqual([]);
    expect(nextDispatchStages('logistic', 'wfd', null)).toEqual([]);
    expect(nextDispatchStages('drop_shipping', 'wfd', 'label_created')).toEqual(
      [],
    );
  });

  it('refuses to skip a stage or move backwards — that is Reset’s job', () => {
    expect(canAdvanceDispatch('logistic', 'wfd', 'label_created', 'ready')).toBe(
      false,
    );
    expect(canAdvanceDispatch('logistic', 'wfd', 'ready', 'preparing')).toBe(
      false,
    );
    expect(canAdvanceDispatch('logistic', 'wfd', null, 'preparing')).toBe(false);
    expect(canAdvanceDispatch('logistic', 'wfd', 'label_created', 'preparing')).toBe(
      true,
    );
  });

  it('renders as a presentation KEY, never a label', () => {
    expect(DISPATCH_STAGE_LABEL_KEY('label_created')).toBe(
      'status.dispatch.label_created',
    );
    expect(DISPATCH_STAGE_LABEL_KEY('ready')).toBe('status.dispatch.ready');
  });
});
