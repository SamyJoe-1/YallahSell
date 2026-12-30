import { OrdersService, type Viewer } from './orders.service';

/**
 * `orders.hidden` (151) is read ONLY when the Merchants Orders pages ask for it
 * (`skipHidden`). Every other read must keep building the clause it always built.
 */
type Where = Record<string, unknown>;
type Probe = {
  whereFor(v: Viewer, f: Where): Promise<Where>;
  signature(v: Viewer, f: Where): string;
  rollupScope(v: Viewer, f: Where): unknown;
  neighbors(v: Viewer, id: bigint, skipHidden?: boolean): Promise<unknown>;
};
const findFirst = jest.fn((_args: { where: Where }) => Promise.resolve(null));
const svc = new OrdersService(
  { $queryRaw: () => Promise.resolve([]), order: { findFirst } } as never,
  null as never,
  null as never,
  null as never,
) as unknown as Probe;

const staff: Viewer = { id: 1n, canViewAll: true };

describe('hidden orders', () => {
  it('are left out only when asked', async () => {
    expect(await svc.whereFor(staff, {})).toEqual({ deletedAt: null });
    expect(await svc.whereFor(staff, { skipHidden: false })).toEqual({
      deletedAt: null,
    });
    expect(await svc.whereFor(staff, { skipHidden: true })).toEqual({
      deletedAt: null,
      hidden: false,
    });
  });

  it('stay left out when another filter is excluded', async () => {
    const w = await svc.whereFor(staff, {
      skipHidden: true,
      countryId: 3,
      exclude: ['country'],
    });
    expect(w.AND).toEqual([
      { deletedAt: null, hidden: false },
      { NOT: { countryId: 3 } },
    ]);
  });

  it('have their own cache key and skip the money rollup, which counts them', () => {
    expect(svc.signature(staff, { skipHidden: true })).not.toBe(
      svc.signature(staff, {}),
    );
    expect(svc.rollupScope(staff, { skipHidden: true })).toBeNull();
    expect(svc.rollupScope(staff, {})).not.toBeNull();
  });

  it('are skipped by Prev/Next only when asked', async () => {
    await svc.neighbors(staff, 5n);
    expect(findFirst.mock.calls[0][0].where).not.toHaveProperty('hidden');
    findFirst.mockClear();
    await svc.neighbors(staff, 5n, true);
    expect(findFirst.mock.calls[0][0].where).toHaveProperty('hidden', false);
  });
});
