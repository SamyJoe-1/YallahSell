import { Prisma } from '../prisma/catalog/generated';
import { ApiAccessDataService } from './api-access.data.service';

/** Flattens a tagged-template Prisma.Sql into its SQL text + bound values. */
const render = (q: Prisma.Sql) => ({ sql: q.sql.replace(/\s+/g, ' '), values: q.values });

function build() {
  const calls: Prisma.Sql[] = [];
  const db = {
    $queryRaw: jest.fn((strings: TemplateStringsArray, ...vals: unknown[]) => {
      calls.push(Prisma.sql(strings, ...vals));
      // Count query gets a row; heads query gets none so no follow-up queries run.
      return Promise.resolve(strings.join('').includes('COUNT(DISTINCT') ? [{ n: BigInt(0) }] : []);
    }),
  };
  const cache = { getOrLoad: jest.fn((_k: string, _t: number, loader: () => unknown) => loader()) };
  const svc = new ApiAccessDataService(db as never, cache as never, {} as never);
  return { svc, calls, cache };
}

describe('ApiAccessDataService.marketplace filters', () => {
  it('defaults to marketplace scope with no country/search conditions', async () => {
    const { svc, calls } = build();
    await svc.marketplace(1n, { source: 'marketplace', page: 1 });
    const { sql, values } = render(calls[0]);
    expect(sql).toContain("s.sale_type = 'dropshipping'");
    expect(sql).toContain('product_country_offers');
    expect(sql).not.toContain('c.code =');
    expect(sql).not.toContain('LIKE');
    expect(values).not.toContain(1n);
  });

  it('own scope binds the merchant and skips offers / dropshipping flag', async () => {
    const { svc, calls } = build();
    await svc.marketplace(42n, { source: 'own', page: 1 });
    const { sql, values } = render(calls[0]);
    expect(sql).toContain("s.sale_type = 'wholesale'");
    expect(sql).not.toContain('product_country_offers');
    expect(sql).not.toContain('is_dropshipping');
    expect(values).toContain(42n);
  });

  it('country is upper-cased and bound as a parameter', async () => {
    const { svc, calls } = build();
    await svc.marketplace(1n, { source: 'marketplace', country: 'eg', page: 1 });
    const { sql, values } = render(calls[0]);
    expect(sql).toContain('c.code = ?');
    expect(values).toContain('EG');
  });

  it('search is lower-cased, LIKE-escaped and bound, never inlined', async () => {
    const { svc, calls } = build();
    await svc.marketplace(1n, { source: 'marketplace', search: "  50%_Off'; DROP", page: 1 });
    const { sql, values } = render(calls[0]);
    expect(sql).not.toContain('DROP');
    expect(values).toContain("%50\\%\\_off'; drop%");
    expect(values).toContain("50\\%\\_off'; drop%");
  });

  it('cache key separates source, merchant, country, search and page', async () => {
    const { svc, cache } = build();
    await svc.marketplace(7n, { source: 'own', country: 'eg', search: 'Shoe', page: 2 });
    await svc.marketplace(7n, { source: 'marketplace', page: 2 });
    const keys = cache.getOrLoad.mock.calls.map((c) => c[0]);
    expect(keys[0]).toBe('apiacc:mkt:own:7:EG:shoe:2');
    expect(keys[1]).toBe('apiacc:mkt:mp:*::2');
  });

  it('clamps page to 1..5000', async () => {
    const { svc, cache } = build();
    await svc.marketplace(1n, { source: 'marketplace', page: 99999 });
    await svc.marketplace(1n, { source: 'marketplace', page: -3 });
    expect(cache.getOrLoad.mock.calls.map((c) => c[0])).toEqual([
      'apiacc:mkt:mp:*::5000',
      'apiacc:mkt:mp:*::1',
    ]);
  });
});
