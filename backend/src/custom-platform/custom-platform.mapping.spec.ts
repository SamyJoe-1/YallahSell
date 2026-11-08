import {
  buildBody,
  DEFAULT_MAPPING,
  feedUrl,
  normaliseMapping,
  type CanonicalProduct,
} from './custom-platform.mapping';

const product: CanonicalProduct = {
  id: '42',
  price: 99.5,
  stock: 7,
  title: 'Lamp',
  description: 'A lamp',
  properties: { Color: 'Black' },
  images: ['https://x/1.jpg'],
  skus: [{ sku: 'SA-L-1', price: 99.5, stock: 7, country: 'SA' }],
};

describe('custom platform mapping', () => {
  it('renames keys, nests dotted keys and wraps the list', () => {
    const m = normaliseMapping({
      wrapper: 'data.items',
      product: { title: 'name', description: 'desc', images: 'media', skus: 'variants' },
      sku: { sku: 'code', price: 'pricing.amount', stock: 'qty', country: 'cc' },
    });
    expect(buildBody([product], m)).toEqual({
      data: {
        items: [
          {
            name: 'Lamp',
            desc: 'A lamp',
            media: ['https://x/1.jpg'],
            variants: [{ code: 'SA-L-1', pricing: { amount: 99.5 }, qty: 7, cc: 'SA' }],
          },
        ],
      },
    });
  });

  it('blank wrapper sends a bare array', () => {
    expect(Array.isArray(buildBody([product], { ...DEFAULT_MAPPING, wrapper: '' }))).toBe(true);
  });

  it('rejects duplicate target keys and prototype keys', () => {
    expect(() =>
      normaliseMapping({ product: { title: 'a', description: 'a' }, sku: {} }),
    ).toThrow(/same key/);
    expect(() => normaliseMapping({ product: { title: '__proto__.x' }, sku: {} })).toThrow();
    expect(() => normaliseMapping({ product: {}, sku: {} })).toThrow(/at least one/);
  });

  it('builds URLs and refuses non-http', () => {
    expect(feedUrl('https://a.com/', '/v1/products')).toBe('https://a.com/v1/products');
    expect(() => feedUrl('ftp://a.com', 'x')).toThrow();
    expect(() => feedUrl('http://a.com', 'x')).toThrow(/https/);
    expect(() => feedUrl('https://127.0.0.1', 'x')).toThrow(/Internal/);
  });
});
