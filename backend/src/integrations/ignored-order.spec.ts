/**
 * 155 - "Specific products". Pinned: which orders are ignored, and that the answer comes from Redis.
 */
import { isIgnoredOrder } from './ignored-order';
import { dropPickedSkusOfProduct, refreshPickedSkus } from './picked-skus';
import { IntakeQueueService } from './intake-queue.service';

function make(codes: string[]) {
  const store = new Map<string, unknown>();
  const cache = {
    getOrLoad: jest.fn(async (k: string, _t: number, load: () => Promise<unknown>) => {
      if (!store.has(k)) store.set(k, await load());
      return store.get(k);
    }),
    set: jest.fn(async (k: string, v: unknown) => void store.set(k, v)),
    del: jest.fn(async (...ks: string[]) => ks.forEach((k) => store.delete(k))),
  };
  const live = { codes };
  const findMany = jest.fn(async (a: { distinct?: unknown }) =>
    a.distinct
      ? [{ integrationId: '1' }]
      : live.codes.map((code) => ({ sku: { skuList: { code } } })),
  );
  return { db: { integrationProduct: { findMany } } as never, cache: cache as never, store, findMany, live };
}
const shopify = (...skus: Array<string | null>) =>
  JSON.stringify({ line_items: skus.map((sku) => ({ sku, quantity: 1 })) });
const easy = (sku: string) => JSON.stringify({ cart_items: [{ product: { sku } }] });

describe('isIgnoredOrder', () => {
  const run = (m: ReturnType<typeof make>, body: string, source: 'shopify' | 'easy_order' = 'shopify') =>
    isIgnoredOrder(m.db, m.cache, '1', source, body);

  it('nothing picked = all products: never ignored', async () => {
    expect(await run(make([]), shopify('X'))).toBe(false);
  });
  it('none of the products picked: ignored, on both platforms', async () => {
    expect(await run(make(['A']), shopify('X', 'Y'))).toBe(true);
    expect(await run(make(['A']), easy('X'), 'easy_order')).toBe(true);
  });
  it('some picked, some not: NOT ignored (it fails normally and can be fixed)', async () => {
    expect(await run(make(['A']), shopify('A', 'X'))).toBe(false);
  });
  it('same code in another case is the same product', async () => {
    expect(await run(make(['Sa-1']), shopify('SA-1'))).toBe(false);
  });
  it('no SKU at all, or an unreadable body: left to the usual path', async () => {
    expect(await run(make(['A']), shopify(null))).toBe(false);
    expect(await run(make(['A']), 'not json')).toBe(false);
  });
  it('a custom platform is read through its own mapping', async () => {
    const m = make(['A']);
    const custom = { platformUrl: null, document: { version: 1, fields: {}, products: {} } };
    expect(await isIgnoredOrder(m.db, m.cache, '1', 'custom', '{}', { custom: custom as never })).toBe(false);
  });
  it('a failing check never loses the order', async () => {
    const m = make(['A']);
    m.findMany.mockRejectedValue(new Error('db down') as never);
    expect(await run(m, shopify('X'))).toBe(false);
  });

  it('asks MySQL once, then only Redis; a save and a renamed SKU refresh it', async () => {
    const m = make(['A']);
    await run(m, shopify('X'));
    await run(m, shopify('X'));
    expect(m.findMany).toHaveBeenCalledTimes(1);

    m.live.codes = ['X'];
    await refreshPickedSkus(m.db, m.cache, '1');
    m.findMany.mockClear();
    expect(await run(m, shopify('X'))).toBe(false);
    expect(m.findMany).not.toHaveBeenCalled();

    m.live.codes = ['X-NEW'];
    await dropPickedSkusOfProduct(m.db, m.cache, 5);
    expect(await run(m, shopify('X-NEW'))).toBe(false);
    expect(await run(m, shopify('X'))).toBe(true);
  });
});

describe('enqueue ignored', () => {
  it('is one insert: no counter, no pending job, nothing for the worker', async () => {
    const createMany = jest.fn().mockResolvedValue({ count: 1 });
    const update = jest.fn();
    const q = new IntakeQueueService(
      { integrationIntakeJob: { createMany }, integration: { update } } as never,
      { bumpVersion: jest.fn() } as never,
      {} as never,
      {} as never,
    );
    const out = await q.enqueue({ integrationId: '1', source: 'shopify', eventId: 'e', rawPayload: '{}', ignored: true });
    expect(out).toBe('ignored');
    expect(createMany.mock.calls[0][0].data[0].status).toBe('ignored');
    expect(update).not.toHaveBeenCalled();
  });
});
