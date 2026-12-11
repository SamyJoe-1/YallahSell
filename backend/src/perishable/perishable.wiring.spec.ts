import { AdminProductService } from '../admin/admin.product.service';
import { BulkActionsService } from '../bulk-actions/bulk-actions.service';
import { PerishableService, PERISHABLE_DATE_REQUIRED } from './perishable.service';

/**
 * Task 4 — the five manual stock-increase paths call the perishable guard in
 * their own transaction. A small in-memory fake stands in for Prisma: the
 * `$transaction` mock restores a snapshot on throw, so "refused" also proves
 * "stock unchanged". The REAL PerishableService runs against the same fake.
 */

interface Row {
  id: bigint;
  productId: number;
  countryId: number;
  skuListId: bigint;
  ownerKey: bigint;
  stock: number;
  virtualStock: number;
}
interface Batch {
  productSkuId: bigint;
  qty: number;
}

const future = (): Date => new Date(Date.now() + 86_400_000);
const SKU = 11n;
const LIST = 7n;
const PRODUCT = 5;

function fake(perishable: boolean, rows: Row[] = [mkRow(SKU, 10)], listStock = 10) {
  const state = {
    rows: new Map(rows.map((r) => [r.id, { ...r }])),
    lists: new Map([[LIST, { id: LIST, code: 'EG-X-1', productId: PRODUCT, stock: listStock }]]),
    batches: [] as Batch[],
  };
  const view = (r: Row) => ({
    ...r,
    merchantId: null,
    merchantKey: 0n,
    ownerSellerId: null,
    updatedAt: new Date(),
    saleType: 'dropshipping',
    deletedAt: null,
    varietyKey: '',
    skuList: { code: 'EG-X-1' },
    country: { code: 'EG' },
    products: { perishable },
  });
  const tx = {
    productSku: {
      findFirst: jest.fn(async (a: { where: { id?: bigint; productId?: number; ownerKey?: number } }) => {
        const r = a.where.id !== undefined ? state.rows.get(a.where.id) : undefined;
        if (!r) return null;
        if (a.where.productId !== undefined && r.productId !== a.where.productId) return null;
        if (a.where.ownerKey !== undefined && r.ownerKey !== BigInt(a.where.ownerKey)) return null;
        return view(r);
      }),
      findUniqueOrThrow: jest.fn(async (a: { where: { id: bigint } }) => view(state.rows.get(a.where.id)!)),
      findMany: jest.fn(async (a: { where: { id?: { in: bigint[] }; productId?: number } }) =>
        [...state.rows.values()]
          .filter((r) => (a.where.id ? a.where.id.in.includes(r.id) : r.productId === a.where.productId))
          .map(view),
      ),
      updateMany: jest.fn(async (a: { where: { id?: bigint; stock?: number }; data: Partial<Row> }) => {
        const r = a.where.id !== undefined ? state.rows.get(a.where.id) : undefined;
        if (!r || (a.where.stock !== undefined && r.stock !== a.where.stock)) return { count: 0 };
        Object.assign(r, pick(a.data));
        return { count: 1 };
      }),
      update: jest.fn(async (a: { where: { id: bigint }; data: Partial<Row> }) => {
        const r = state.rows.get(a.where.id)!;
        Object.assign(r, pick(a.data));
        return view(r);
      }),
      aggregate: jest.fn(async () => ({
        _sum: { stock: [...state.rows.values()].reduce((s, r) => s + r.stock, 0) },
        _count: { _all: state.rows.size },
        _min: { traderPrice: null },
        _max: { traderPrice: null },
      })),
    },
    product: {
      findUnique: jest.fn(async () => ({ perishable })),
    },
    productCountryOffer: {
      update: jest.fn(async () => ({})),
      updateMany: jest.fn(async () => ({ count: 1 })),
      upsert: jest.fn(async () => ({})),
    },
    skuList: {
      update: jest.fn(async (a: { where: { id: bigint }; data: { stock: number } }) => {
        state.lists.get(a.where.id)!.stock = a.data.stock;
        return {};
      }),
    },
    stockBatch: {
      create: jest.fn(async (a: { data: Batch }) => {
        state.batches.push({ productSkuId: a.data.productSkuId, qty: a.data.qty });
        return {};
      }),
    },
    $executeRaw: jest.fn(async (strings: TemplateStringsArray, ...v: unknown[]) => {
      const sql = strings.join('?');
      if (sql.includes('UPDATE sku_list SET stock = stock +')) {
        state.lists.get(v[1] as bigint)!.stock += v[0] as number;
        return 1;
      }
      if (sql.includes('UPDATE product_skus')) {
        const [to, , id, from] = v as [number, number, bigint, number];
        const r = state.rows.get(id);
        if (!r || r.stock !== from) return 0;
        r.stock = to;
        return 1;
      }
      return 1;
    }),
    $queryRaw: jest.fn(async (strings: TemplateStringsArray) => {
      const sql = strings.join('?');
      if (sql.includes('FROM sku_list')) {
        return [...state.lists.values()].map((l) => ({ id: l.id, code: l.code, product_id: l.productId, stock: l.stock }));
      }
      return [...state.rows.values()].map((r) => ({
        id: r.id,
        sku_list_id: r.skuListId,
        stock: r.stock,
        virtual_stock: r.virtualStock,
        on_request: 0,
        owner_key: r.ownerKey,
      }));
    }),
  };
  const db = {
    ...tx,
    $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => {
      const snap = {
        rows: new Map([...state.rows].map(([k, r]) => [k, { ...r }])),
        lists: new Map([...state.lists].map(([k, l]) => [k, { ...l }])),
        batches: [...state.batches],
      };
      try {
        return await fn(tx);
      } catch (e) {
        state.rows = snap.rows;
        state.lists = snap.lists;
        state.batches = snap.batches;
        throw e;
      }
    }),
  };
  const cache = { bumpVersion: jest.fn(async () => undefined), del: jest.fn(async () => undefined) };
  const activity = { record: jest.fn() };
  const perishableSvc = new PerishableService(db as never, cache as never, { publish: jest.fn() } as never, activity as never);
  const invalidate = jest.spyOn(perishableSvc, 'invalidate');
  return { state, tx, db, cache, activity, perishableSvc, invalidate };
}

function mkRow(id: bigint, stock: number, ownerKey = 0n): Row {
  return { id, productId: PRODUCT, countryId: 1, skuListId: LIST, ownerKey, stock, virtualStock: stock };
}
function pick(d: Partial<Row>): Partial<Row> {
  const o: Partial<Row> = {};
  if (d.stock !== undefined) o.stock = d.stock;
  if (d.virtualStock !== undefined) o.virtualStock = d.virtualStock;
  return o;
}

function products(f: ReturnType<typeof fake>): AdminProductService {
  const svc = new AdminProductService(
    f.db as never,
    f.cache as never,
    f.activity as never,
    {} as never,
    { publish: jest.fn() } as never,
    {} as never,
    {} as never,
    { applyAndPublish: jest.fn(async () => undefined) } as never,
    {} as never,
    f.perishableSvc,
  );
  // Read-backs after the write — not under test.
  const loose = svc as unknown as Record<string, unknown>;
  loose.invalidate = jest.fn(async () => undefined);
  loose.merchantNames = jest.fn(async () => new Map());
  loose.canSeeMerchantName = jest.fn(async () => false);
  loose.skuLists = jest.fn(async () => [{}]);
  return svc;
}

const stockOf = (f: ReturnType<typeof fake>, id = SKU): number => f.state.rows.get(id)!.stock;

describe('perishable wiring — adjustStock (manual)', () => {
  const input = (expiresAt?: Date) => ({ skuId: String(SKU), stock: 30, virtualStock: 30, expectedStock: 10, expiresAt });

  it('perishable +20 without a date → refused, stock unchanged', async () => {
    const f = fake(true);
    await expect(products(f).adjustStock(PRODUCT, input(), 1n, { manual: true })).rejects.toThrow(PERISHABLE_DATE_REQUIRED);
    expect(stockOf(f)).toBe(10);
    expect(f.state.batches).toHaveLength(0);
  });

  it('perishable +20 with a date → stock 30, one batch of 20, cache dropped after commit', async () => {
    const f = fake(true);
    await products(f).adjustStock(PRODUCT, input(future()), 1n, { manual: true });
    expect(stockOf(f)).toBe(30);
    expect(f.state.batches).toEqual([{ productSkuId: SKU, qty: 20 }]);
    expect(f.invalidate).toHaveBeenCalledWith(PRODUCT);
  });

  it('non-perishable +20 without a date → unchanged behaviour', async () => {
    const f = fake(false);
    await products(f).adjustStock(PRODUCT, input(), 1n, { manual: true });
    expect(stockOf(f)).toBe(30);
    expect(f.state.batches).toHaveLength(0);
  });

  it('a sync caller (no `manual`) is never asked for a date', async () => {
    const f = fake(true);
    await products(f).adjustStock(PRODUCT, input(), 1n, { totalTo: 30 });
    expect(stockOf(f)).toBe(30);
    expect(f.state.batches).toHaveLength(0);
  });
});

describe('perishable wiring — setSkuListTotal (sole owner)', () => {
  const input = (expiresAt?: Date) => ({ skuListId: String(LIST), stock: 30, expectedStock: 10, expiresAt });

  it('perishable +20 without a date → refused, stock unchanged', async () => {
    const f = fake(true);
    await expect(products(f).setSkuListTotal(input(), 1n)).rejects.toThrow(PERISHABLE_DATE_REQUIRED);
    expect(stockOf(f)).toBe(10);
    expect(f.state.lists.get(LIST)!.stock).toBe(10);
  });

  it('perishable +20 with a date → stock 30, one batch of 20', async () => {
    const f = fake(true);
    await products(f).setSkuListTotal(input(future()), 1n);
    expect(stockOf(f)).toBe(30);
    expect(f.state.batches).toEqual([{ productSkuId: SKU, qty: 20 }]);
  });

  it('non-perishable → unchanged behaviour', async () => {
    const f = fake(false);
    await products(f).setSkuListTotal(input(), 1n);
    expect(stockOf(f)).toBe(30);
    expect(f.state.batches).toHaveLength(0);
  });
});

describe('perishable wiring — allocate with confirmed excess', () => {
  // Two owners, nothing unallocated: +20 to one owner is all excess.
  const rows = (): Row[] => [mkRow(SKU, 10), mkRow(12n, 0)];
  const input = (expiresAt?: Date) => ({
    items: [{ skuListId: String(LIST), expectedStock: 10, moves: [{ skuId: String(SKU), qty: 20, expiresAt }] }],
    confirmExcess: true,
  });

  it('perishable +20 without a date → refused, stock unchanged', async () => {
    const f = fake(true, rows(), 10);
    await expect(products(f).allocate(input(), 1n)).rejects.toThrow(PERISHABLE_DATE_REQUIRED);
    expect(stockOf(f)).toBe(10);
    expect(f.state.lists.get(LIST)!.stock).toBe(10);
  });

  it('perishable +20 with a date → stock 30, one batch of 20', async () => {
    const f = fake(true, rows(), 10);
    await products(f).allocate(input(future()), 1n);
    expect(stockOf(f)).toBe(30);
    expect(f.state.batches).toEqual([{ productSkuId: SKU, qty: 20 }]);
    expect(f.invalidate).toHaveBeenCalledWith(PRODUCT);
  });

  it('non-perishable → unchanged behaviour', async () => {
    const f = fake(false, rows(), 10);
    await products(f).allocate(input(), 1n);
    expect(stockOf(f)).toBe(30);
    expect(f.state.batches).toHaveLength(0);
  });

  it('5 unallocated, +20 confirmed → stock 30, one batch of 15 (the excess only)', async () => {
    const f = fake(true, rows(), 15); // 15 total, 10 allocated → 5 unallocated
    await products(f).allocate({ ...input(future()), items: [{ ...input(future()).items[0], expectedStock: 15 }] }, 1n);
    expect(stockOf(f)).toBe(30);
    expect(f.state.lists.get(LIST)!.stock).toBe(30);
    expect(f.state.batches).toEqual([{ productSkuId: SKU, qty: 15 }]);
  });

  it('allocating from unallocated (no excess) asks no date', async () => {
    const f = fake(true, rows(), 30); // 20 unallocated
    await products(f).allocate({ ...input(), items: [{ ...input().items[0], expectedStock: 30 }] }, 1n);
    expect(stockOf(f)).toBe(30);
    expect(f.state.batches).toHaveLength(0);
  });
});

describe('perishable wiring — product save (writeOffer)', () => {
  const offer = (expiresAt?: Date) => ({
    countryId: 1,
    active: true,
    sortOrder: 0,
    skus: [
      { saleType: 'dropshipping', varietyKey: '', varietyJson: null, active: true, stock: 30, virtualStock: 30, expiresAt },
    ],
  });
  async function save(f: ReturnType<typeof fake>, expiresAt?: Date): Promise<void> {
    const svc = products(f) as unknown as {
      writeOffer: (...a: unknown[]) => Promise<void>;
    };
    await f.db.$transaction((tx) =>
      svc.writeOffer(tx, PRODUCT, offer(expiresAt), 0, 'X', ['dropshipping', 'wholesale'], [], { actorId: 1n }),
    );
  }

  it('perishable +20 without a date → refused, stock unchanged', async () => {
    const f = fake(true);
    await expect(save(f)).rejects.toThrow(PERISHABLE_DATE_REQUIRED);
    expect(stockOf(f)).toBe(10);
  });

  it('perishable: delta comes from the row re-read FOR UPDATE, not the earlier read', async () => {
    const f = fake(true);
    const realFindMany = f.tx.productSku.findMany;
    // The pre-read sees a stale 4; the locked re-read sees the real 10.
    f.tx.productSku.findMany = jest.fn(async (a) => (await realFindMany(a)).map((r) => ({ ...r, stock: 4 })));
    await save(f, future());
    expect(f.tx.$queryRaw.mock.calls.some((c) => (c[0] as TemplateStringsArray).join('?').includes('FOR UPDATE'))).toBe(true);
    expect(f.state.batches).toEqual([{ productSkuId: SKU, qty: 20 }]);
  });

  it('perishable +20 with a date → stock 30, one batch of 20', async () => {
    const f = fake(true);
    await save(f, future());
    expect(stockOf(f)).toBe(30);
    expect(f.state.batches).toEqual([{ productSkuId: SKU, qty: 20 }]);
  });

  it('non-perishable → unchanged behaviour', async () => {
    const f = fake(false);
    await save(f);
    expect(stockOf(f)).toBe(30);
    expect(f.state.batches).toHaveLength(0);
  });
});

describe('perishable wiring — bulk stock action', () => {
  const target = { id: SKU, skuListId: LIST, productId: PRODUCT, countryId: 1, saleType: 'dropshipping' };
  async function run(f: ReturnType<typeof fake>, expiresAt?: Date) {
    const svc = new BulkActionsService(
      f.db as never,
      f.cache as never,
      { publish: jest.fn() } as never,
      f.activity as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      f.perishableSvc,
    ) as unknown as { applyStock: (...a: unknown[]) => Promise<{ changed: number }> };
    const ctx = { actorId: 1n, touched: { skuIds: new Set(), sellKeys: new Map(), any: false } };
    return svc.applyStock(ctx, { row: 2, stock: '30', expiresAt }, [target]);
  }

  it('perishable +20 without a date → row refused with the message, stock unchanged', async () => {
    const f = fake(true);
    await expect(run(f)).rejects.toThrow(PERISHABLE_DATE_REQUIRED);
    expect(stockOf(f)).toBe(10);
    expect(f.state.lists.get(LIST)!.stock).toBe(10);
  });

  it('perishable +20 with a date → stock 30, one batch of 20', async () => {
    const f = fake(true);
    const out = await run(f, future());
    expect(out.changed).toBe(1);
    expect(stockOf(f)).toBe(30);
    expect(f.state.batches).toEqual([{ productSkuId: SKU, qty: 20 }]);
    expect(f.invalidate).toHaveBeenCalledWith(PRODUCT);
  });

  it('non-perishable → unchanged behaviour', async () => {
    const f = fake(false);
    await run(f);
    expect(stockOf(f)).toBe(30);
    expect(f.state.batches).toHaveLength(0);
  });
});
