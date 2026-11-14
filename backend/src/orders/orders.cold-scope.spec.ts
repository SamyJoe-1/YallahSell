import { InHouseMerchantsService } from '../settings/in-house-merchants.service';
import { OrdersService, type Viewer } from './orders.service';

/**
 * Cold Orders partition. `whereFor`/`signature` are private and pure (they read
 * nothing from the injected services), so the service is built with null deps.
 */
type Probe = {
  whereFor(v: Viewer, f: Record<string, unknown>): Promise<Record<string, unknown>>;
  signature(v: Viewer, f: Record<string, unknown>): string;
};
const svc = new OrdersService(
  null as never,
  null as never,
  null as never,
  null as never,
) as unknown as Probe;

const ids = [5212n, 5485n, 5921n];
const staff = (mode?: 'only' | 'exclude'): Viewer => ({
  id: 1n,
  canViewAll: true,
  cold: mode ? { mode, ids } : null,
});

describe('in-house merchant id parsing', () => {
  it('parses, de-duplicates and sorts', () => {
    expect(InHouseMerchantsService.parse('5921, 5212,5485 ,5212')).toEqual(ids);
  });
  it('empty text clears the list', () => {
    expect(InHouseMerchantsService.parse('  ')).toEqual([]);
  });
  it.each(['5212,abc', '12.5', '-3', '0', '5212;;x'])('rejects %p', (t) => {
    expect(() => InHouseMerchantsService.parse(t)).toThrow();
  });
});

describe('Cold Orders partition (whereFor)', () => {
  it('normal queue excludes the in-house merchants', async () => {
    const w = await svc.whereFor(staff('exclude'), {});
    expect(w.AND).toContainEqual({ merchantId: { notIn: ids } });
  });

  it('cold queue is only the in-house merchants', async () => {
    const w = await svc.whereFor(staff('only'), {});
    expect(w.AND).toContainEqual({ merchantId: { in: ids } });
  });

  it('an empty list excludes nothing, but cold shows nobody', async () => {
    const none: Viewer = { id: 1n, canViewAll: true, cold: { mode: 'exclude', ids: [] } };
    expect((await svc.whereFor(none, {})).AND).toBeUndefined();
    const cold: Viewer = { id: 1n, canViewAll: true, cold: { mode: 'only', ids: [] } };
    expect((await svc.whereFor(cold, {})).AND).toContainEqual({ merchantId: { in: [] } });
  });

  it('a picked Marketer filter cannot override the partition', async () => {
    const w = await svc.whereFor(staff('exclude'), { merchantId: '5212' });
    expect(w.AND).toContainEqual({ merchantId: { notIn: ids } });
    expect(w.merchantId).toBe(5212n);
  });

  it('several Marketers become one IN, unioned with merchantId and deduped', async () => {
    const w = await svc.whereFor(staff('exclude'), {
      merchantIds: ['9', '5212', 'x'],
      merchantId: '9',
    });
    expect(w.AND).toContainEqual({ merchantId: { notIn: ids } });
    expect(w.merchantId).toEqual({ in: [9n, 5212n] });
  });

  it('search and product filters ride the same AND list', async () => {
    const w = await svc.whereFor(staff('exclude'), { search: 'ali', productIds: [7] });
    expect(w.AND).toHaveLength(3);
  });

  it('no partition for a viewer without one, or without viewAll', async () => {
    expect((await svc.whereFor(staff(), {})).AND).toBeUndefined();
    const merchant: Viewer = { id: 5212n, canViewAll: false, cold: { mode: 'exclude', ids } };
    const w = await svc.whereFor(merchant, {});
    expect(w.AND).toBeUndefined();
    expect(w.OR).toEqual([{ merchantId: 5212n }, { agentId: 5212n }]);
  });

  it("a merchant's search cannot widen past his own rows", async () => {
    const merchant: Viewer = { id: 9n, canViewAll: false };
    const w = await svc.whereFor(merchant, { search: '90053' });
    expect(w.OR).toEqual([{ merchantId: 9n }, { agentId: 9n }]);
    expect(w.AND).toHaveLength(1);
  });
});

describe('cache signature', () => {
  it('differs between normal, cold and unpartitioned, and tracks the ids', () => {
    const a = svc.signature(staff('exclude'), {});
    const b = svc.signature(staff('only'), {});
    const c = svc.signature(staff(), {});
    expect(new Set([a, b, c]).size).toBe(3);
    const other: Viewer = { id: 1n, canViewAll: true, cold: { mode: 'exclude', ids: [1n] } };
    expect(svc.signature(other, {})).not.toBe(a);
  });
});
