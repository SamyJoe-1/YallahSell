/**
 * The status machine. Pure, so every rule the owner stated is checkable without
 * a database — which is the only way the reset and phase rules will actually
 * stay tested.
 */

import {
  canGoBackToPending,
  canTransition,
  INITIAL_STATUS,
  isBillingPoint,
  itemsEditable,
  nextStatuses,
  statusAllowedForType,
  stockAppliesAt,
  STATUS_LABEL_KEY,
} from './order-status';

describe('phases by type', () => {
  it('stops a call-centre order at confirmed — it never ships', () => {
    expect(canTransition('call_center', 'processing', 'confirmed')).toBe(true);
    expect(canTransition('call_center', 'confirmed', 'wfd')).toBe(false);
    expect(nextStatuses('call_center', 'confirmed')).toEqual([]);
  });

  it('hands a full-operation order from confirmed into logistics', () => {
    expect(canTransition('full_operation', 'confirmed', 'wfd')).toBe(true);
  });

  it('never lets a logistic order see a call-centre status', () => {
    expect(statusAllowedForType('logistic', 'pending')).toBe(false);
    expect(statusAllowedForType('logistic', 'processing')).toBe(false);
    expect(statusAllowedForType('logistic', 'wfd')).toBe(true);
  });

  it('allows cancellation in either phase — a bad order must have an exit', () => {
    expect(statusAllowedForType('logistic', 'cancelled')).toBe(true);
    expect(canTransition('logistic', 'wfd', 'cancelled')).toBe(true);
  });

  it('starts a logistic order at wfd, everything else at pending', () => {
    expect(INITIAL_STATUS.logistic).toBe('wfd');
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
  it('is available inside the call-centre phase', () => {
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
  it('deducts at confirmation for the types that have one', () => {
    expect(stockAppliesAt('drop_shipping')).toBe('confirmed');
    expect(stockAppliesAt('full_operation')).toBe('confirmed');
  });

  it('deducts at wfd for logistic — its road starts there', () => {
    expect(stockAppliesAt('logistic')).toBe('wfd');
  });

  it('never touches goods for a call-centre-only order', () => {
    expect(stockAppliesAt('call_center')).toBeNull();
  });
});

describe('billing points', () => {
  it('bills a call-centre order on confirmation OR cancellation — the work happened either way', () => {
    expect(isBillingPoint('call_center', 'confirmed')).toBe(true);
    expect(isBillingPoint('call_center', 'cancelled')).toBe(true);
    expect(isBillingPoint('call_center', 'processing')).toBe(false);
  });

  it('bills logistics on delivery OR return', () => {
    expect(isBillingPoint('logistic', 'delivered')).toBe(true);
    expect(isBillingPoint('logistic', 'returned')).toBe(true);
    expect(isBillingPoint('full_operation', 'returned')).toBe(true);
  });

  it('never pays out a returned drop-shipping order', () => {
    expect(isBillingPoint('drop_shipping', 'delivered')).toBe(true);
    expect(isBillingPoint('drop_shipping', 'returned')).toBe(false);
    expect(isBillingPoint('drop_shipping', 'confirmed')).toBe(false);
  });
});

describe('status labels', () => {
  it('renames the logistics states for a logistic-only order, as KEYS not labels', () => {
    expect(STATUS_LABEL_KEY('logistic', 'wfd')).toBe('status.logistic.wfd');
    expect(STATUS_LABEL_KEY('full_operation', 'wfd')).toBe('status.wfd');
  });
});
