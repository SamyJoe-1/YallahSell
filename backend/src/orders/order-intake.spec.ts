/**
 * `order-intake.ts` is pure, so the rules that decide what a new order IS can be
 * tested without a database — which is the only way anyone will actually test
 * them.
 *
 * The four `orderShape` cases below each mirror a CHECK constraint in
 * `016_orders.sql`. That duplication is the point: a bug here becomes a
 * rejected INSERT rather than a corrupt row, and these specs catch it one layer
 * earlier than the database would.
 */

import {
  IntakeError,
  needsFeeProfile,
  orderShape,
  saleTypeFor,
} from './order-intake';

describe('orderShape', () => {
  const MERCHANT = 77n;

  it('drop_shipping: platform pool, both halves ours, no profile', () => {
    const s = orderShape('drop_shipping', MERCHANT, null);
    expect(s).toEqual({
      status: 'pending',
      dispatchStage: null,
      merchantKey: 0n, // ck_orders_merchant_key
      stockManaged: true, // ck_orders_dropship
      financeManaged: true,
      deductCost: true,
    });
  });

  it('drop_shipping REFUSES a fee profile (ck_orders_dropship)', () => {
    expect(() =>
      orderShape('drop_shipping', MERCHANT, { inventory: true, payment: true, deductCost: true }),
    ).toThrow(IntakeError);
  });

  it('call_center: never touches goods or money, whatever the profile says', () => {
    // ck_orders_callcenter. The profile is still REQUIRED — it prices the calls
    // — but its inventory/payment flags are meaningless here and must not leak
    // through.
    const s = orderShape('call_center', MERCHANT, {
      inventory: true,
      payment: true,
      deductCost: true,
    });
    expect(s.stockManaged).toBe(false);
    expect(s.financeManaged).toBe(false);
    expect(s.merchantKey).toBe(MERCHANT);
    expect(s.status).toBe('pending');
  });

  it('logistic: born at pending with NO dispatch stage, flags from the contract', () => {
    const s = orderShape('logistic', MERCHANT, {
      inventory: true,
      payment: false,
      deductCost: true,
    });
    // 032. It used to be born straight into `wfd` — the status its stock leaves
    // in — which meant a logistic order could never be refused for being out of
    // stock, because there was no edge to refuse. It now walks pending → wfd
    // like everything else, and picks up `label_created` when it gets there.
    expect(s.status).toBe('pending');
    expect(s.dispatchStage).toBeNull();
    expect(s.stockManaged).toBe(true);
    expect(s.financeManaged).toBe(false);
  });

  it('full_operation: starts at pending, no dispatch stage, flags from the contract', () => {
    const s = orderShape('full_operation', MERCHANT, {
      inventory: false,
      payment: true,
      deductCost: true,
    });
    expect(s.status).toBe('pending');
    // Only a `logistic` order gets a dispatch stage — every other type reaches
    // `wfd` from `confirmed`, where the call centre has already done the work.
    expect(s.dispatchStage).toBeNull();
    expect(s.stockManaged).toBe(false);
    expect(s.financeManaged).toBe(true);
  });

  it.each(['call_center', 'logistic', 'full_operation'] as const)(
    '%s without a fee profile is refused (ck_orders_profile)',
    (type) => {
      expect(() => orderShape(type, MERCHANT, null)).toThrow(IntakeError);
    },
  );

  it('merchantKey is DERIVED, never the caller’s to choose', () => {
    // The composite FK on order_items keys off this. A caller-supplied value
    // would be a caller-supplied licence to sell another merchant's goods.
    expect(orderShape('drop_shipping', 999n, null).merchantKey).toBe(0n);
    expect(
      orderShape('full_operation', 999n, { inventory: true, payment: true, deductCost: true })
        .merchantKey,
    ).toBe(999n);
  });
});

describe('needsFeeProfile / saleTypeFor', () => {
  it('splits the catalogue the same way merchantKey splits the stock pool', () => {
    expect(saleTypeFor('drop_shipping')).toBe('dropshipping');
    expect(saleTypeFor('call_center')).toBe('wholesale');
    expect(saleTypeFor('logistic')).toBe('wholesale');
    expect(saleTypeFor('full_operation')).toBe('wholesale');
  });

  it('only drop-shipping is billed by us', () => {
    expect(needsFeeProfile('drop_shipping')).toBe(false);
    expect(needsFeeProfile('call_center')).toBe(true);
    expect(needsFeeProfile('logistic')).toBe(true);
    expect(needsFeeProfile('full_operation')).toBe(true);
  });

  it('117: deduct-cost follows the profile only while Payment is ON', () => {
    const on = orderShape('logistic', 7n, { inventory: true, payment: true, deductCost: false });
    expect(on.deductCost).toBe(false);
    const off = orderShape('logistic', 7n, { inventory: true, payment: false, deductCost: false });
    expect(off.deductCost).toBe(true);
    expect(orderShape('drop_shipping', 7n, null).deductCost).toBe(true);
  });
});
