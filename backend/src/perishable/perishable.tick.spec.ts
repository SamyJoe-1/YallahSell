import { PerishableTickService } from './perishable.tick';

/**
 * In-memory fake of the catalog DB slice the tick touches. Raw SQL is routed by
 * its text; template values arrive in declaration order.
 */
interface Move {
  qty: number;
  createdAt: Date;
}
interface B {
  id: bigint;
  remaining: number;
  expiresAt: Date;
  closedAt: Date | null;
  closedReason: string | null;
  expiredQty: number | null;
}

const SKU = 11n;
const at = (hhmm: string): Date => new Date(`2027-01-10T${hhmm}:00.000Z`);

function world(opts: { stock: number; perishable?: boolean }) {
  const s = {
    perishable: opts.perishable ?? true,
    stock: opts.stock,
    expiredStock: 0,
    listStock: opts.stock,
    moves: [] as Move[],
    batches: [] as B[],
    tracker: null as { lastStock: number; lastTickAt: Date } | null,
  };
  const tx = {
    $queryRaw: jest.fn((strings: TemplateStringsArray, ...v: unknown[]) => {
      const sql = strings.join('?');
      if (sql.includes('FROM order_stock_moves') && !sql.includes('CASE')) {
        const cut = v[1] as Date;
        return Promise.resolve([
          { after_q: s.moves.filter((m) => m.createdAt > cut).reduce((a, m) => a + m.qty, 0) },
        ]);
      }
      if (sql.includes('FROM order_stock_moves')) {
        const cut = v[0] as Date;
        const since = v[4] as Date;
        const win = s.moves.filter((m) => m.createdAt > since);
        const sum = (f: (m: Move) => number): number => win.reduce((a, m) => a + f(m), 0);
        return Promise.resolve([
          {
            out_q: sum((m) => (m.qty < 0 && m.createdAt <= cut ? -m.qty : 0)),
            in_q: sum((m) => (m.qty > 0 && m.createdAt <= cut ? m.qty : 0)),
            after_q: sum((m) => (m.createdAt > cut ? m.qty : 0)),
          },
        ]);
      }
      if (sql.includes('FROM product_skus s')) {
        return Promise.resolve(
          s.perishable ? [{ stock: BigInt(s.stock), product_id: 5, sku_list_id: 7n, code: 'EG-X-1' }] : [],
        );
      }
      return Promise.resolve([]);
    }),
    $executeRaw: jest.fn((strings: TemplateStringsArray, ...v: unknown[]) => {
      const sql = strings.join('?');
      if (sql.includes('UPDATE product_skus')) {
        const n = v[0] as number;
        if (s.stock < n) return Promise.resolve(0);
        s.stock -= n;
        s.expiredStock += n;
        return Promise.resolve(1);
      }
      if (sql.includes('UPDATE sku_list')) s.listStock += v[0] as number;
      return Promise.resolve(1);
    }),
    perishableTracker: {
      findUnique: jest.fn(() => Promise.resolve(s.tracker)),
      updateMany: jest.fn(
        (a: { where: { lastTickAt: { lt: Date } }; data: { lastStock: number; lastTickAt: Date } }) => {
          if (!s.tracker || s.tracker.lastTickAt >= a.where.lastTickAt.lt) return Promise.resolve({ count: 0 });
          s.tracker = { ...a.data };
          return Promise.resolve({ count: 1 });
        },
      ),
      create: jest.fn((a: { data: { lastStock: number; lastTickAt: Date } }) => {
        s.tracker = { lastStock: a.data.lastStock, lastTickAt: a.data.lastTickAt };
        return Promise.resolve({});
      }),
    },
    stockBatch: {
      findMany: jest.fn(() =>
        Promise.resolve(s.batches.filter((b) => b.closedAt === null).map((b) => ({ ...b }))),
      ),
      update: jest.fn((a: { where: { id: bigint }; data: Partial<B> }) => {
        Object.assign(s.batches.find((b) => b.id === a.where.id)!, a.data);
        return Promise.resolve({});
      }),
    },
    productSku: { findMany: jest.fn(() => Promise.resolve([])) },
  };
  const db = {
    // Candidate query: same predicate as the SQL, evaluated on the fake state.
    $queryRaw: jest.fn((_q: TemplateStringsArray, ...v: unknown[]) => {
      const cut = v[1] as Date;
      const t = s.tracker;
      const candidate =
        s.perishable &&
        (!t ||
          s.stock !== t.lastStock ||
          s.moves.some((m) => m.createdAt > t.lastTickAt) ||
          s.batches.some((b) => b.closedAt === null && b.expiresAt <= cut));
      return Promise.resolve(candidate ? [{ id: SKU }] : []);
    }),
    $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
  };
  const redis = new Map<string, string>();
  const cache = {
    setNx: jest.fn(async (k: string, val: string) => {
      if (redis.has(k)) return false;
      redis.set(k, val);
      return true;
    }),
    bumpVersion: jest.fn().mockResolvedValue(undefined),
  };
  const storefront = { publish: jest.fn() };
  const activity = { record: jest.fn() };
  const stockBands = { applyAndPublish: jest.fn().mockResolvedValue(undefined) };
  const perishable = { invalidate: jest.fn().mockResolvedValue(undefined) };
  const svc = new PerishableTickService(
    db as never,
    cache as never,
    storefront as never,
    activity as never,
    stockBands as never,
    perishable as never,
  );
  /** Run one tick at `when`, freeing the Redis lock first (it would expire in 55s). */
  const tickAt = async (when: Date): Promise<boolean> => {
    redis.clear();
    return svc.tick(when);
  };
  const order = (qty: number, when: Date): void => {
    s.stock += qty;
    s.listStock += qty;
    s.moves.push({ qty, createdAt: when });
  };
  const batch = (qty: number, expiresAt: Date, id = 1n): void => {
    s.batches.push({ id, remaining: qty, expiresAt, closedAt: null, closedReason: null, expiredQty: null });
  };
  return { s, svc, tx, db, cache, redis, activity, stockBands, perishable, storefront, tickAt, order, batch };
}

describe('PerishableTickService', () => {
  it('order at 20:00 consumes 20 → expiry at 21:00 deducts 0', async () => {
    const w = world({ stock: 20 });
    w.s.tracker = { lastStock: 20, lastTickAt: at('19:00') };
    w.batch(20, at('21:00'));
    w.order(-20, at('20:00'));
    await w.tickAt(at('21:00'));
    expect(w.s.stock).toBe(0);
    expect(w.s.expiredStock).toBe(0);
    expect(w.s.batches[0]).toMatchObject({ closedReason: 'expired', expiredQty: 0 });
    expect(w.activity.record).not.toHaveBeenCalled();
  });

  it('expiry with no order deducts everything; an order after expiry finds 0', async () => {
    const w = world({ stock: 20 });
    w.s.tracker = { lastStock: 20, lastTickAt: at('19:00') };
    w.batch(20, at('21:00'));
    await w.tickAt(at('21:00'));
    expect(w.s.stock).toBe(0);
    expect(w.s.listStock).toBe(0);
    expect(w.s.expiredStock).toBe(20);
    expect(w.s.batches[0]).toMatchObject({ closedReason: 'expired', expiredQty: 20, remaining: 0 });
    expect(w.activity.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'sku.stock_changed',
        summary: expect.stringContaining('Expired batch #1'),
        diff: { stock: [20, 0] },
      }),
    );
    expect(w.stockBands.applyAndPublish).toHaveBeenCalledWith([SKU], null);
    expect(w.cache.bumpVersion).toHaveBeenCalledWith('reports');
    expect(w.perishable.invalidate).toHaveBeenCalledWith(5);
    expect(w.s.tracker).toEqual({ lastStock: 0, lastTickAt: at('21:00') });
  });

  it('a return after the sale stays undated and is not expired', async () => {
    const w = world({ stock: 20 });
    w.s.tracker = { lastStock: 20, lastTickAt: at('19:00') };
    w.batch(20, at('21:00'));
    w.order(-20, at('19:30'));
    await w.tickAt(at('19:45'));
    w.order(1, at('20:00'));
    await w.tickAt(at('21:00'));
    expect(w.s.stock).toBe(1);
    expect(w.s.expiredStock).toBe(0);
  });

  it('two concurrent ticks → only one runs and the batch expires once', async () => {
    const w = world({ stock: 20 });
    w.s.tracker = { lastStock: 20, lastTickAt: at('19:00') };
    w.batch(20, at('21:00'));
    w.redis.clear();
    const [a, b] = await Promise.all([w.svc.tick(at('21:00')), w.svc.tick(at('21:00'))]);
    expect([a, b].filter(Boolean)).toHaveLength(1);
    expect(w.s.expiredStock).toBe(20);
    expect(w.db.$transaction).toHaveBeenCalledTimes(1);
  });

  it('Redis down → tick skipped, nothing runs unlocked', async () => {
    const w = world({ stock: 20 });
    w.cache.setNx.mockRejectedValueOnce(new Error('down'));
    expect(await w.svc.tick(at('21:00'))).toBe(false);
    expect(w.db.$queryRaw).not.toHaveBeenCalled();
  });

  it('product toggled off → skipped', async () => {
    const w = world({ stock: 20, perishable: false });
    w.batch(20, at('21:00'));
    await w.tickAt(at('22:00'));
    expect(w.s.stock).toBe(20);
    expect(await w.svc.processSku(w.tx as never, SKU, at('22:00'))).toBeNull();
    expect(w.tx.perishableTracker.updateMany).not.toHaveBeenCalled();
    expect(w.tx.perishableTracker.create).not.toHaveBeenCalled();
  });

  it('refreshes the tracker without batches, so a later batch insert does not invent consumption', async () => {
    const w = world({ stock: 20 });
    w.s.tracker = { lastStock: 20, lastTickAt: at('19:00') };
    w.order(-5, at('19:10'));
    await w.tickAt(at('19:20')); // no batches — tracker must still move to 15
    expect(w.s.tracker).toEqual({ lastStock: 15, lastTickAt: at('19:20') });
    // Batch insert path: stock +10, tracker last_stock += 10.
    w.s.stock += 10;
    w.s.tracker.lastStock += 10;
    w.batch(10, at('23:00'));
    await w.tickAt(at('19:30'));
    expect(w.s.batches[0].remaining).toBe(10);
  });

  it('moves after the cut second are counted once, by the next tick', async () => {
    const w = world({ stock: 20 });
    w.s.tracker = { lastStock: 20, lastTickAt: at('19:00') };
    w.batch(20, at('23:00'));
    w.order(-3, new Date(at('19:30').getTime() + 1000)); // committed after cut
    await w.tickAt(new Date(at('19:30').getTime() + 400));
    expect(w.s.batches[0].remaining).toBe(20); // post-cut move waits for the next tick
    await w.tickAt(at('19:40'));
    expect(w.s.batches[0].remaining).toBe(17); // not double-consumed
    expect(w.s.tracker?.lastStock).toBe(17);
  });

  it('unchanged SKU → no transaction, no writes', async () => {
    const w = world({ stock: 20 });
    w.s.tracker = { lastStock: 20, lastTickAt: at('19:00') };
    w.batch(20, at('23:00'));
    expect(await w.tickAt(at('20:00'))).toBe(true);
    expect(w.db.$transaction).not.toHaveBeenCalled();
    expect(w.s.tracker).toEqual({ lastStock: 20, lastTickAt: at('19:00') });
  });

  it('stock changed by an unlogged writer → processed and consumed', async () => {
    const w = world({ stock: 20 });
    w.s.tracker = { lastStock: 20, lastTickAt: at('19:00') };
    w.batch(20, at('23:00'));
    w.s.stock = 12; // adjustStock / sync — no order move
    await w.tickAt(at('20:00'));
    expect(w.db.$transaction).toHaveBeenCalledTimes(1);
    expect(w.s.batches[0].remaining).toBe(12);
    expect(w.s.tracker).toEqual({ lastStock: 12, lastTickAt: at('20:00') });
  });

  it('tracker.lastTickAt >= cut → processSku is a no-op', async () => {
    const w = world({ stock: 20 });
    w.s.tracker = { lastStock: 20, lastTickAt: at('21:00') };
    w.batch(20, at('20:00'));
    expect(await w.svc.processSku(w.tx as never, SKU, at('21:00'))).toBeNull();
    expect(w.s.stock).toBe(20);
    expect(w.tx.stockBatch.update).not.toHaveBeenCalled();
    expect(w.tx.perishableTracker.updateMany).not.toHaveBeenCalled();
  });

  it('overlapping tick() calls on one replica → second returns immediately', async () => {
    const w = world({ stock: 20 });
    let release!: () => void;
    w.cache.setNx.mockImplementationOnce(
      () => new Promise<boolean>((r) => { release = () => r(true); }),
    );
    const first = w.svc.tick(at('20:00'));
    expect(await w.svc.tick(at('20:00'))).toBe(false);
    expect(w.cache.setNx).toHaveBeenCalledTimes(1);
    release();
    expect(await first).toBe(true);
  });

  it('a failing candidate query is caught, logged, and returns false', async () => {
    const w = world({ stock: 20 });
    w.db.$queryRaw.mockRejectedValueOnce(new Error('db down'));
    await expect(w.tickAt(at('20:00'))).resolves.toBe(false);
  });

  it('cache namespaces are bumped once per sweep', async () => {
    const w = world({ stock: 20 });
    w.s.tracker = { lastStock: 20, lastTickAt: at('19:00') };
    w.batch(20, at('20:00'));
    await w.tickAt(at('21:00'));
    expect(w.cache.bumpVersion.mock.calls.filter(([ns]) => ns === 'catalog')).toHaveLength(1);
    expect(w.storefront.publish).toHaveBeenCalledTimes(1);
  });

  it('no tracker: after-cut moves are not counted twice', async () => {
    const w = world({ stock: 20 });
    w.batch(20, at('23:00'));
    w.order(-3, new Date(at('19:30').getTime() + 1000)); // committed after cut
    await w.tickAt(new Date(at('19:30').getTime() + 400));
    expect(w.s.tracker).toEqual({ lastStock: 20, lastTickAt: at('19:30') });
    expect(w.s.batches[0].remaining).toBe(20);
    await w.tickAt(at('19:40'));
    expect(w.s.batches[0].remaining).toBe(17);
    expect(w.s.tracker?.lastStock).toBe(17);
  });

  it('split re-baseline: sold 20 since last tick at 100, split 80, tick → batches total 80', async () => {
    const w = world({ stock: 100 });
    w.s.tracker = { lastStock: 100, lastTickAt: at('19:00') };
    w.order(-20, at('19:10'));
    // split(80) under the row lock: closes open batches, inserts parts, and
    // re-baselines the tracker to the locked stock at NOW(3).
    w.s.tracker = { lastStock: 80, lastTickAt: at('19:15') };
    w.batch(50, at('23:00'), 1n);
    w.batch(30, at('23:30'), 2n);
    await w.tickAt(at('19:20'));
    expect(w.s.batches.reduce((a, b) => a + b.remaining, 0)).toBe(80);
  });

  it('caches are bumped even when a later page query throws', async () => {
    const w = world({ stock: 20 });
    w.s.tracker = { lastStock: 20, lastTickAt: at('19:00') };
    w.batch(20, at('20:00'));
    w.db.$queryRaw
      .mockResolvedValueOnce(Array.from({ length: PerishableTickService.PAGE }, () => ({ id: SKU })))
      .mockRejectedValueOnce(new Error('db down'));
    await expect(w.tickAt(at('21:00'))).resolves.toBe(false);
    expect(w.s.expiredStock).toBe(20);
    expect(w.cache.bumpVersion.mock.calls.filter(([ns]) => ns === 'catalog')).toHaveLength(1);
    expect(w.storefront.publish).toHaveBeenCalledTimes(1);
  });
});
