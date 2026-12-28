import { OrdersService, type Viewer } from './orders.service';
import { OrdersResolver } from './orders.resolver';

/**
 * `exclude` — the named filters are turned into exclusions. Absent = the normal
 * queue, byte for byte. Same null-deps probe as `orders.cold-scope.spec.ts`;
 * the db stub only serves the AWB lookup a search term triggers.
 */
type Where = Record<string, unknown>;
type Probe = {
  whereFor(v: Viewer, f: Where): Promise<Where>;
  signature(v: Viewer, f: Where): string;
  rollupScope(v: Viewer, f: Where): unknown;
  prefixMap(): Promise<Map<number, unknown>>;
};
const svc = new OrdersService(
  { $queryRaw: () => Promise.resolve([]) } as never,
  null as never,
  null as never,
  null as never,
) as unknown as Probe;
svc.prefixMap = () => Promise.resolve(new Map([[4, { prefix: 'C', suffix: null }]]));

const staff: Viewer = { id: 1n, canViewAll: true };
const merchant: Viewer = { id: 9n, canViewAll: false };

describe('without exclude nothing changes', () => {
  it.each([undefined, null, []])('exclude = %p is the normal filter', async (exclude) => {
    const f = { countryId: 3, agentId: '7', search: 'ali', productIds: [5] };
    expect(await svc.whereFor(merchant, { ...f, exclude })).toEqual(await svc.whereFor(merchant, f));
    expect(svc.signature(merchant, { ...f, exclude })).toBe(svc.signature(merchant, f));
    expect(svc.rollupScope(staff, { countryId: 3, exclude })).not.toBeNull();
  });
});

describe('exclude', () => {
  it('excludes each filter on its own', async () => {
    const w = await svc.whereFor(staff, {
      countryId: 3,
      productIds: [5],
      exclude: ['country', 'product'],
    });
    expect(w.AND).toEqual([
      { deletedAt: null },
      { NOT: { countryId: 3 } },
      { NOT: { AND: [{ items: { some: { productId: { in: [5] } } } }] } },
    ]);
  });

  it('keeps rows where an excluded nullable column is empty', async () => {
    const w = await svc.whereFor(staff, { agentId: '7', exclude: ['agent'] });
    expect(w.AND).toContainEqual({
      NOT: { AND: [{ agentId: 7n }, { agentId: { not: null } }] },
    });
  });

  it('excluding "Unassigned" keeps only orders that have an agent', async () => {
    const w = await svc.whereFor(staff, { unassigned: true, exclude: ['agent'] });
    expect(w.AND).toContainEqual({ NOT: { agentId: null } });
  });

  it('guards the nullable arms inside a search too', async () => {
    const w = await svc.whereFor(staff, { search: 'C8000', exclude: ['search'] });
    const text = JSON.stringify(w, (_k, v: unknown) => (typeof v === 'bigint' ? String(v) : v));
    for (const col of ['reference', 'feeProfileId', 'dropProfileId']) {
      expect(text).toContain(`{"${col}":{"not":null}}`);
    }
  });

  it('leaves filters that are not named, and the date window, as filters', async () => {
    const f = { statuses: ['pending'], agentId: '7', dateFrom: '2026-01-01', datePreset: 'custom' };
    const w = await svc.whereFor(staff, { ...f, countryId: 3, exclude: ['country'] });
    expect(w.AND).toEqual([await svc.whereFor(staff, f), { NOT: { countryId: 3 } }]);
  });

  it('a named filter with no value excludes nothing', async () => {
    const w = await svc.whereFor(staff, { exclude: ['country', 'search', 'status'] });
    expect(w).toEqual({ deletedAt: null });
  });

  it('never reverses who can see what', async () => {
    const mine = await svc.whereFor(merchant, { merchantId: '9', exclude: ['merchant'] });
    expect((mine.AND as Where[])[0]).toEqual(await svc.whereFor(merchant, {}));

    const agency: Viewer = { id: 2n, canViewAll: false, agency: { ids: [2n, 3n], token: 'a2' } };
    const theirs = await svc.whereFor(agency, { merchantId: '3', exclude: ['merchant'] });
    expect((theirs.AND as Where[])[0]).toEqual(await svc.whereFor(agency, {}));

    const queue: Viewer = { ...staff, cold: { mode: 'exclude', ids: [5n] } };
    const all = await svc.whereFor(queue, { countryId: 3, exclude: ['country'] });
    expect((all.AND as Where[])[0]).toEqual(await svc.whereFor(queue, {}));
  });

  it('has its own cache key and never uses the money rollup', () => {
    const f = { countryId: 3 };
    const key = svc.signature(staff, { ...f, exclude: ['country', 'agent'] });
    expect(key).not.toBe(svc.signature(staff, f));
    expect(key).toBe(svc.signature(staff, { ...f, exclude: ['agent', 'country'] }));
    expect(svc.rollupScope(staff, { ...f, exclude: ['country'] })).toBeNull();
  });
});

describe('staff Agency filter', () => {
  const apply = async (args: Where): Promise<Where> => {
    const self = { scope: { idsOfAgency: () => Promise.resolve({ ids: [2n, 3n] }) } };
    const proto = OrdersResolver.prototype as unknown as {
      applyAgencyFilter(this: unknown, v: Viewer, a: Where): Promise<void>;
    };
    await proto.applyAgencyFilter.call(self, staff, args);
    return args;
  };

  it('normally intersects with the picked merchants', async () => {
    expect((await apply({ agencyId: '2', merchantIds: ['3', '8'] })).merchantIds).toEqual(['3']);
  });

  it('when excluded, both the agency and the picked merchants are left out', async () => {
    const a = await apply({ agencyId: '2', merchantIds: ['3', '8'], exclude: ['merchant'] });
    expect([...(a.merchantIds as string[])].sort()).toEqual(['2', '3', '8']);
  });
});
