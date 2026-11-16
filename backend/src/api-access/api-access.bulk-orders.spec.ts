import { AppException } from '../common/errors/app.exception';
import {
  ApiAccessBulkOrdersService,
  normaliseOrderType,
  parseOrder,
} from './api-access.bulk-orders.service';

const GOOD = {
  name: 'Ahmed',
  phone: '0501234567',
  city: 'Riyadh',
  address: 'Street 1',
  amount: 250,
  products: [{ sku: 'SA-1', quantity: 2 }],
};

describe('normaliseOrderType', () => {
  it('maps the owner’s spellings, flags junk, and treats absent as undefined', () => {
    expect(normaliseOrderType(undefined)).toBeUndefined();
    expect(normaliseOrderType('')).toBeUndefined();
    expect(normaliseOrderType('Full-Operation')).toBe('full_operation');
    expect(normaliseOrderType('call center')).toBe('call_center');
    expect(normaliseOrderType('dropshipping')).toBe('drop_shipping');
    expect(normaliseOrderType('logistic')).toBe('logistic');
    expect(normaliseOrderType('wholesale')).toBeNull();
    expect(normaliseOrderType(5)).toBeNull();
  });
});

describe('parseOrder', () => {
  it('accepts a complete order', () => {
    const r = parseOrder({ ...GOOD, reference: ' R1 ', extra: { a: 'x', n: 5 } });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.order.reference).toBe('R1');
      expect(r.order.amount).toBe('250');
      expect(r.order.extra).toEqual({ a: 'x', n: '5' });
    }
  });

  it('carries the optional national_address and note, clipped, and does not require them', () => {
    const r = parseOrder({ ...GOOD, national_address: ' RRRD2929 ', note: 'Call first' });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.order.nationalAddress).toBe('RRRD2929');
      expect(r.order.note).toBe('Call first');
    }
    const bare = parseOrder(GOOD);
    expect(bare.ok && bare.order.nationalAddress).toBeNull();
    const long = parseOrder({ ...GOOD, national_address: 'x'.repeat(300) });
    expect(long.ok && long.order.nationalAddress?.length).toBe(190);
  });

  it.each(['name', 'phone', 'city', 'address', 'amount'])('requires %s', (key) => {
    const r = parseOrder({ ...GOOD, [key]: '  ' });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.reason).toBe('missing_field');
      expect(r.message).toContain(key);
    }
  });

  it('requires at least one product and a sku + quantity on every line', () => {
    expect(parseOrder({ ...GOOD, products: [] }).ok).toBe(false);
    const noSku = parseOrder({ ...GOOD, products: [{ quantity: 1 }] });
    expect(noSku.ok === false && noSku.message).toContain('products[0].sku');
    const noQty = parseOrder({ ...GOOD, products: [{ sku: 'A' }] });
    expect(noQty.ok === false && noQty.message).toContain('products[0].quantity');
    const tooMany = parseOrder({ ...GOOD, products: Array.from({ length: 51 }, () => ({ sku: 'A', quantity: 1 })) });
    expect(tooMany.ok === false && tooMany.reason).toBe('invalid_order');
  });

  it('rejects non-objects and never throws on hostile input', () => {
    for (const bad of [null, 5, 'x', [], undefined]) expect(parseOrder(bad).ok).toBe(false);
    expect(parseOrder({ ...GOOD, products: [null, 7] }).ok).toBe(false);
  });

  it('drops reserved, malformed and surplus extra keys instead of failing the order', () => {
    const big = Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`k${i}`, 'v']));
    const r = parseOrder({ ...GOOD, extra: { source: 'evil', external_ref: 'x', 'bad key!': 1, obj: {}, ok: 'y', ...big } });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.order.extra.source).toBeUndefined();
      expect(r.order.extra.external_ref).toBeUndefined();
      expect(r.order.extra.ok).toBe('y');
      expect(Object.keys(r.order.extra).length).toBe(20);
      expect(r.order.ignoredExtra).toEqual(expect.arrayContaining(['source', 'external_ref', 'bad key!', 'obj']));
    }
  });
});

/* ── service, with the database and the importer faked ─────────────────────── */

function build(over: Partial<Record<string, unknown>> = {}) {
  const db = {
    country: { findFirst: jest.fn().mockResolvedValue({ id: 7 }), findMany: jest.fn().mockResolvedValue([{ id: 7, code: 'SA' }]) },
    profileFee: { findFirst: jest.fn().mockResolvedValue({ id: 3 }) },
    order: { findMany: jest.fn().mockResolvedValue([]), updateMany: jest.fn((a: unknown) => a) },
    $transaction: jest.fn((ops: unknown[]) => Promise.all(ops)),
    ...over,
  };
  const cache = { setNx: jest.fn().mockResolvedValue(true), del: jest.fn().mockResolvedValue(undefined) };
  const importer = {
    importChunk: jest.fn().mockImplementation((_s: unknown, groups: Array<{ key: string }>) =>
      Promise.resolve({
        created: groups.length,
        skipped: 0,
        importedPhones: [],
        outcomes: groups.map((g, n) => ({
          row: 1,
          groupKey: g.key,
          ok: true,
          reason: null,
          message: null,
          orderId: String(100 + n),
          clientName: 'Ahmed',
          phone: '+966 501234567',
          products: 'SA-1',
        })),
      }),
    ),
  };
  const sheets = { report: jest.fn().mockResolvedValue({ buf: Buffer.from('xlsx'), filename: 'r.xlsx' }) };
  const svc = new ApiAccessBulkOrdersService(db as never, cache as never, importer as never, sheets as never);
  return { svc, db, cache, importer, sheets };
}

describe('importOrders — request level', () => {
  it('refuses empty, over-15 and non-object bodies', async () => {
    const { svc } = build();
    expect((await svc.importOrders(1n, { country: 'SA', orders: [] })).ok).toBe(false);
    expect((await svc.importOrders(1n, { country: 'SA', orders: Array(16).fill(GOOD) })).ok).toBe(false);
    expect((await svc.importOrders(1n, null)).ok).toBe(false);
    expect((await svc.importOrders(1n, { country: 'Saudi', orders: [GOOD] })).ok).toBe(false);
  });

  it('refuses an unknown country before touching anything else', async () => {
    const { svc, db, importer } = build();
    db.country.findFirst.mockResolvedValue(null);
    const r = await svc.importOrders(1n, { country: 'ZZ', orders: [GOOD] });
    expect(r).toMatchObject({ ok: false, status: 422, code: 'COUNTRY_NOT_AVAILABLE' });
    expect(importer.importChunk).not.toHaveBeenCalled();
  });

  it('stops with a clear error when the country has no PUBLIC profile for a non-drop-shipping type', async () => {
    const { svc, db, importer, cache } = build();
    db.profileFee.findFirst.mockResolvedValue(null);
    const r = await svc.importOrders(1n, { country: 'sa', order_type: 'logistic', orders: [GOOD] });
    expect(r).toMatchObject({ ok: false, status: 422, code: 'FEE_PROFILE_NOT_FOUND' });
    expect(db.profileFee.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { countryId: 7, operation: 'logistic', public: true } }),
    );
    expect(importer.importChunk).not.toHaveBeenCalled();
    expect(cache.setNx).not.toHaveBeenCalled();
  });

  it('uses the public profile when there is one, and none at all for drop-shipping', async () => {
    const a = build();
    await a.svc.importOrders(1n, { country: 'SA', order_type: 'full-operation', orders: [GOOD] });
    expect(a.importer.importChunk.mock.calls[0][0]).toMatchObject({ type: 'full_operation', feeProfileId: 3 });

    const b = build();
    await b.svc.importOrders(1n, { country: 'SA', orders: [GOOD] });
    expect(b.db.profileFee.findFirst).not.toHaveBeenCalled();
    expect(b.importer.importChunk.mock.calls[0][0]).toMatchObject({ type: 'drop_shipping', feeProfileId: null });
  });

  it('fee_profile_id skips the public check, takes its type from the profile, and may be private', async () => {
    const { svc, db, importer } = build();
    db.profileFee.findFirst.mockResolvedValue({ id: 99, countryId: 7, operation: 'call_center', public: false });
    await svc.importOrders(1n, { country: 'SA', fee_profile_id: 99, orders: [GOOD] });
    expect(importer.importChunk.mock.calls[0][0]).toMatchObject({ type: 'call_center', feeProfileId: 99 });
    expect(db.profileFee.findFirst).toHaveBeenCalledTimes(1); // by id only — no public lookup
  });

  it('refuses a profile from another country, a missing profile and a type mismatch', async () => {
    const { svc, db } = build();
    db.profileFee.findFirst.mockResolvedValue({ id: 99, countryId: 8, operation: 'logistic', public: true });
    expect(await svc.importOrders(1n, { country: 'SA', fee_profile_id: 99, orders: [GOOD] })).toMatchObject({ code: 'FEE_PROFILE_COUNTRY_MISMATCH' });
    db.profileFee.findFirst.mockResolvedValue({ id: 99, countryId: 7, operation: 'logistic', public: true });
    expect(await svc.importOrders(1n, { country: 'SA', fee_profile_id: 99, order_type: 'call_center', orders: [GOOD] })).toMatchObject({ code: 'FEE_PROFILE_TYPE_MISMATCH' });
    db.profileFee.findFirst.mockResolvedValue(null);
    expect(await svc.importOrders(1n, { country: 'SA', fee_profile_id: 99, orders: [GOOD] })).toMatchObject({ code: 'FEE_PROFILE_NOT_FOUND' });
  });

  it('carries only a PRIVATE drop-shipping profile onto the order', async () => {
    const priv = build();
    priv.db.profileFee.findFirst.mockResolvedValue({ id: 5, countryId: 7, operation: 'dropshipping', public: false });
    await priv.svc.importOrders(1n, { country: 'SA', fee_profile_id: 5, orders: [GOOD] });
    expect(priv.importer.importChunk.mock.calls[0][0]).toMatchObject({ type: 'drop_shipping', feeProfileId: null, dropProfileId: 5 });

    const pub = build();
    pub.db.profileFee.findFirst.mockResolvedValue({ id: 6, countryId: 7, operation: 'dropshipping', public: true });
    await pub.svc.importOrders(1n, { country: 'SA', fee_profile_id: 6, orders: [GOOD] });
    expect(pub.importer.importChunk.mock.calls[0][0]).toMatchObject({ dropProfileId: null });
  });

  it('turns an importer scope refusal into a 422 and still releases the lock', async () => {
    const { svc, importer, cache } = build();
    importer.importChunk.mockRejectedValue(AppException.validation('That country is not available.'));
    const r = await svc.importOrders(1n, { country: 'SA', orders: [GOOD] });
    expect(r).toMatchObject({ ok: false, status: 422, code: 'SCOPE_INVALID' });
    expect(cache.del).toHaveBeenCalledWith('apiacc:bulkimport:1');
  });

  it('refuses a second concurrent import for the same merchant', async () => {
    const { svc, cache, importer } = build();
    cache.setNx.mockResolvedValue(false);
    const r = await svc.importOrders(1n, { country: 'SA', orders: [GOOD] });
    expect(r).toMatchObject({ ok: false, status: 409, code: 'IMPORT_IN_PROGRESS' });
    expect(importer.importChunk).not.toHaveBeenCalled();
    expect(cache.del).not.toHaveBeenCalled(); // never release a lock we did not take
  });
});

describe('importOrders — per order', () => {
  it('imports good orders, skips bad ones with the reason, and keeps request order', async () => {
    const { svc, importer } = build();
    const r = await svc.importOrders(1n, {
      country: 'SA',
      orders: [GOOD, { ...GOOD, city: '' }, { ...GOOD, phone: '0509999999', reference: 'R2' }],
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.summary).toEqual({ received: 3, imported: 2, skipped: 1 });
    expect(r.data.results.map((x) => [x.order, x.status])).toEqual([[1, 'imported'], [2, 'skipped'], [3, 'imported']]);
    expect(r.data.results[1]).toMatchObject({ reason: 'missing_field', orderId: null });
    expect(r.data.results[2].orderId).toBe('101');
    // the bad order never reached the importer, and each order is its own group
    const groups = importer.importChunk.mock.calls[0][1] as Array<{ key: string }>;
    expect(groups.map((g) => g.key)).toEqual(['o:0', 'o:2']);
  });

  it('maps importer skips through, and rewords "file" to "request"', async () => {
    const { svc, importer } = build();
    importer.importChunk.mockResolvedValue({
      created: 0,
      skipped: 1,
      importedPhones: [],
      outcomes: [
        {
          row: 1,
          groupKey: 'o:0',
          ok: false,
          reason: 'duplicate_in_file',
          message: 'The same customer appears earlier in this file (row 1)',
          orderId: null,
          clientName: 'Ahmed',
          phone: '+966 5',
          products: 'SA-1',
        },
      ],
    });
    const r = await svc.importOrders(1n, { country: 'SA', orders: [GOOD] });
    expect(r.ok && r.data.results[0]).toMatchObject({
      status: 'skipped',
      reason: 'duplicate_in_file',
      message: 'The same customer appears earlier in this request (order 1)',
    });
  });

  it('same reference twice in one request → the second is skipped, the first is imported', async () => {
    const { svc, importer } = build();
    const r = await svc.importOrders(1n, {
      country: 'SA',
      orders: [{ ...GOOD, reference: 'X' }, { ...GOOD, phone: '0508888888', reference: 'x' }],
    });
    expect(r.ok && r.data.results.map((x) => [x.status, x.reason])).toEqual([['imported', null], ['skipped', 'duplicate_reference']]);
    expect((importer.importChunk.mock.calls[0][1] as unknown[]).length).toBe(1);
  });

  it('a reference the merchant already has → skipped with the EXISTING order id, nothing created', async () => {
    const { svc, db, importer } = build();
    db.order.findMany.mockResolvedValue([{ id: 555n, reference: 'R9' }]);
    const r = await svc.importOrders(1n, { country: 'SA', orders: [{ ...GOOD, reference: 'R9' }] });
    expect(r.ok && r.data.results[0]).toMatchObject({ status: 'skipped', reason: 'duplicate_reference', orderId: '555' });
    expect(importer.importChunk).not.toHaveBeenCalled();
    expect(db.order.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ merchantId: 1n, deletedAt: null }) }));
  });

  it('stores extra + store + source in extra_json; reserved keys cannot be overridden', async () => {
    const { svc, db } = build();
    await svc.importOrders(1n, {
      country: 'SA',
      orders: [{ ...GOOD, reference: 'R1', store: 'shop.com', extra: { gift: 'yes', source: 'evil' } }],
    });
    const call = db.order.updateMany.mock.calls[0][0] as { where: unknown; data: { extraJson: Record<string, string> } };
    expect(call.where).toEqual({ id: 100n, merchantId: 1n });
    expect(call.data.extraJson).toEqual({ gift: 'yes', source: 'api', store_url: 'shop.com', external_ref: 'R1' });
  });

  it('a failed extra_json write keeps the order and adds a warning', async () => {
    const { svc, db } = build();
    db.$transaction.mockRejectedValue(new Error('deadlock'));
    const r = await svc.importOrders(1n, { country: 'SA', orders: [GOOD] });
    expect(r.ok && r.data.results[0]).toMatchObject({ status: 'imported', warnings: ['extra_not_saved'] });
  });

  it('returns the same xlsx report inline, and survives the exporter being down', async () => {
    const ok = build();
    const r1 = await ok.svc.importOrders(1n, { country: 'SA', orders: [GOOD] });
    expect(r1.ok && r1.data.report).toMatchObject({ filename: 'r.xlsx', url: expect.stringMatching(/\/uploads\/reports\/[0-9a-f-]{36}\.xlsx$/) });
    expect(r1.ok && r1.data.report).not.toHaveProperty('base64');
    expect(ok.sheets.report.mock.calls[0][0][0]).toMatchObject({ row: 1, status: 'imported', orderId: '100' });

    const down = build();
    down.sheets.report.mockRejectedValue(new Error('ECONNREFUSED'));
    const r2 = await down.svc.importOrders(1n, { country: 'SA', orders: [GOOD] });
    expect(r2.ok && r2.data.report).toBeNull();
    expect(r2.ok && r2.data.summary.imported).toBe(1);
  });
});

describe('findOrders', () => {
  const row = (id: bigint, reference: string | null) => ({
    id, reference, type: 'drop_shipping', status: 'pending', payment: 'unpaid', countryId: 7, currencyCode: 'SAR',
    clientName: 'A', clientPhone: '5', clientPhoneCode: '966', finalTotal: '250', grandTotal: '250',
    createdAt: new Date('2026-01-01T00:00:00Z'), updatedAt: new Date('2026-01-02T00:00:00Z'),
    items: [{ kind: 'primary', qty: 2, sku: { skuList: { code: 'SA-1' } } }],
  });

  it('validates by / values / limits', async () => {
    const { svc } = build();
    expect((await svc.findOrders(1n, { by: 'name', values: ['a'] })).ok).toBe(false);
    expect((await svc.findOrders(1n, { by: 'reference', values: [] })).ok).toBe(false);
    expect((await svc.findOrders(1n, { by: 'reference', values: Array.from({ length: 51 }, (_, i) => `r${i}`) })).ok).toBe(false);
    expect((await svc.findOrders(1n, { by: 'order_id', values: ['12a'] })).ok).toBe(false);
    expect((await svc.findOrders(1n, { by: 'order_id', values: ['1', '1'] })).ok).toBe(true);
  });

  it('scopes to the merchant, matches references exactly, and lists what was not found', async () => {
    const { svc, db } = build();
    db.order.findMany.mockResolvedValue([row(10n, 'A1'), row(11n, 'a2')]);
    const r = await svc.findOrders(9n, { by: 'reference', values: ['A1', 'A2', 'A3'] });
    expect(db.order.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ merchantId: 9n, deletedAt: null }) }));
    expect(r.ok && r.data.found.map((f) => f.id)).toEqual(['10']); // 'a2' ≠ 'A2'
    expect(r.ok && r.data.notFound).toEqual(['A2', 'A3']);
    expect(r.ok && r.data.found[0]).toMatchObject({ country: 'SA', total: '250.00', items: [{ sku: 'SA-1', kind: 'primary', quantity: 2 }] });
  });

  it('finds by order id', async () => {
    const { svc, db } = build();
    db.order.findMany.mockResolvedValue([row(10n, null)]);
    const r = await svc.findOrders(9n, { by: 'order_id', values: ['10', '11'] });
    expect(r.ok && r.data.summary).toEqual({ requested: 2, found: 1, notFound: 1 });
    expect(r.ok && r.data.notFound).toEqual(['11']);
  });
});
