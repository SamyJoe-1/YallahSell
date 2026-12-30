import { AdminMerchantStatsService } from './admin.merchant-stats';
import type { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import type { CacheService } from '../cache/cache.service';

describe('AdminMerchantStatsService', () => {
  const queries: unknown[][] = [];
  const texts: string[] = [];
  const db = {
    $queryRaw: (sql: { values: unknown[]; sql: string }) => {
      texts.push(sql.sql);
      queries.push(sql.values);
      return Promise.resolve([
        { merchant_id: 7n, orders48h: '20', orders30d: 360n, delivered: '4' },
      ]);
    },
  } as unknown as CatalogPrismaService;
  const cache = {
    version: () => Promise.resolve(1),
    getOrLoad: (_k: string, _t: number, load: () => Promise<unknown>) => load(),
  } as unknown as CacheService;
  const service = new AdminMerchantStatsService(db, cache, {
    ids: () => Promise.resolve([5n]),
  } as never);

  beforeAll(() =>
    jest.useFakeTimers({ now: new Date('2026-12-12T09:30:00Z') }),
  );
  afterAll(() => jest.useRealTimers());

  it('counts a rolling 48h and the calendar days of "Last 30 days"', async () => {
    queries.length = 0;
    await service.stats(['7']);
    const dates = queries[0]
      .filter((v): v is Date => v instanceof Date)
      .map((d) => d.toISOString());
    expect(dates).toEqual([
      '2026-12-10T09:00:00.000Z',
      '2026-11-13T00:00:00.000Z',
      '2026-11-13T00:00:00.000Z',
    ]);
  });

  it('all time drops the 30-day bound from the rows counted', async () => {
    queries.length = 0;
    await service.stats(['7'], true);
    // 48h, and the 30d count the pace still reports; no WHERE bound.
    expect(queries[0].filter((v) => v instanceof Date)).toHaveLength(2);
  });

  it('gives a merchant with no orders a zero row', async () => {
    const [busy, quiet] = await service
      .stats(['7', '8'])
      .then((rows) => [
        rows.find((r) => r.merchantId === '7'),
        rows.find((r) => r.merchantId === '8'),
      ]);
    expect(busy).toMatchObject({ orders48h: 20, orders30d: 360, delivered: 4 });
    expect(quiet).toMatchObject({ orders48h: 0, orders30d: 0 });
  });

  it('aggregates every merchant when no page is given', async () => {
    const rows = await service.all();
    expect(rows.map((r) => [r.merchantId, r.orders48h])).toEqual([['7', 20]]);
  });

  it('asks nothing for an empty page', async () => {
    const before = queries.length;
    expect(await service.stats([])).toEqual([]);
    expect(queries.length).toBe(before);
  });

  it('counts an agent by who holds the order and when it was assigned', async () => {
    await service.stats(['7'], false, 'agent');
    const [sql, calls, worked, waiting] = texts.slice(-4);
    // Worked: by who called today, never by who holds the order.
    expect(worked).toContain('GROUP BY c.agent_id');
    expect(worked).not.toContain('o.agent_id');
    // Waiting: theirs, still unconfirmed, no call of theirs today.
    expect(waiting).toContain(
      "o.status IN ('pending','processing','no_answer')",
    );
    expect(waiting).toContain('NOT EXISTS');
    expect(waiting).toContain('c.agent_id = o.agent_id');
    expect(waiting).toContain('o.deleted_at IS NULL');
    // Both split off the company accounts' (cold) orders.
    expect(waiting).toContain('SUM(o.merchant_id IN (');
    expect(worked).toContain('CASE WHEN o.merchant_id IN (');
    expect(calls).toContain('FROM order_contacts');
    expect(calls).toContain("c.channel = 'phone'");
    expect(sql).toContain('GROUP BY o.agent_id');
    expect(sql).toContain('o.assigned_at >=');
    expect(sql).not.toContain('o.merchant_id');
  });

  it("counts an agent's orders and calls from the start of today", async () => {
    queries.length = 0;
    await service.stats(['7'], false, 'agent');
    const [orders, calls] = queries;
    const midnight = new Date(2026, 11, 12);
    expect(orders).toContainEqual(midnight);
    expect(calls).toContainEqual(midnight);
  });

  describe('agents under the date filter', () => {
    const gte = new Date('2026-12-11T00:00:00Z');
    const lt = new Date('2026-12-12T00:00:00Z');
    const run = async (field: 'calls' | 'created') => {
      texts.length = 0;
      queries.length = 0;
      const [row] = await service.agentsInWindow(['7'], { gte, lt, field });
      return row;
    };
    const windowed = () =>
      texts.filter((_t, i) =>
        queries[i].some((v) => v instanceof Date && +v === +lt),
      );

    it('"calls" follows the calls made in the window, by who made them', async () => {
      const row = await run('calls');
      const [figures, calls, worked, waiting] = windowed();
      expect(figures).toContain('SELECT DISTINCT c.agent_id, c.order_id');
      expect(figures).toContain('GROUP BY p.agent_id');
      expect(calls).toContain('c.occurred_at <');
      expect(worked).toContain('c.occurred_at <');
      // Theirs before the day ended, and still open at that point.
      expect(waiting).toContain('COALESCE(o.assigned_at, o.created_at) <');
      expect(waiting).toContain('COALESCE(o.confirmed_at, o.cancelled_at) >=');
      expect(waiting).toContain('c.occurred_at <');
      // The rolling counts are untouched by the window.
      expect(row).toMatchObject({ merchantId: '7', orders48h: 20 });
    });

    it('another date type picks the orders; any call on them counts', async () => {
      await run('created');
      const [figures, , worked, waiting] = windowed();
      for (const sql of [figures, worked, waiting]) {
        expect(sql).toContain('o.created_at >=');
        expect(sql).toContain('o.created_at <');
        expect(sql).not.toContain('c.occurred_at');
      }
      expect(figures).toContain('GROUP BY o.agent_id');
      expect(waiting).toContain(
        "o.status IN ('pending','processing','no_answer')",
      );
    });
  });
});
