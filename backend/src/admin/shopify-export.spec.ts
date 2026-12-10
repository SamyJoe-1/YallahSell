import { SHOPIFY_COLUMNS, shopifyImageUrl, toCsv, toInventoryCsv, toShopifyRows, toXml, type ShopifyProduct } from './shopify-export';

const shirt: ShopifyProduct = {
  handle: 'band-shirt',
  title: 'The Band, "Tee"',
  body: '<p>a & b</p>',
  type: 'Shirts',
  tags: 'men, casual',
  published: true,
  compareAtPrice: '24.99',
  images: ['https://x.test/1.jpg', 'https://x.test/2.jpg', 'https://x.test/3.jpg'],
  variants: ['green', 'gray'].map((color) => ({
    sku: `TEE-${color}`,
    options: [{ key: 'size', value: 'S' }, { key: 'color', value: color }],
    country: 'Egypt',
    currency: 'EGP',
    price: '19.99',
    stock: 4,
  })),
};

describe('shopify export', () => {
  it('uses the template header', () => {
    expect(SHOPIFY_COLUMNS).toHaveLength(61);
    // slice(1) skips the UTF-8 BOM.
    expect(toCsv([]).toString().slice(1).startsWith('Title,URL handle,Description,Vendor,Product category,')).toBe(true);
  });

  it('adds up the stock of SKUs that share a variant', () => {
    const sku = shirt.variants[0];
    const [row] = toShopifyRows([
      { ...shirt, images: [], variants: [{ ...sku, stock: 0 }, { ...sku, stock: 7 }] },
    ]);
    expect(row['Inventory quantity']).toBe('7');
  });

  it('makes an upload path a public URL even on a localhost setup', () => {
    const before = process.env.FRONTEND_ORIGIN;
    process.env.FRONTEND_ORIGIN = 'http://localhost:3000';
    expect(shopifyImageUrl('/uploads/a.jpg')).toBe('https://yallahsell.com/uploads/a.jpg');
    process.env.FRONTEND_ORIGIN = before;
  });

  it('puts product fields on the first row only, then variants and images', () => {
    const rows = toShopifyRows([shirt]);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({ Title: shirt.title, 'Option1 name': 'Size', 'Option2 name': 'Color', 'Option2 value': 'green', SKU: 'TEE-green' });
    expect(rows[1]).toMatchObject({ 'URL handle': 'band-shirt', 'Option2 value': 'gray' });
    expect(rows[1].Title).toBeUndefined();
    expect(rows[1]['Option1 name']).toBeUndefined();
    expect(rows[2]).toMatchObject({ 'Image position': '3' });
    expect(rows[2].SKU).toBeUndefined();
  });

  it('maps our category to the Shopify one', () => {
    const [row] = toShopifyRows([{ ...shirt, type: 'Watches and Accessories.' }]);
    expect(row['Product category']).toBe('Apparel & Accessories > Jewelry > Watches');
  });

  it('builds the inventory file with one row per variant', () => {
    const [header, ...rows] = toInventoryCsv([shirt]).toString().trim().split('\r\n');
    const cols = header.split(',');
    expect(cols).toContain('On hand (new)');
    expect(rows).toHaveLength(toShopifyRows([shirt]).filter((r) => r['Option1 value']).length);
    expect(rows[0]).toContain(',Shop location,');
    expect(rows[0].endsWith(`,${toShopifyRows([shirt])[0]['Inventory quantity']}`)).toBe(true);
  });

  it('gives a product without varieties the default option', () => {
    const [row] = toShopifyRows([{ ...shirt, images: [], variants: [] }]);
    expect(row).toMatchObject({ 'Option1 name': 'Title', 'Option1 value': 'Default Title' });
  });

  it('escapes CSV and XML', () => {
    expect(toCsv(toShopifyRows([shirt])).toString()).toContain('"The Band, ""Tee"""');
    expect(toXml([shirt]).toString()).toContain('&lt;p&gt;a &amp; b&lt;/p&gt;');
  });
});
