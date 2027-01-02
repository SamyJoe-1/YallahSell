import { DatePreset } from '../admin/admin.args';
import { resolveDateWindow } from '../admin/admin.util';
import { OrdersService, type Viewer } from './orders.service';

/** "Last 90 days" is the default window of the Orders pages. */
type Probe = {
  signature(v: Viewer, f: Record<string, unknown>): string;
  rollupScope(v: Viewer, f: Record<string, unknown>): unknown;
};
const svc = new OrdersService(
  null as never,
  null as never,
  null as never,
  null as never,
) as unknown as Probe;
const staff: Viewer = { id: 1n, canViewAll: true };
const last90 = { datePreset: DatePreset.last_90 };

describe('date preset "last_90"', () => {
  afterEach(() => jest.useRealTimers());

  it('is today plus the 89 days before it, across a new year', () => {
    const w = resolveDateWindow(
      DatePreset.last_90,
      undefined,
      undefined,
      new Date(2027, 0, 1, 15, 30),
    );
    expect(w.gte).toEqual(new Date(2026, 9, 4));
    expect(w.lt).toEqual(new Date(2027, 0, 2));
  });

  it('stays on the fast money totals', () => {
    expect(svc.rollupScope(staff, last90)).not.toBeNull();
  });

  it('gets a new cache key each day, and no other preset changes', () => {
    jest.useFakeTimers().setSystemTime(new Date(2027, 0, 1, 23, 59));
    const before = svc.signature(staff, last90);
    const all = svc.signature(staff, { datePreset: DatePreset.all });
    jest.setSystemTime(new Date(2027, 0, 2, 0, 1));
    expect(svc.signature(staff, last90)).not.toBe(before);
    expect(svc.signature(staff, { datePreset: DatePreset.all })).toBe(all);
  });
});
