import { DatePreset } from '../admin/admin.args';
import { resolveDateWindow } from '../admin/admin.util';
import { OrderDateFieldGql } from './orders.models';
import { OrdersService, type Viewer } from './orders.service';

/**
 * Date type "Calls": the window matches orders with at least one contact inside
 * it (`order_contacts.occurred_at`). Every other date type must keep building
 * the exact clause it always built.
 */
type Where = Record<string, unknown>;
type Probe = {
  whereFor(v: Viewer, f: Where): Promise<Where>;
  signature(v: Viewer, f: Where): string;
  rollupScope(v: Viewer, f: Where): unknown;
};
const svc = new OrdersService(
  { $queryRaw: () => Promise.resolve([]) } as never,
  null as never,
  null as never,
  null as never,
) as unknown as Probe;

const staff: Viewer = { id: 1n, canViewAll: true };
const merchant: Viewer = { id: 9n, canViewAll: false };
const agency: Viewer = {
  id: 5n,
  canViewAll: false,
  agency: { ids: [11n, 12n], token: 'ag5' },
};

const day = {
  datePreset: DatePreset.custom,
  dateFrom: '2026-12-27',
  dateTo: '2026-12-27',
};
const window = resolveDateWindow(DatePreset.custom, '2026-12-27', '2026-12-27');
const calls = { some: { occurredAt: { gte: window.gte, lt: window.lt } } };

describe('date type "calls"', () => {
  it('matches orders with a call inside the window', async () => {
    const w = await svc.whereFor(staff, { ...day, dateField: 'calls' });
    expect(w).toEqual({ deletedAt: null, contacts: calls });
  });

  it('"yesterday" is exactly yesterday', async () => {
    const y = resolveDateWindow(DatePreset.yesterday);
    const w = await svc.whereFor(staff, {
      datePreset: DatePreset.yesterday,
      dateField: 'calls',
    });
    expect(w.contacts).toEqual({
      some: { occurredAt: { gte: y.gte, lt: y.lt } },
    });
  });

  it('supports an open-ended window', async () => {
    const w = await svc.whereFor(staff, {
      datePreset: DatePreset.custom,
      dateFrom: '2026-12-27',
      dateField: 'calls',
    });
    expect(w.contacts).toEqual({ some: { occurredAt: { gte: window.gte } } });
  });

  it('without a window it filters nothing', async () => {
    expect(await svc.whereFor(staff, { dateField: 'calls' })).toEqual({
      deletedAt: null,
    });
  });

  it.each([
    ['merchant', merchant],
    ['agency', agency],
  ])('only narrows what a %s may see', async (_name, viewer) => {
    const scope = await svc.whereFor(viewer, {});
    const w = await svc.whereFor(viewer, { ...day, dateField: 'calls' });
    expect(w).toEqual({ ...scope, contacts: calls });
  });

  it('sits beside the other filters without replacing them', async () => {
    const f = {
      status: 'processing',
      countryId: 3,
      agentId: '7',
      callCount: '2',
      search: 'ali',
      productIds: [5],
    };
    const base = await svc.whereFor(merchant, f);
    const w = await svc.whereFor(merchant, {
      ...f,
      ...day,
      dateField: 'calls',
    });
    expect(w).toEqual({ ...base, contacts: calls });
  });

  it('keeps the window when another filter is excluded', async () => {
    const w = await svc.whereFor(staff, {
      ...day,
      dateField: 'calls',
      countryId: 3,
      exclude: ['country'],
    });
    expect(w.AND).toEqual([
      { deletedAt: null, contacts: calls },
      { NOT: { countryId: 3 } },
    ]);
  });

  it('is ignored for picked rows, like every date window', async () => {
    const w = await svc.whereFor(staff, {
      ...day,
      dateField: 'calls',
      ids: ['42'],
    });
    expect(w).toEqual({ deletedAt: null, id: { in: [42n] } });
  });

  it('has its own cache key and never uses the created-date rollup', () => {
    const f = { ...day, dateField: 'calls' };
    expect(svc.signature(staff, f)).not.toBe(svc.signature(staff, day));
    expect(svc.rollupScope(staff, f)).toBeNull();
    expect(svc.rollupScope(staff, day)).not.toBeNull();
  });

  it('is offered by the API', () => {
    expect(Object.values(OrderDateFieldGql)).toContain('calls');
  });
});

describe('the other date types are unchanged', () => {
  it.each([
    [undefined, 'createdAt'],
    ['created', 'createdAt'],
    ['updated', 'updatedAt'],
    ['confirmed', 'confirmedAt'],
    ['assigned', 'assignedAt'],
    ['delivered', 'deliveredAt'],
    ['cancelled', 'cancelledAt'],
  ])('%s filters orders.%s', async (dateField, column) => {
    const w = await svc.whereFor(staff, { ...day, dateField });
    expect(w).toEqual({
      deletedAt: null,
      [column]: { gte: window.gte, lt: window.lt },
    });
  });
});
