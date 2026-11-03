import {
  buildQsPayload,
  coord,
  qsReference,
  qsWireReference,
  toLocalMobile,
} from './qs-payload';
import type { QsOrderInput } from './qs-payload';
import { isFinal, mapQsStatus } from './qs-status';

const base = (over: Partial<QsOrderInput> = {}): QsOrderInput => ({
  id: 42n,
  epoch: 1,
  clientName: ' Ali ',
  clientPhone: '0590232123',
  clientPhoneE164: '+966590232123',
  clientEmail: null,
  city: 'Riyadh',
  area: null,
  address: 'Street 1',
  nationalAddress: null,
  lat: null,
  lng: null,
  codAmount: 199,
  items: [{ sku: 'test002', qty: 2, price: 99.5, imageUrl: null }],
  ...over,
});

describe('qsWireReference', () => {
  it('is the bare order id at every epoch — QS never sees a -2 suffix', () => {
    expect(qsWireReference(42n)).toBe('42');
    const r = buildQsPayload(base({ epoch: 2 }));
    expect(r.ok && r.payload.reference).toBe('42');
  });
});

describe('qsReference', () => {
  it('is the bare order id at epoch 1 and suffixed after a Reset', () => {
    expect(qsReference(42n, 1)).toBe('42');
    expect(qsReference(42n, 2)).toBe('42-2');
  });
  it('is deterministic — a retry must send the same reference', () => {
    expect(qsReference(7n, 3)).toBe(qsReference(7n, 3));
  });
});

describe('coord', () => {
  it('sends the STRING "0.0" when unknown — numeric 0 is refused by QS', () => {
    expect(coord(null)).toBe('0.0');
    expect(coord(0)).toBe('0.0');
    expect(coord(NaN)).toBe('0.0');
  });
  it('passes real coordinates as text', () => {
    expect(coord(24.7136)).toBe('24.7136');
  });
});

describe('toLocalMobile', () => {
  it('turns +966 E.164 into the local 05… form', () => {
    expect(toLocalMobile('+966590232123', '')).toBe('0590232123');
  });
  it('adds the trunk 0 to a bare 9-digit 5xxxxxxxx', () => {
    expect(toLocalMobile('', '590232123')).toBe('0590232123');
  });
  it('leaves a foreign number as digits', () => {
    expect(toLocalMobile('+201001234567', '01001234567')).toBe('01001234567');
  });
});

describe('buildQsPayload', () => {
  it('accepts an 8-digit Kuwait mobile', () => {
    const r = buildQsPayload(
      base({ clientPhoneE164: '+96568880248', clientPhone: '68880248' }),
    );
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.payload.mobile).toBe('68880248');
  });
  it('still rejects a too-short Saudi mobile', () => {
    const r = buildQsPayload(
      base({ clientPhoneE164: '+96668880248', clientPhone: '68880248' }),
    );
    expect(r.ok).toBe(false);
  });
  it('builds a COD payload with the defaults QS needs', () => {
    const r = buildQsPayload(base());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.payload).toMatchObject({
      reference: '42',
      name: 'Ali',
      mobile: '0590232123',
      area: 'Riyadh',
      payment_type: 'COD',
      cod_amount: 199,
    });
    expect(r.payload.items[0]).toEqual({
      sku: 'test002',
      pieces: 2,
      weight: 1,
      price: 99.5,
      product_image_url: '',
    });
  });
  it('refuses a zero COD amount instead of sending a free parcel', () => {
    expect(buildQsPayload(base({ codAmount: 0 }))).toEqual({
      ok: false,
      problems: ['COD amount is zero'],
    });
  });
  it('reports every problem at once', () => {
    const r = buildQsPayload(
      base({ clientName: '', city: '', address: '', items: [] }),
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.problems).toHaveLength(4);
  });
});

describe('mapQsStatus — QS → OUR order status', () => {
  it('new_order and approve both mean: order stays in dip', () => {
    expect(mapQsStatus('new_order')).toEqual({
      status: 'dip',
      hold: false,
      recognised: true,
    });
    // "Delivery On Progress" must NOT be mistaken for delivered.
    expect(mapQsStatus('approve')).toEqual({
      status: 'dip',
      hold: false,
      recognised: true,
    });
  });
  it('cancel keeps the order in dip and raises a hold (no dip → cancelled edge)', () => {
    expect(mapQsStatus('cancel')).toEqual({
      status: 'dip',
      hold: true,
      recognised: true,
    });
  });
  it('an unknown word changes nothing and is flagged unrecognised', () => {
    expect(mapQsStatus('weird_code')).toEqual({
      status: 'dip',
      hold: false,
      recognised: false,
    });
  });
  it('lets the owner extend the vocabulary from settings', () => {
    const m = mapQsStatus('handed_over', { delivered: ['handed_over'] });
    expect(m.status).toBe('delivered');
    expect(isFinal(m)).toBe(true);
  });
  it('lets the owner map QS-cancel to returned', () => {
    const m = mapQsStatus('cancel', { returned: ['cancel'] });
    expect(m).toEqual({ status: 'returned', hold: false, recognised: true });
  });
  it('only real order statuses ever come out', () => {
    for (const [c] of [
      ['new_order'],
      ['approve'],
      ['cancel'],
      ['x'],
      ['delivered'],
      ['rto'],
    ]) {
      expect(['dip', 'delivered', 'returned']).toContain(
        mapQsStatus(c).status,
      );
    }
  });
});
