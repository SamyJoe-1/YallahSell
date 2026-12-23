import { ORDER_STATUSES, ORDER_TYPES } from './order-status';
import { OrdersService, type Viewer } from './orders.service';

/**
 * The "Finished" option of the Status filter must select exactly the orders the
 * queue draws the ✓ on. The ✓ comes from the real `list()`, the filter from the
 * real `whereFor()`; every combination of the columns either one reads is tried.
 */
type Row = Record<string, unknown>;
type Where = Record<string, unknown>;
type Probe = {
  whereFor(v: Viewer, f: Where): Promise<Where>;
  signature(v: Viewer, f: Where): string;
  rollupScope(v: Viewer, f: Where): unknown;
  prefixMap(): Promise<Map<number, unknown>>;
  finBadgesFor(): Promise<Map<string, unknown>>;
  list(v: Viewer, f: Where): Promise<{ rows: Array<{ id: string; finishedAt: string | null }> }>;
};

const at = new Date('2026-01-02T00:00:00Z');
const bools = [true, false];
const orders: Row[] = [];
for (const type of ORDER_TYPES)
  for (const status of ORDER_STATUSES)
    for (const payment of ['unpaid', 'paid', 'refunded'])
      for (const financeManaged of bools)
        for (let bits = 0; bits < 64; bits++) {
          const stamp = (i: number): Date | null => (bits & (1 << i) ? at : null);
          orders.push({
            id: BigInt(orders.length + 1),
            type,
            status,
            payment,
            financeManaged,
            confirmedAt: stamp(0),
            cancelledAt: stamp(1),
            closedAt: stamp(2),
            deliveredAt: stamp(3),
            returnedAt: stamp(4),
            paidAt: stamp(5),
            deletedAt: null,
            merchantId: 9n,
            agentId: null,
            grandTotal: { toFixed: () => '1.00', toString: () => '1.00' },
            finalTotal: null,
            currencyCode: 'USD',
            createdAt: at,
            updatedAt: at,
          });
        }

/** The few Prisma operators the status part of the WHERE uses; others throw. */
function matches(row: Row, where: Where): boolean {
  return Object.entries(where).every(([key, cond]) => {
    if (key === 'AND') return (cond as Where[]).every((w) => matches(row, w));
    if (key === 'OR') return (cond as Where[]).some((w) => matches(row, w));
    if (key === 'NOT') return !matches(row, cond as Where);
    if (!(key in row)) throw new Error(`unexpected column ${key}`);
    if (cond === null || typeof cond !== 'object') return row[key] === cond;
    return Object.entries(cond).every(([op, v]) => {
      if (op === 'not') return row[key] !== v;
      if (op === 'in') return (v as unknown[]).includes(row[key]);
      throw new Error(`unexpected operator ${op}`);
    });
  });
}

const svc = new OrdersService(
  {
    order: {
      count: () => Promise.resolve(orders.length),
      findMany: () => Promise.resolve(orders),
    },
    orderItem: { findMany: () => Promise.resolve([]) },
    country: { findMany: () => Promise.resolve([]) },
    orderFinalPriceRequest: { findMany: () => Promise.resolve([]) },
  } as never,
  {
    getOrLoad: (_k: string, _t: number, load: () => Promise<unknown>) => load(),
    mgetStrings: () => Promise.resolve([]),
  } as never,
  null as never,
  null as never,
) as unknown as Probe;
svc.prefixMap = () => Promise.resolve(new Map());
svc.finBadgesFor = () => Promise.resolve(new Map());

const staff: Viewer = { id: 1n, canViewAll: true };
const select = async (f: Where): Promise<string[]> => {
  const where = await svc.whereFor(staff, f);
  return orders.filter((o) => matches(o, where)).map((o) => String(o.id));
};

describe('Finished in the Status filter', () => {
  let ticked: Set<string>;
  beforeAll(async () => {
    const { rows } = await svc.list(staff, {});
    ticked = new Set(rows.filter((r) => r.finishedAt).map((r) => r.id));
  });

  it('selects exactly the orders that carry the ✓', async () => {
    expect(ticked.size).toBeGreaterThan(0);
    expect(await select({ finished: true })).toEqual([...ticked]);
  });

  it('adds to the real statuses picked beside it', async () => {
    const statuses = ['pending', 'confirmed'];
    const expected = orders
      .filter((o) => ticked.has(String(o.id)) || statuses.includes(o.status as string))
      .map((o) => String(o.id));
    expect(await select({ finished: true, statuses })).toEqual(expected);
  });

  it('finishedOnly needs BOTH the status and the ✓ (a status card + Finished)', async () => {
    for (const statuses of [['confirmed'], ['delivered'], ['wfd', 'dip']]) {
      const expected = orders
        .filter((o) => ticked.has(String(o.id)) && statuses.includes(o.status as string))
        .map((o) => String(o.id));
      expect(await select({ finishedOnly: true, statuses })).toEqual(expected);
      const open = await select({ finishedOnly: true, statuses, exclude: ['finished'] });
      expect(open).toEqual(
        orders
          .filter((o) => !ticked.has(String(o.id)) && statuses.includes(o.status as string))
          .map((o) => String(o.id)),
      );
    }
  });

  it('Not Finished is every other order, alone or beside a status or a card', async () => {
    const pick = (keep: (o: Row) => boolean): string[] =>
      orders.filter(keep).map((o) => String(o.id));
    const open = (o: Row): boolean => !ticked.has(String(o.id));
    expect(await select({ finished: false })).toEqual(pick(open));
    expect(await select({ finished: false, statuses: ['delivered'] })).toEqual(
      pick((o) => open(o) || o.status === 'delivered'),
    );
    expect(await select({ finishedOnly: false, statuses: ['delivered'] })).toEqual(
      pick((o) => open(o) && o.status === 'delivered'),
    );
    const keys = [{}, { finished: true }, { finished: false }, { finishedOnly: true }, { finishedOnly: false }];
    expect(new Set(keys.map((f) => svc.signature(staff, f))).size).toBe(keys.length);
    expect(svc.rollupScope(staff, { finished: false })).toBeNull();
    expect(svc.rollupScope(staff, { finishedOnly: false })).toBeNull();
  });

  it('is excluded together with the rest of the status filter', async () => {
    const left = await select({ finished: true, exclude: ['status'] });
    expect(left).toHaveLength(orders.length - ticked.size);
    expect(left.some((id) => ticked.has(id))).toBe(false);
  });

  it('has its own cache key, and never uses the per-status money rollup', () => {
    expect(svc.signature(staff, { finished: true })).not.toBe(svc.signature(staff, {}));
    expect(svc.rollupScope(staff, {})).not.toBeNull();
    expect(svc.rollupScope(staff, { finished: true })).toBeNull();
    expect(svc.signature(staff, { finishedOnly: true })).not.toBe(svc.signature(staff, {}));
    expect(svc.signature(staff, { finishedOnly: true })).not.toBe(
      svc.signature(staff, { finished: true }),
    );
    expect(svc.rollupScope(staff, { finishedOnly: true })).toBeNull();
  });

  it('changes nothing when it is not picked', async () => {
    for (const finished of [undefined, null]) {
      const f = { statuses: ['wfd', 'dip'] };
      expect(await svc.whereFor(staff, { ...f, finished })).toEqual(await svc.whereFor(staff, f));
      expect(svc.signature(staff, { ...f, finished })).toBe(svc.signature(staff, f));
    }
  });
});
