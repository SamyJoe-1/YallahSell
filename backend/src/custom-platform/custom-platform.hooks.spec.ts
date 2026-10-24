import { buildHookBody, DEFAULT_HOOK_CONFIG, normaliseHookConfig } from './custom-platform.hooks';

describe('custom platform order-status webhook body', () => {
  it('builds the Suqlive shape and skips unmapped statuses', () => {
    expect(buildHookBody(DEFAULT_HOOK_CONFIG, { orderNumber: 'LP-1-0001', orderId: '55', ours: 'dip' })).toEqual({
      order: { order_number: 'LP-1-0001', yallasell_order_id: '55', status: 'shipped', status_ar: 'تم الشحن' },
    });
    expect(buildHookBody(DEFAULT_HOOK_CONFIG, { orderNumber: null, orderId: '55', ours: 'pending' })).toBeNull();
  });

  it('omits the order number when the order has none and validates config', () => {
    const b = buildHookBody(DEFAULT_HOOK_CONFIG, { orderNumber: null, orderId: '9', ours: 'delivered' });
    expect(b).toEqual({ order: { yallasell_order_id: '9', status: 'delivered', status_ar: 'تم التسليم' } });
    expect(() => normaliseHookConfig({ keys: {}, statusMap: {} })).toThrow(/Status key/);
    expect(() => normaliseHookConfig({ keys: { status: 's' }, statusMap: { bogus: { code: 'x' } } })).toThrow(/Unknown/);
    expect(() => normaliseHookConfig({ keys: { status: '__proto__' }, statusMap: { dip: { code: 'x' } } })).toThrow();
  });
});
