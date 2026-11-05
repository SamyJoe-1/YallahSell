import { buildHookBody } from './custom-platform.hooks';

describe('custom platform order-status webhook body', () => {
  it('is exactly reference / ext_reference / status_from / status_to', () => {
    expect(buildHookBody({ orderId: '55', extReference: 'LP-1-0001', from: 'wfd', to: 'dip' })).toEqual({
      reference: '55',
      ext_reference: 'LP-1-0001',
      status_from: 'wfd',
      status_to: 'dip',
    });
  });

  it('sends ext_reference as null when the order has none', () => {
    expect(buildHookBody({ orderId: '9', extReference: null, from: 'pending', to: 'processing' })).toEqual({
      reference: '9',
      ext_reference: null,
      status_from: 'pending',
      status_to: 'processing',
    });
  });
});
