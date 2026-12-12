import {
  EASYORDER_COLUMNS,
  rowsToCsv,
  rowsToXls,
  toEasyOrderRows,
  toLightFunnelsRows,
} from './platform-export';
import type { ShopifyProduct } from './shopify-export';

const variant = (size: string, stock: number) => ({
  sku: `S-${size}`,
  options: [{ key: 'size', value: size }],
  country: 'Egypt',
  currency: 'EGP',
  price: '279.00',
  stock,
});

const shirt: ShopifyProduct = {
  handle: 'shirt',
  title: 'Shirt',
  body: 'a & b',
  type: 'Clothes',
  tags: '',
  published: true,
  compareAtPrice: '320.00',
  images: ['https://x.test/1.jpg', 'https://x.test/2.jpg', 'https://x.test/3.jpg'],
  variants: [variant('S', 4), variant('M', 7)],
};

describe('platform exports', () => {
  it('builds one EasyOrder row per product', () => {
    const [row, ...rest] = toEasyOrderRows([shirt]);
    expect(rest).toHaveLength(0);
    expect(row).toMatchObject({
      price: '320.00',
      sale_price: '279.00',
      quantity: '11',
      thumb: 'https://x.test/1.jpg',
      images: 'https://x.test/2.jpg, https://x.test/3.jpg',
      variation1: 'Size: S, M',
    });
    expect(Object.keys(row).every((k) => EASYORDER_COLUMNS.includes(k))).toBe(true);
  });

  it('builds one LightFunnels row per variant', () => {
    expect(toLightFunnelsRows([shirt]).map((r) => r.inventory_quantity)).toEqual(['4', '7']);
  });

  it('escapes CSV and XLS cells', () => {
    expect(rowsToCsv(['a'], [{ a: '=1,2' }]).toString()).toContain('"\'=1,2"');
    expect(rowsToXls(['a'], [{ a: 'a & <b>' }]).toString()).toContain('a &amp; &lt;b&gt;');
  });
});
