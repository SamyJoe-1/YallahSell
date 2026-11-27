import {
  assertMember,
  cacheToken,
  decideKind,
  inScope,
  MerchantScope,
  narrow,
  prismaIn,
  sqlIn,
} from './merchant-scope';

const KEYS = { all: 'orders.viewAll', agency: 'orders.viewAgency', self: 'orders.view' };
const agency = (ids: number[], ver = 1): MerchantScope => ({
  kind: 'agency',
  agencyId: 10n,
  ids: ids.map(BigInt),
  ver,
});

describe('decideKind', () => {
  it('staff', () => expect(decideKind(new Set([KEYS.all]), KEYS, false)).toBe('all'));
  it('active agency', () =>
    expect(decideKind(new Set([KEYS.agency, KEYS.self]), KEYS, true)).toBe('agency'));
  it('inactive agency falls back to self', () =>
    expect(decideKind(new Set([KEYS.agency, KEYS.self]), KEYS, false)).toBe('self'));
  it('merchant', () => expect(decideKind(new Set([KEYS.self]), KEYS, false)).toBe('self'));
  it('no key is forbidden', () => expect(decideKind(new Set(), KEYS, true)).toBe('forbidden'));
  it('agency key alone, inactive, no self key is forbidden', () =>
    expect(decideKind(new Set([KEYS.agency]), KEYS, false)).toBe('forbidden'));
  it('self key omitted on the surface => forbidden for a plain merchant', () =>
    expect(decideKind(new Set(['x']), { all: 'a', agency: 'b' }, false)).toBe('forbidden'));
});

describe('narrow', () => {
  it('no filter keeps scope', () => expect(narrow(agency([1, 2]))).toEqual(agency([1, 2])));
  it('subset', () => expect(narrow(agency([1, 2, 3]), [2n, 3n])).toEqual(agency([2, 3])));
  it('disjoint => empty (a foreign id never survives)', () =>
    expect(narrow(agency([1, 2]), [99n])).toBe('empty'));
  it('partial overlap drops the foreign id', () =>
    expect(narrow(agency([1, 2]), [2n, 99n])).toEqual(agency([2])));
  it('self', () => {
    const s: MerchantScope = { kind: 'self', id: 5n };
    expect(narrow(s, [5n])).toEqual(s);
    expect(narrow(s, [6n])).toBe('empty');
  });
  it('staff unchanged', () => expect(narrow({ kind: 'all' }, [7n])).toEqual({ kind: 'all' }));
});

describe('inScope / assertMember', () => {
  it('agency membership', () => {
    expect(inScope(agency([1, 2]), 2n)).toBe(true);
    expect(inScope(agency([1, 2]), 3n)).toBe(false);
    expect(inScope(agency([1, 2]), null)).toBe(false);
  });
  it('throws not-found for outsiders', () => {
    expect(() => assertMember(agency([1]), 2n, 'Order')).toThrow('Order not found');
    expect(() => assertMember(agency([1]), 1n)).not.toThrow();
    expect(() => assertMember({ kind: 'all' }, 123n)).not.toThrow();
  });
});

describe('cacheToken', () => {
  it('distinct per kind, per agency and per version', () => {
    const tokens = new Set([
      cacheToken({ kind: 'all' }),
      cacheToken({ kind: 'self', id: 10n }),
      cacheToken(agency([1], 1)),
      cacheToken(agency([1], 2)),
      cacheToken({ kind: 'agency', agencyId: 11n, ids: [1n], ver: 1 }),
    ]);
    expect(tokens.size).toBe(5);
  });
});

describe('prismaIn / sqlIn', () => {
  it('prisma', () => {
    expect(prismaIn({ kind: 'all' }, 'merchantId')).toEqual({});
    expect(prismaIn({ kind: 'self', id: 3n }, 'merchantId')).toEqual({ merchantId: 3n });
    expect(prismaIn(agency([1, 2]), 'merchantId')).toEqual({ merchantId: { in: [1n, 2n] } });
  });
  it('sql', () => {
    expect(sqlIn({ kind: 'all' }, 'o.merchant_id').sql).toBe('1 = 1');
    expect(sqlIn({ kind: 'self', id: 3n }, 'o.merchant_id').sql).toBe('o.merchant_id = ?');
    expect(sqlIn(agency([1, 2]), 'o.merchant_id').sql).toBe('o.merchant_id IN (?,?)');
  });
});
