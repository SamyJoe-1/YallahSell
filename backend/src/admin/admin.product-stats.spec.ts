import { AdminProductStatsService } from './admin.product-stats';
import type { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import type { CacheService } from '../cache/cache.service';

describe('AdminProductStatsService', () => {
  const queries: Array<{ text: string; values: unknown[] }> = [];
  const db = {
    $queryRaw: (sql: { sql: string; values: unknown[] }) => {
      queries.push({ text: sql.sql, values: sql.values });
      if (sql.sql.includes('order_stock_moves')) {
        return Promise.resolve([{ product_id: 1, net: '-7' }]);
      }
      if (sql.sql.includes('currency_symbol')) {
        const row = (code: string, value: string, units: string) => ({
          product_id: 1,
          currency_code: code,
          currency_symbol: null,
          value,
          units,
        });
        return Promise.resolve([row('KWD', '30', '2'), row('SAR', '500', '5')]);
      }
      return Promise.resolve([
        { product_id: 1, orders48h: 20n, orders30d: 360n, orders_total: 900n },
      ]);
    },
  } as unknown as CatalogPrismaService;
  const cache = {
    version: () => Promise.resolve(1),
    getOrLoad: (_k: string, _t: number, load: () => Promise<unknown>) => load(),
  } as unknown as CacheService;
  const service = new AdminProductStatsService(db, cache);
  const dates = () =>
    queries
      .flatMap((q) => q.values)
      .filter((v): v is Date => v instanceof Date)
      .map((d) => d.toISOString().slice(0, 13));

  beforeAll(() => jest.useFakeTimers({ now: new Date('2026-12-12T09:30:00Z') }));
  afterAll(() => jest.useRealTimers());
  beforeEach(() => (queries.length = 0));

  it('windows: 48h rolling, 30 and 7 calendar days', async () => {
    await service.stats([1], false);
    expect(new Set(dates())).toEqual(
      new Set([
        '2026-12-10T09', // 48h
        '2026-11-13T00', // 30 days
        '2026-12-06T00', // 7 days
      ]),
    );
  });

  it('all time keeps only the 48h bound', async () => {
    await service.stats([1], true);
    const moves = queries.find((q) => q.text.includes('order_stock_moves'))!;
    expect(moves.values).toEqual([1]);
    expect(dates()).not.toContain('2026-12-06T00');
  });

  it('nets stock, averages the sold price per currency, most sold first', async () => {
    const [sold, unsold] = await service.stats([1, 2], false);
    expect(sold).toMatchObject({ orders48h: 20, stockNet: -7 });
    expect(sold.selling.map((s) => [s.currencySymbol, s.price])).toEqual([
      ['SAR', '100.00'],
      ['KWD', '15.00'],
    ]);
    expect(unsold).toMatchObject({ orders48h: 0, stockNet: 0, selling: [] });
  });
});
