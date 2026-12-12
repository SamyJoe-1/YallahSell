/**
 * Export Center → Shopify. Pure functions: catalog records in, Shopify's
 * product-template layout out (one row per variant/image, grouped by URL handle).
 */

export const SHOPIFY_FORMATS = ['csv', 'xlsx', 'xls', 'pdf', 'xml', 'json', 'url'] as const;
export type ShopifyFormat = (typeof SHOPIFY_FORMATS)[number];

export interface ShopifyVariant {
  sku: string;
  /** Varieties, e.g. `[{key:'color',value:'black'}]`; empty without any. */
  options: Array<{ key: string; value: string }>;
  country: string;
  currency: string;
  price: string;
  stock: number;
}

export interface ShopifyProduct {
  handle: string;
  title: string;
  body: string;
  type: string;
  tags: string;
  published: boolean;
  compareAtPrice: string;
  images: string[];
  variants: ShopifyVariant[];
}

/** Header row of Shopify's `product_template.csv`, same names, same order. */
export const SHOPIFY_COLUMNS = [
  'Title',
  'URL handle',
  'Description',
  'Vendor',
  'Product category',
  'Type',
  'Tags',
  'Published on online store',
  'Status',
  'SKU',
  'Variant Barcodes',
  'Option1 name',
  'Option1 value',
  'Option1 Linked To',
  'Option2 name',
  'Option2 value',
  'Option2 Linked To',
  'Option3 name',
  'Option3 value',
  'Option3 Linked To',
  'Price',
  'Compare-at price',
  'Cost per item',
  'Charge tax',
  'Tax code',
  'Unit price total measure',
  'Unit price total measure unit',
  'Unit price base measure',
  'Unit price base measure unit',
  'Inventory tracker',
  'Inventory quantity',
  'Continue selling when out of stock',
  'Weight value (grams)',
  'Weight unit for display',
  'Requires shipping',
  'Fulfillment service',
  'Product image URL',
  'Image position',
  'Image alt text',
  'Variant image URL',
  'Gift card',
  'SEO title',
  'SEO description',
  'Color (product.metafields.shopify.color-pattern)',
  'Google Shopping / Google product category',
  'Google Shopping / Gender',
  'Google Shopping / Age group',
  'Google Shopping / Manufacturer part number (MPN)',
  'Google Shopping / Ad group name',
  'Google Shopping / Ads labels',
  'Google Shopping / Condition',
  'Google Shopping / Custom product',
  'Google Shopping / Custom label 0',
  'Google Shopping / Custom label 1',
  'Google Shopping / Custom label 2',
  'Google Shopping / Custom label 3',
  'Google Shopping / Custom label 4',
  'Packed product length',
  'Packed product width',
  'Packed product height',
  'Packed product dimension unit',
] as const;

export type ShopifyRow = Partial<Record<(typeof SHOPIFY_COLUMNS)[number], string>>;

/**
 * Our category (lower-case, no trailing dot) → Shopify's product taxonomy.
 * A category missing here exports with an empty `Product category`.
 */
const SHOPIFY_CATEGORIES: Record<string, string> = {
  'beauty & personal care': 'Health & Beauty > Personal Care',
  'health & wellness': 'Health & Beauty > Health Care',
  electronics: 'Electronics',
  'home & kitchen': 'Home & Garden > Kitchen & Dining',
  'car accessories': 'Vehicles & Parts > Vehicle Parts & Accessories',
  'watches and accessories': 'Apparel & Accessories > Jewelry > Watches',
  'adults products': 'Mature',
  'baby & kids': 'Baby & Toddler',
  equipment: 'Hardware > Tools',
  automotive: 'Vehicles & Parts',
  'sports & outdoors': 'Sporting Goods',
  perfumes: 'Health & Beauty > Personal Care > Cosmetics > Perfumes & Colognes',
  'home appliances': 'Home & Garden > Household Appliances',
  'bags and shoes': 'Apparel & Accessories',
};

export function shopifyCategory(name: string): string {
  return SHOPIFY_CATEGORIES[name.trim().replace(/\.$/, '').toLowerCase()] ?? '';
}

type Option = [name: string, value: (v: ShopifyVariant) => string];

/**
 * One Shopify option per variety (Size, Color, …) plus `Country` when the
 * product sells in more than one. Shopify allows three, so beyond that the
 * varieties merge into one `Variant`. With neither: `Title / Default Title`.
 */
function variantOptions(p: ShopifyProduct): Option[] {
  const keys = [...new Set(p.variants.flatMap((v) => v.options.map((o) => o.key)))];
  const countries = new Set(p.variants.map((v) => v.country)).size > 1 ? 1 : 0;
  const out: Option[] =
    keys.length + countries > 3
      ? [['Variant', (v) => variantLabel(v) || 'Default']]
      : keys.map((key) => [
          key.charAt(0).toUpperCase() + key.slice(1),
          (v) => v.options.find((o) => o.key === key)?.value ?? 'Default',
        ]);
  if (countries) out.push(['Country', (v) => v.country]);
  if (out.length === 0) out.push(['Title', () => 'Default Title']);
  return out;
}

export function variantLabel(v: ShopifyVariant): string {
  return v.options.map((o) => o.value).join(' / ');
}

/**
 * Shopify downloads each image itself, so the URL has to be absolute and
 * public. Read when called: the env is not loaded yet when modules are
 * imported, and a localhost origin is useless to Shopify.
 */
export function shopifyImageUrl(src: string): string {
  if (/^https?:\/\//i.test(src)) return src;
  const origin = [process.env.PUBLIC_MEDIA_URL, process.env.FRONTEND_ORIGIN?.split(',')[0]]
    .map((o) => o?.trim())
    .find((o) => o && !/\/\/(localhost|127\.0\.0\.1)/.test(o));
  return `${(origin ?? 'https://yallahsell.com').replace(/\/+$/, '')}/${src.replace(/^\/+/, '')}`;
}

/**
 * Shopify rejects two variants with the same option values, so SKUs that share
 * them (one per owner) become one variant holding their total stock.
 */
function distinctVariants(p: ShopifyProduct): ShopifyVariant[] {
  const options = variantOptions(p);
  const seen = new Map<string, ShopifyVariant>();
  for (const v of p.variants) {
    const key = options.map(([, get]) => get(v)).join('\u0000');
    const kept = seen.get(key);
    if (!kept) {
      seen.set(key, { ...v });
    } else {
      kept.stock += v.stock;
      kept.price ||= v.price;
    }
  }
  return [...seen.values()];
}

export function toShopifyRows(products: ShopifyProduct[]): ShopifyRow[] {
  const rows: ShopifyRow[] = [];
  for (const p of products) {
    const options = variantOptions(p);
    const variants = distinctVariants(p);
    const count = Math.max(1, variants.length, p.images.length);
    for (let i = 0; i < count; i++) {
      const row: ShopifyRow = { 'URL handle': p.handle };
      if (i === 0) {
        Object.assign(row, {
          Title: p.title,
          Description: p.body,
          'Product category': shopifyCategory(p.type),
          Type: p.type,
          Tags: p.tags,
          'Published on online store': p.published ? 'TRUE' : 'FALSE',
          Status: p.published ? 'Active' : 'Draft',
          'Gift card': 'FALSE',
          'SEO title': p.title,
        });
        options.forEach(([name], n) => {
          row[`Option${(n + 1) as 1 | 2 | 3} name`] = name;
        });
      }
      const v = variants[i];
      if (v) {
        options.forEach(([, get], n) => {
          row[`Option${(n + 1) as 1 | 2 | 3} value`] = get(v);
        });
        Object.assign(row, {
          SKU: v.sku,
          Price: v.price,
          'Compare-at price':
            Number(p.compareAtPrice) > Number(v.price) ? p.compareAtPrice : '',
          'Charge tax': 'TRUE',
          'Inventory tracker': 'shopify',
          'Inventory quantity': String(v.stock),
          'Continue selling when out of stock': 'DENY',
          'Requires shipping': 'TRUE',
          'Fulfillment service': 'manual',
        });
      } else if (i === 0) {
        row['Option1 value'] = 'Default Title';
      }
      if (p.images[i]) {
        row['Product image URL'] = p.images[i];
        row['Image position'] = String(i + 1);
        row['Image alt text'] = p.title;
      }
      rows.push(row);
    }
  }
  return rows;
}

function csvCell(value: string): string {
  // A leading = + - @ runs as a formula when the file is opened in Excel.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(rows: ShopifyRow[]): Buffer {
  const lines = [
    SHOPIFY_COLUMNS.map(csvCell).join(','),
    ...rows.map((r) => SHOPIFY_COLUMNS.map((c) => csvCell(r[c] ?? '')).join(',')),
  ];
  // The BOM is what makes Excel read Arabic as UTF-8.
  return Buffer.from(`﻿${lines.join('\r\n')}\r\n`, 'utf8');
}

/** Header row of the file Shopify's own Inventory → Export produces. */
const INVENTORY_COLUMNS = [
  'Handle',
  'Title',
  'Option1 Name',
  'Option1 Value',
  'Option2 Name',
  'Option2 Value',
  'Option3 Name',
  'Option3 Value',
  'SKU',
  'HS Code',
  'COO',
  'Location',
  'Bin name',
  'Incoming (not editable)',
  'Unavailable (not editable)',
  'Committed (not editable)',
  'Available (not editable)',
  'On hand (current)',
  'On hand (new)',
];

/**
 * For shops with several locations, where the product import drops the stock:
 * this goes in through Products → Inventory → Import. `Location` has to match
 * the shop's location name; this is the one Shopify creates by default.
 */
export function toInventoryCsv(products: ShopifyProduct[], location = 'Shop location'): Buffer {
  const lines = [INVENTORY_COLUMNS.map(csvCell).join(',')];
  for (const p of products) {
    const rows = toShopifyRows([p]);
    for (const r of rows.filter((row) => row['Option1 value'])) {
      const cells: Record<string, string | undefined> = {
        Handle: p.handle,
        Title: p.title,
        'Option1 Name': rows[0]['Option1 name'],
        'Option1 Value': r['Option1 value'],
        'Option2 Name': rows[0]['Option2 name'],
        'Option2 Value': r['Option2 value'],
        'Option3 Name': rows[0]['Option3 name'],
        'Option3 Value': r['Option3 value'],
        SKU: r.SKU,
        Location: location,
        'On hand (new)': r['Inventory quantity'] ?? '0',
      };
      lines.push(INVENTORY_COLUMNS.map((c) => csvCell(cells[c] ?? '')).join(','));
    }
  }
  return Buffer.from(`${lines.join('\r\n')}\r\n`, 'utf8');
}

function xmlText(value: string | number): string {
  return String(value)
    // Characters XML 1.0 cannot carry at all, escaped or not.
    .replace(/[^\t\n\r -퟿-�\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function toXml(products: ShopifyProduct[]): Buffer {
  const tag = (name: string, value: string | number): string =>
    `<${name}>${xmlText(value)}</${name}>`;
  const body = products.map((p) => {
    const options = variantOptions(p);
    const variants = distinctVariants(p).map(
      (v) =>
        `<variant>${options.map(([name, get]) => tag(name.toLowerCase(), get(v))).join('')}` +
        tag('sku', v.sku) +
        tag('price', v.price) +
        tag('currency', v.currency) +
        tag('inventory_quantity', v.stock) +
        '</variant>',
    );
    return (
      '<product>' +
      tag('handle', p.handle) +
      tag('title', p.title) +
      tag('body_html', p.body) +
      tag('product_type', p.type) +
      tag('tags', p.tags) +
      tag('status', p.published ? 'active' : 'draft') +
      tag('compare_at_price', p.compareAtPrice) +
      `<images>${p.images.map((src) => tag('image', src)).join('')}</images>` +
      `<variants>${variants.join('')}</variants>` +
      '</product>'
    );
  });
  return Buffer.from(
    `<?xml version="1.0" encoding="UTF-8"?>\n<products>\n${body.join('\n')}\n</products>\n`,
    'utf8',
  );
}
