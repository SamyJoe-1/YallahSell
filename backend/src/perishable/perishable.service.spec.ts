import { PerishableService, PERISHABLE_DATE_REQUIRED } from './perishable.service';
import { AppException } from '../common/errors/app.exception';

const future = (): Date => new Date(Date.now() + 86_400_000);
const past = (): Date => new Date(Date.now() - 1000);

function build(opts: { perishable?: boolean; stock?: number; skuFound?: boolean; flipping?: Array<{ id: number }> } = {}) {
  const tx = {
    productSku: {
      findFirst: jest.fn().mockResolvedValue(
        opts.skuFound === false ? null : { products: { perishable: opts.perishable ?? true } },
      ),
    },
    stockBatch: {
      create: jest.fn().mockResolvedValue({}),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
      updateMany: jest.fn().mockResolvedValue({ count: 2 }),
    },
    product: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    $executeRaw: jest.fn().mockResolvedValue(1),
    $queryRaw: jest.fn().mockImplementation((strings: TemplateStringsArray) =>
      Promise.resolve(
        strings.join('').includes('FROM products')
          ? (opts.flipping ?? [{ id: 1 }, { id: 2 }])
          : [{ stock: opts.stock ?? 10 }],
      ),
    ),
  };
  const db = { $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)) };
  const cache = {
    del: jest.fn().mockResolvedValue(undefined),
    bumpVersion: jest.fn().mockResolvedValue(undefined),
    getOrLoad: jest.fn(),
  };
  const storefront = { publish: jest.fn() };
  const activity = { record: jest.fn() };
  const svc = new PerishableService(db as never, cache as never, storefront as never, activity as never);
  return { svc, tx, db, cache, storefront, activity };
}

const base = { productId: 1, skuId: BigInt(5), delta: 3, actorId: BigInt(9) };

describe('assertAndRecordIncrease', () => {
  it('refuses a missing date with the exact copy and writes nothing', async () => {
    const { svc, tx } = build();
    await expect(svc.assertAndRecordIncrease(tx as never, base)).rejects.toThrow(
      PERISHABLE_DATE_REQUIRED,
    );
    expect(tx.stockBatch.create).not.toHaveBeenCalled();
    expect(tx.$executeRaw).not.toHaveBeenCalled();
  });

  it('refuses a past date', async () => {
    const { svc, tx } = build();
    await expect(
      svc.assertAndRecordIncrease(tx as never, { ...base, expiresAt: past() }),
    ).rejects.toBeInstanceOf(AppException);
    expect(tx.stockBatch.create).not.toHaveBeenCalled();
  });

  it('is a no-op for non-perishable products, seller rows, and delta <= 0', async () => {
    const a = build({ perishable: false });
    await a.svc.assertAndRecordIncrease(a.tx as never, base);
    const b = build({ skuFound: false });
    await b.svc.assertAndRecordIncrease(b.tx as never, base);
    const c = build();
    await c.svc.assertAndRecordIncrease(c.tx as never, { ...base, delta: 0 });
    await c.svc.assertAndRecordIncrease(c.tx as never, { ...base, delta: -2 });
    for (const x of [a, b, c]) {
      expect(x.tx.stockBatch.create).not.toHaveBeenCalled();
      expect(x.tx.$executeRaw).not.toHaveBeenCalled();
    }
  });

  it('throws on a non-integer or NaN delta', async () => {
    const { svc, tx } = build();
    await expect(svc.assertAndRecordIncrease(tx as never, { ...base, delta: 1.5 })).rejects.toBeInstanceOf(AppException);
    await expect(svc.assertAndRecordIncrease(tx as never, { ...base, delta: NaN })).rejects.toBeInstanceOf(AppException);
  });

  it('records a manual batch and bumps the tracker', async () => {
    const { svc, tx } = build();
    const d = future();
    await svc.assertAndRecordIncrease(tx as never, { ...base, expiresAt: d });
    expect(tx.stockBatch.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ qty: 3, remaining: 3, source: 'manual', expiresAt: d }),
    });
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
  });
});

describe('split', () => {
  it('refuses when sum exceeds stock and writes nothing', async () => {
    const { svc, tx } = build({ stock: 5 });
    await expect(
      svc.split(1, BigInt(5), [{ qty: 3, expiresAt: future() }, { qty: 3, expiresAt: future() }], null),
    ).rejects.toThrow(/only 5 units/);
    expect(tx.stockBatch.updateMany).not.toHaveBeenCalled();
    expect(tx.stockBatch.createMany).not.toHaveBeenCalled();
  });

  it('refuses a past date before opening a transaction', async () => {
    const { svc, db } = build();
    await expect(
      svc.split(1, BigInt(5), [{ qty: 1, expiresAt: past() }], null),
    ).rejects.toBeInstanceOf(AppException);
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it('closes open batches then inserts the parts, then invalidates', async () => {
    const { svc, tx, cache } = build({ stock: 10 });
    await svc.split(1, BigInt(5), [{ qty: 4, expiresAt: future() }, { qty: 6, expiresAt: future() }], BigInt(2));
    expect(tx.stockBatch.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ closedReason: 'reset' }) }),
    );
    const arg = tx.stockBatch.createMany.mock.calls[0][0] as { data: Array<{ source: string; remaining: number }> };
    expect(arg.data.map((r) => [r.source, r.remaining])).toEqual([['split', 4], ['split', 6]]);
    expect(cache.del).toHaveBeenCalledWith('perishable:batches:1');
  });

  it('re-baselines the tracker to the locked stock in the same tx', async () => {
    const { svc, tx } = build({ stock: 80 });
    await svc.split(1, BigInt(5), [{ qty: 80, expiresAt: future() }], null);
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
    const [strings, ...vals] = tx.$executeRaw.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
    expect(strings.join('?')).toMatch(/INSERT INTO perishable_trackers[\s\S]*NOW\(3\)[\s\S]*ON DUPLICATE KEY UPDATE/);
    expect(vals).toEqual([BigInt(5), 80]);
  });
});

describe('reset / setPerishable / batchesFor', () => {
  it('setPerishable ON closes open batches (reset) of flipping products only, in the tx', async () => {
    const { svc, tx } = build({ flipping: [{ id: 2 }] });
    await svc.setPerishable([1, 2], true);
    expect(tx.stockBatch.updateMany).toHaveBeenCalledWith({
      where: { closedAt: null, sku: { productId: { in: [2] }, ownerKey: 0 } },
      data: { closedAt: expect.any(Date), closedReason: 'reset' },
    });
  });

  it('setPerishable ON with nothing flipping / OFF closes no batches', async () => {
    const a = build({ flipping: [] });
    await a.svc.setPerishable([1], true);
    expect(a.tx.stockBatch.updateMany).not.toHaveBeenCalled();
    const b = build();
    await b.svc.setPerishable([1], false);
    expect(b.tx.stockBatch.updateMany).not.toHaveBeenCalled();
  });

  it('reset closes all open batches with reason reset', async () => {
    const { svc, tx, cache, activity } = build();
    await svc.reset(1, BigInt(5), BigInt(3));
    expect(tx.stockBatch.updateMany).toHaveBeenCalledWith({
      where: { productSkuId: BigInt(5), closedAt: null },
      data: { closedAt: expect.any(Date), closedReason: 'reset' },
    });
    expect(cache.del).toHaveBeenCalledWith('perishable:batches:1');
    expect(activity.record).toHaveBeenCalledWith(expect.objectContaining({ entityId: 1, actorId: BigInt(3) }));
  });

  it('setPerishable ON seeds trackers, bumps caches and publishes', async () => {
    const { svc, tx, cache, storefront } = build();
    await svc.setPerishable([1, 1, 2], true);
    expect(tx.product.updateMany).toHaveBeenCalledWith({
      where: { id: { in: [1, 2] } },
      data: { perishable: true },
    });
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
    expect(cache.bumpVersion).toHaveBeenCalledWith('catalog');
    expect(storefront.publish).toHaveBeenCalledWith(['catalog']);
  });

  it('setPerishable ON skips re-baselining products already perishable', async () => {
    const { svc, tx } = build({ flipping: [] });
    await svc.setPerishable([1], true);
    expect(tx.$executeRaw).not.toHaveBeenCalled();
  });

  it('setPerishable OFF does not touch trackers', async () => {
    const { svc, tx } = build();
    await svc.setPerishable([1], false);
    expect(tx.$executeRaw).not.toHaveBeenCalled();
  });

  it('batchesFor reads through the cache with a 7d TTL', async () => {
    const { svc, cache } = build();
    cache.getOrLoad.mockResolvedValue([]);
    await svc.batchesFor(7);
    expect(cache.getOrLoad).toHaveBeenCalledWith('perishable:batches:7', 604_800, expect.any(Function));
  });
});

describe('setExpiredStock', () => {
  function make(found: boolean, count: number) {
    const db = {
      productSku: {
        findFirst: jest.fn().mockResolvedValue(found ? { productId: 5, skuList: { code: 'A-1' } } : null),
        updateMany: jest.fn().mockResolvedValue({ count }),
      },
    };
    const cache = { del: jest.fn().mockResolvedValue(undefined), bumpVersion: jest.fn().mockResolvedValue(undefined) };
    const activity = { record: jest.fn() };
    const svc = new PerishableService(db as never, cache as never, { publish: jest.fn() } as never, activity as never);
    return { svc, db, cache, activity };
  }

  it('swaps only expired_stock on a platform row, compare-and-swap, then invalidates + logs', async () => {
    const { svc, db, cache, activity } = make(true, 1);
    await expect(svc.setExpiredStock(11n, 4, 2, 7n)).resolves.toEqual({ skuId: '11', expiredStock: 4 });
    expect(db.productSku.updateMany).toHaveBeenCalledWith({
      where: { id: 11n, ownerKey: 0, deletedAt: null, expiredStock: 2 },
      data: { expiredStock: 4 },
    });
    expect(cache.del).toHaveBeenCalledWith('perishable:batches:5');
    expect(activity.record).toHaveBeenCalledWith(expect.objectContaining({ diff: { expiredStock: [2, 4] } }));
  });

  it('refuses a stale expectedValue (conflict) without logging', async () => {
    const { svc, activity } = make(true, 0);
    await expect(svc.setExpiredStock(11n, 4, 2, 7n)).rejects.toBeInstanceOf(AppException);
    expect(activity.record).not.toHaveBeenCalled();
  });

  it('404s on a non-platform / missing SKU and rejects bad numbers', async () => {
    await expect(make(false, 0).svc.setExpiredStock(11n, 1, 0, null)).rejects.toBeInstanceOf(AppException);
    await expect(make(true, 1).svc.setExpiredStock(11n, -1, 0, null)).rejects.toBeInstanceOf(AppException);
    await expect(make(true, 1).svc.setExpiredStock(11n, 1.5, 0, null)).rejects.toBeInstanceOf(AppException);
  });
});

describe('batchesFor expired window', () => {
  const day = 86_400_000;
  const row = (id: number, closedAt: Date | null, closedReason: 'expired' | 'reset' | null) => ({
    id: BigInt(id), productSkuId: 11n, sku: { skuList: { code: 'A-1' } }, qty: 5, remaining: 0,
    expiresAt: new Date(), source: 'manual', closedAt, closedReason, expiredQty: closedReason === 'expired' ? 2 : null,
  });
  function make(rows: ReturnType<typeof row>[]) {
    const db = { stockBatch: { findMany: jest.fn().mockResolvedValue(rows) } };
    const cache = {
      getOrLoad: jest.fn(async (_k: string, _t: number, loader: () => Promise<unknown>) => loader()),
    };
    return { svc: new PerishableService(db as never, cache as never, {} as never, {} as never), db };
  }

  it('returns open + expired 3d ago; drops expired 8d ago; query excludes reset-closed', async () => {
    const now = new Date();
    const { svc, db } = make([
      row(1, null, null),
      row(2, new Date(now.getTime() - 3 * day), 'expired'),
      row(3, new Date(now.getTime() - 8 * day), 'expired'),
    ]);
    const out = await svc.batchesFor(5, now);
    expect(out.map((b) => b.id)).toEqual(['1', '2']);
    expect(out[1]).toMatchObject({ closedReason: 'expired', expiredQty: 2 });
    const where = (db.stockBatch.findMany.mock.calls[0][0] as { where: { OR: unknown[] } }).where;
    expect(JSON.stringify(where.OR)).toContain('expired');
    expect(JSON.stringify(where.OR)).not.toContain('reset');
  });

  it('applies the window per request, not at cache-load time', async () => {
    const t0 = new Date();
    const { svc } = make([row(2, new Date(t0.getTime() - 3 * day), 'expired')]);
    expect(await svc.batchesFor(5, t0)).toHaveLength(1);
    expect(await svc.batchesFor(5, new Date(t0.getTime() + 5 * day))).toHaveLength(0);
  });
});

describe('statusFor', () => {
  const day = 86_400_000;
  function make(products: unknown[], batchRows: unknown[] = []) {
    const db = {
      product: { findMany: jest.fn().mockResolvedValue(products) },
      stockBatch: { findMany: jest.fn().mockResolvedValue(batchRows) },
    };
    const cache = {
      getOrLoad: jest.fn(async (_k: string, _t: number, loader: () => Promise<unknown>) => loader()),
    };
    return { svc: new PerishableService(db as never, cache as never, {} as never, {} as never), db };
  }
  const brow = (id: number, expiresAt: Date, closedAt: Date | null) => ({
    id: BigInt(id), productSkuId: 11n, sku: { skuList: { code: 'A' } }, qty: 5, remaining: 1, expiresAt,
    source: 'manual', closedAt, closedReason: closedAt ? 'expired' : null, expiredQty: closedAt ? 2 : null,
  });

  it('one batched product read; windows computed per request; non-perishable keeps expiredStock', async () => {
    const now = new Date();
    const soon = new Date(now.getTime() + 2 * day);
    const later = new Date(now.getTime() + 9 * day);
    const { svc, db } = make(
      [
        { id: 1, perishable: true, product_skus: [{ id: 11n, expiredStock: 4 }] },
        { id: 2, perishable: false, product_skus: [{ id: 21n, expiredStock: 7 }] },
      ],
      [
        brow(1, later, null),
        brow(2, soon, null),
        brow(3, now, new Date(now.getTime() - 2 * day)),
        brow(4, now, new Date(now.getTime() - 9 * day)),
      ],
    );
    const out = await svc.statusFor([1, 2, 2, 0], now);
    expect(db.product.findMany).toHaveBeenCalledTimes(1);
    expect(db.stockBatch.findMany).toHaveBeenCalledTimes(1); // perishable product only
    expect(out[0]).toEqual({
      productId: 1, perishable: true, nextExpiryAt: soon,
      lastExpiredAt: new Date(now.getTime() - 2 * day), skus: [{ skuId: '11', expiredStock: 4 }],
    });
    expect(out[1]).toEqual({
      productId: 2, perishable: false, nextExpiryAt: null, lastExpiredAt: null,
      skus: [{ skuId: '21', expiredStock: 7 }],
    });
  });

  it('empty / invalid ids short-circuit with no query', async () => {
    const { svc, db } = make([]);
    expect(await svc.statusFor([0, -1], new Date())).toEqual([]);
    expect(db.product.findMany).not.toHaveBeenCalled();
  });
});

describe('expiry-required refusal', () => {
  it('carries details.rule = perishable.expiry_required', async () => {
    const { svc, tx } = build();
    const e = await svc
      .assertAndRecordIncrease(tx as never, { productId: 1, skuId: 1n, delta: 1, expiresAt: null, actorId: null })
      .catch((x: unknown) => x);
    expect(e).toBeInstanceOf(AppException);
    expect((e as AppException).code).toBe('VALIDATION_ERROR');
    expect((e as AppException).details).toEqual({ rule: 'perishable.expiry_required' });
  });
});
