import { createHash } from 'node:crypto';
import { Locale } from '../catalog/catalog.models';
import type { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { DEFAULT_MAPPING, normaliseMapping, type CanonicalProduct } from './custom-platform.mapping';
import { CustomPlatformService, type Run } from './custom-platform.service';
import type { CustomPlatformSource, FeedScope } from './custom-platform.source';

jest.mock('../common/net/outbound', () => ({
  ...jest.requireActual<object>('../common/net/outbound'),
  safeRequest: jest.fn(() => Promise.resolve({ status: 200, text: 'ok' })),
}));

const product = (id: number, stock: number): CanonicalProduct => ({
  id: String(id), price: 5, stock, title: `P${id}`, description: '', properties: {}, images: [],
  countries: ['SA'],
  skus: [{ sku: `S${id}`, price: 5, stock, country: 'SA', currency: 'SAR', variants: {} }],
});

/** The push against an in-memory feed: what is sent, and what is remembered as sent. */
function setup(products: CanonicalProduct[]) {
  const pushed = new Map<number, string>();
  const sent: number[] = [];
  const feed = { filters_json: null as unknown };
  const scopes: FeedScope[] = [];
  const platform = { id: 1, name: 'x', base_url: 'https://example.com', headers_enc: null, locale: Locale.en, marketer_id: 7n, created_at: new Date() };
  const row = { id: 1, platform_id: 1, kind: 'products', method: 'POST', path: '', mapping_json: DEFAULT_MAPPING, tested_hash: '', enabled: 1, deleted_at: null };
  const db = {
    $queryRaw: (q: TemplateStringsArray): Promise<unknown[]> => {
      const sql = q.join('?');
      if (sql.includes('FROM custom_platform_pushed'))
        return Promise.resolve([...pushed].map(([product_id, payload_hash]) => ({ product_id, payload_hash })));
      return Promise.resolve([sql.includes('FROM custom_platform_feeds') ? { ...row, ...feed } : platform]);
    },
  };
  const source = { all: (s: FeedScope) => (scopes.push(s), Promise.resolve(products)) };
  const svc = new CustomPlatformService(db as unknown as CatalogPrismaService, source as unknown as CustomPlatformSource);
  const inner = svc as unknown as {
    hashOf: (p: unknown, f: unknown) => string;
    rememberPushed: (id: number, rows: [number, string][]) => Promise<void>;
    logRun: (id: number, t: string, items: CanonicalProduct[]) => Promise<Run>;
  };
  row.tested_hash = inner.hashOf(platform, { method: 'POST', path: '', mapping: normaliseMapping(DEFAULT_MAPPING) });
  inner.rememberPushed = (_id, rows) => (rows.forEach(([id, h]) => pushed.set(id, h)), Promise.resolve());
  inner.logRun = (_id, _t, items) => (sent.push(...items.map((p) => Number(p.id))), Promise.resolve({} as Run));
  const push = async (): Promise<number[]> => {
    sent.length = 0;
    await svc.pushAll(1);
    return [...sent];
  };
  return { push, feed, products, pushed, scopes };
}

describe('products push with filters', () => {
  const key = process.env.SECRETS_KEY;
  beforeAll(() => (process.env.SECRETS_KEY = Buffer.alloc(32, 1).toString('base64')));
  afterAll(() => (key === undefined ? delete process.env.SECRETS_KEY : (process.env.SECRETS_KEY = key)));

  it('no filter: only changes go out, under the same hashes as before', async () => {
    const t = setup([product(1, 3), product(2, 0)]);
    expect(await t.push()).toEqual([1, 2]);
    const body = { title: 'P1', description: '', properties: {}, images: [], skus: [{ sku: 'S1', price: 5, stock: 3, country: 'SA' }] };
    expect(t.pushed.get(1)).toBe(createHash('sha256').update(JSON.stringify(body)).digest('hex'));
    expect(await t.push()).toEqual([]);
    t.products[0] = product(1, 9);
    expect(await t.push()).toEqual([1]);
  });

  it('changing the filters sends every matching product again, once', async () => {
    const t = setup([product(1, 3), product(2, 4)]);
    await t.push();
    t.feed.filters_json = { countries: ['SA'] };
    expect(await t.push()).toEqual([1, 2]);
    expect(await t.push()).toEqual([]);
    expect(t.scopes.at(-1)).toMatchObject({ merchantId: 7n, filters: { countries: ['SA'], type: 'dropshipping' } });
  });

  it('availability yes: skips sold out products, but updates one that sells out later', async () => {
    const t = setup([product(1, 3), product(2, 0)]);
    await t.push();
    t.feed.filters_json = { availability: 'yes' };
    expect(await t.push()).toEqual([1]);
    t.products[0] = product(1, 0);
    expect(await t.push()).toEqual([1]);
    expect(await t.push()).toEqual([]);
  });
});
