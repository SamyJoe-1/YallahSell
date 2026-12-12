/**
 * Export Center → EasyOrder and LightFunnels, plus the row formats every
 * platform shares. Built from the Shopify rows so options, merged stock and
 * prices stay identical across platforms.
 */
import { toShopifyRows, type ShopifyProduct, type ShopifyRow } from './shopify-export';

export type Row = Record<string, string>;

/** Header row of EasyOrder's `products-import-sample.xlsx`, same order. */
export const EASYORDER_COLUMNS = [
  'slug',
  'name',
  'price',
  'sale_price',
  'sku',
  'categories',
  'thumb',
  'images',
  'quantity',
  'track_stock',
  'disable_orders_for_no_stock',
  'description',
  'meta_description',
  'variation1',
  'variation2',
  'variation3',
  'variation4',
  'variation5',
  'variation6',
];

/**
 * LightFunnels publishes no import file. These are the field names of its
 * product API, one row per variant.
 */
export const LIGHTFUNNELS_COLUMNS = [
  'slug',
  'title',
  'description',
  'price',
  'compare_at_price',
  'sku',
  'inventory_quantity',
  'images',
  'option1_name',
  'option1_value',
  'option2_name',
  'option2_value',
  'option3_name',
  'option3_value',
];

const OPTION_SLOTS = [1, 2, 3] as const;

function variantRows(rows: ShopifyRow[]): ShopifyRow[] {
  return rows.filter((r) => r['Option1 value']);
}

export function toEasyOrderRows(products: ShopifyProduct[]): Row[] {
  return products.map((p) => {
    const rows = toShopifyRows([p]);
    const variants = variantRows(rows);
    const price = variants[0]?.Price ?? '';
    const discounted = Number(p.compareAtPrice) > Number(price);
    const row: Row = {
      slug: p.handle,
      name: p.title,
      price: discounted ? p.compareAtPrice : price,
      sale_price: discounted ? price : '',
      sku: variants[0]?.SKU ?? '',
      categories: p.type,
      thumb: p.images[0] ?? '',
      images: p.images.slice(1).join(', '),
      quantity: String(
        variants.reduce((sum, r) => sum + Number(r['Inventory quantity'] ?? 0), 0),
      ),
      track_stock: 'true',
      disable_orders_for_no_stock: 'true',
      description: p.body,
      meta_description: p.title,
    };
    let slot = 1;
    for (const n of OPTION_SLOTS) {
      const name = rows[0][`Option${n} name`];
      if (!name || name === 'Title') continue;
      // A comma separates values in this format, so none may survive inside one.
      const values = variants.map((r) => (r[`Option${n} value`] ?? '').replace(/,/g, ' '));
      row[`variation${slot++}`] = `${name}: ${[...new Set(values)].join(', ')}`;
    }
    return row;
  });
}

export function toLightFunnelsRows(products: ShopifyProduct[]): Row[] {
  return products.flatMap((p) => {
    const rows = toShopifyRows([p]);
    return variantRows(rows).map((r) => {
      const row: Row = {
        slug: p.handle,
        title: p.title,
        description: p.body,
        price: r.Price ?? '',
        compare_at_price: r['Compare-at price'] ?? '',
        sku: r.SKU ?? '',
        inventory_quantity: r['Inventory quantity'] ?? '0',
        images: p.images.join(', '),
      };
      for (const n of OPTION_SLOTS) {
        row[`option${n}_name`] = rows[0][`Option${n} name`] ?? '';
        row[`option${n}_value`] = r[`Option${n} value`] ?? '';
      }
      return row;
    });
  });
}

function xmlText(value: string): string {
  return (
    value
      // Characters XML 1.0 cannot carry at all, escaped or not.
      .replace(/[^\t\n\r -퟿-�\u{10000}-\u{10FFFF}]/gu, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
  );
}

export function rowsToCsv(columns: readonly string[], rows: Row[]): Buffer {
  const cell = (value: string): string => {
    // A leading = + - @ runs as a formula when the file is opened in Excel.
    const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const lines = [columns, ...rows.map((r) => columns.map((c) => r[c] ?? ''))];
  return Buffer.from(`﻿${lines.map((l) => l.map(cell).join(',')).join('\r\n')}\r\n`, 'utf8');
}

export function rowsToJson(rows: object[]): Buffer {
  return Buffer.from(JSON.stringify(rows, null, 2), 'utf8');
}

export function rowsToXml(columns: readonly string[], rows: Row[]): Buffer {
  const body = rows.map(
    (r) =>
      `<product>${columns.map((c) => `<${c}>${xmlText(r[c] ?? '')}</${c}>`).join('')}</product>`,
  );
  return Buffer.from(
    `<?xml version="1.0" encoding="UTF-8"?>\n<products>\n${body.join('\n')}\n</products>\n`,
    'utf8',
  );
}

/**
 * `.xls` as Excel 2003 XML: Excel opens it (after asking about the extension).
 * It is not the binary .xls, which would need a new library.
 */
export function rowsToXls(columns: readonly string[], rows: object[]): Buffer {
  const line = (values: string[]): string =>
    `<Row>${values.map((v) => `<Cell><Data ss:Type="String">${xmlText(v)}</Data></Cell>`).join('')}</Row>`;
  const body = [
    line([...columns]),
    ...rows.map((r) => line(columns.map((c) => String((r as Record<string, unknown>)[c] ?? '')))),
  ];
  return Buffer.from(
    '<?xml version="1.0" encoding="UTF-8"?>\n<?mso-application progid="Excel.Sheet"?>\n' +
      '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">' +
      `<Worksheet ss:Name="Products"><Table>\n${body.join('\n')}\n</Table></Worksheet></Workbook>\n`,
    'utf8',
  );
}
