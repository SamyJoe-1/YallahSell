/**
 * `OrdersService.quickSearch` — the dashboard navbar omni-search.
 *
 * The rule under test is the ROUTING: the term's shape decides which section
 * runs, and each section only ever matches its own fields.
 *
 *   pure digits              → orders (id / phone / numeric ref) AND
 *                              products by numeric SKU code — a real SKU code
 *                              can be all-digits, so this arm must not be
 *                              skipped
 *   phone-shaped / CS-ref    → orders only
 *   other dash-code          → products only (SKU)
 *   plain text               → both, but orders by client name only and
 *                              products by title / description / SKU only
 *
 * Also pinned: the 2-char floor, the `orders.viewAll` scope AND-ing, the hard
 * 6-per-side cap, and the client-facing shape (money as a string, per-order
 * thumbnail from the first primary line).
 */
process.env.PUBLIC_MEDIA_URL = 'https://cdn.example.test';

import { OrdersService } from './orders.service';

interface OrderRow {
  id: bigint;
  clientName: string;
  clientPhone: string | null;
}
interface ProductRow {
  id: number;
  titleEn: string;
  titleAr: string;
  thumbnail: string | null;
  price: { toFixed: (n: number) => string } | null;
}
interface FirstItemRow {
  orderId: bigint;
  sku: { products: { thumbnail: string | null } } | null;
}

type FindManyMock = jest.Mock<Promise<unknown>, [Record<string, unknown>]>;

function harness(rows: {
  orders?: OrderRow[];
  products?: ProductRow[];
  firstItems?: FirstItemRow[];
}) {
  const order = { findMany: jest.fn() as FindManyMock };
  order.findMany.mockResolvedValue(rows.orders ?? []);
  const product = { findMany: jest.fn() as FindManyMock };
  product.findMany.mockResolvedValue(rows.products ?? []);
  const orderItem = { findMany: jest.fn() as FindManyMock };
  orderItem.findMany.mockResolvedValue(rows.firstItems ?? []);

  const db = { order, product, orderItem };
  const getOrLoad = jest.fn(
    (_k: string, _ttl: number, loader: () => unknown): unknown => loader(),
  );
  const version = jest.fn().mockResolvedValue(1);
  const cache = { getOrLoad, version };
  const svc = new OrdersService(db as never, cache as never, {} as never);
  return { svc, cache, order, product, orderItem };
}

/** The single argument object passed to a Prisma `findMany` mock. */
function argOf(
  mock: FindManyMock,
  call = 0,
): { where: Record<string, unknown>; take?: number } {
  return mock.mock.calls[call][0] as {
    where: Record<string, unknown>;
    take?: number;
  };
}

describe('OrdersService.quickSearch — routing', () => {
  it('returns empty for a term under 2 chars, without touching the db', async () => {
    const { svc, order, product, cache } = harness({});
    await expect(
      svc.quickSearch({ id: 1n, canViewAll: true }, 'a'),
    ).resolves.toEqual({ orders: [], products: [] });
    expect(order.findMany).not.toHaveBeenCalled();
    expect(product.findMany).not.toHaveBeenCalled();
    expect(cache.getOrLoad).not.toHaveBeenCalled();
  });

  it('a run of digits searches ORDERS (id / phone / numeric ref) AND products by numeric SKU code', async () => {
    const { svc, order, product } = harness({});
    await svc.quickSearch({ id: 1n, canViewAll: true }, '90053');
    const and = argOf(order.findMany).where.AND as Array<
      Record<string, unknown>
    >;
    expect(and[1]).toEqual({
      OR: [
        { reference: { contains: '90053' } },
        { id: 90053n },
        { clientPhone: { startsWith: '90053' } },
      ],
    });
    // A real SKU code can be purely numeric — the product/SKU arm must not be
    // skipped just because the term is all digits.
    const prodAnd = argOf(product.findMany).where.AND as Array<
      Record<string, unknown>
    >;
    expect(prodAnd[0]).toEqual({
      product_skus: { some: { code: { contains: '90053' } } },
    });
  });

  it('a CS- reference searches ORDERS only', async () => {
    const { svc, order, product } = harness({});
    await svc.quickSearch({ id: 1n, canViewAll: true }, 'cs-1042');
    expect(product.findMany).not.toHaveBeenCalled();
    const and = argOf(order.findMany).where.AND as Array<
      Record<string, unknown>
    >;
    expect(and[1]).toEqual({ reference: { contains: 'CS-1042' } });
  });

  it('any other dash-code searches PRODUCTS only (SKU code)', async () => {
    const { svc, order, product } = harness({});
    await svc.quickSearch({ id: 1n, canViewAll: true }, 'EBP-201');
    expect(order.findMany).not.toHaveBeenCalled();
    const and = argOf(product.findMany).where.AND as Array<
      Record<string, unknown>
    >;
    expect(and[0]).toEqual({
      product_skus: { some: { code: { contains: 'EBP-201' } } },
    });
  });

  it('plain text runs BOTH: orders by client name only, products by title/description/SKU', async () => {
    const { svc, order, product } = harness({});
    await svc.quickSearch({ id: 1n, canViewAll: true }, 'wireless');

    const orderAnd = argOf(order.findMany).where.AND as Array<
      Record<string, unknown>
    >;
    // No `reference` / SKU arm on the order side for a bare word.
    expect(orderAnd[1]).toEqual({ clientName: { contains: 'wireless' } });

    const prodAnd = argOf(product.findMany).where.AND as Array<
      Record<string, unknown>
    >;
    expect(prodAnd[0]).toEqual({
      OR: [
        { titleEn: { contains: 'wireless' } },
        { titleAr: { contains: 'wireless' } },
        { titleRu: { contains: 'wireless' } },
        { descriptionEn: { contains: 'wireless' } },
        { descriptionAr: { contains: 'wireless' } },
        { descriptionRu: { contains: 'wireless' } },
        { product_skus: { some: { code: { contains: 'wireless' } } } },
      ],
    });
  });
});

describe('OrdersService.quickSearch — scope, cache, shape', () => {
  it('scopes a non-viewAll caller to their own rows, AND-ed with the term', async () => {
    const { svc, order } = harness({});
    await svc.quickSearch({ id: 42n, canViewAll: false }, 'Rana Diab');
    const arg = argOf(order.findMany);
    expect(arg.where.deletedAt).toBeNull();
    expect((arg.where.AND as unknown[])[0]).toEqual({
      OR: [{ merchantId: 42n }, { agentId: 42n }],
    });
    expect((arg.where.AND as unknown[])[1]).toEqual({
      clientName: { contains: 'Rana Diab' },
    });
    expect(arg.take).toBe(6);
  });

  it('gives an orders.viewAll caller an empty ({}) scope', async () => {
    const { svc, order } = harness({});
    await svc.quickSearch({ id: 1n, canViewAll: true }, 'Rana');
    const and = argOf(order.findMany).where.AND as Array<
      Record<string, unknown>
    >;
    expect(and[0]).toEqual({});
  });

  it('keys the cache entry by scope so "all" and a per-user view never collide', async () => {
    const a = harness({});
    await a.svc.quickSearch({ id: 1n, canViewAll: true }, 'Rana');
    const b = harness({});
    await b.svc.quickSearch({ id: 7n, canViewAll: false }, 'Rana');
    const keyA = a.cache.getOrLoad.mock.calls[0][0];
    const keyB = b.cache.getOrLoad.mock.calls[0][0];
    expect(keyA).not.toEqual(keyB);
    expect(keyA).toContain(':all:');
    expect(keyB).toContain(':u7:');
  });

  it('maps order hits with the first primary line thumbnail, null when there is no line', async () => {
    const { svc } = harness({
      orders: [
        { id: 10n, clientName: 'Rana Diab', clientPhone: '501234567' },
        { id: 11n, clientName: 'Omar Khalil', clientPhone: null },
      ],
      firstItems: [
        { orderId: 10n, sku: { products: { thumbnail: 'p/earbuds.jpg' } } },
      ],
    });
    const out = await svc.quickSearch({ id: 1n, canViewAll: true }, 'Diab');
    expect(out.orders[0]).toEqual({
      id: '10',
      clientName: 'Rana Diab',
      phone: '501234567',
      thumbnail: 'https://cdn.example.test/p/earbuds.jpg',
    });
    expect(out.orders[1]).toEqual({
      id: '11',
      clientName: 'Omar Khalil',
      phone: null,
      thumbnail: null,
    });
  });

  it('renders a DECIMAL product price as a string, null when unpriced', async () => {
    const { svc } = harness({
      products: [
        {
          id: 201,
          titleEn: 'Wireless Earbuds Pro',
          titleAr: 'سماعات',
          thumbnail: null,
          price: { toFixed: (n: number) => (12.1).toFixed(n) },
        },
        {
          id: 202,
          titleEn: 'Unpriced',
          titleAr: '—',
          thumbnail: null,
          price: null,
        },
      ],
    });
    const out = await svc.quickSearch({ id: 1n, canViewAll: true }, 'wireless');
    expect(out.products[0]).toMatchObject({
      id: '201',
      titleEn: 'Wireless Earbuds Pro',
      price: '12.10',
    });
    expect(out.products[1].price).toBeNull();
  });
});
