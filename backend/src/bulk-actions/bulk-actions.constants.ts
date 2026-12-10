/**
 * Bulk actions (Products ▸ Bulk actions) — the contract of the sheet and the
 * pure value parsing. NO Prisma, NO injection: the column list is published to
 * the browser (auto-mapper) and read here (validator), and two copies drift.
 *
 * Three actions today:
 *   price  → product_price (product_skus.trader_price), selling_price and
 *            upsell_price (product_sell_prices)
 *   stock  → stock, written to BOTH the real and the public (virtual) figure
 *   status → PRODUCT-level: show_price, show_stock (products.show_request),
 *            visibility (products.availability) and approval status. All four
 *            optional; a row must carry at least one.
 *
 * A row is addressed by SKU CODE and/or PRODUCT ID — at least one. Both given
 * means "this SKU code, inside this product".
 */

import { LABELS, PRODUCT_STATUSES, type ProductStatus } from '../catalog/product-status';

export type BulkAction = 'price' | 'stock' | 'status';
export type BulkMarket = 'dropshipping' | 'services';

export const BULK_ACTIONS: readonly BulkAction[] = ['price', 'stock', 'status'];
export const BULK_MARKETS: readonly BulkMarket[] = ['dropshipping', 'services'];

/** Sheet rows per mutation. Mirrors the wizard's chunk size. */
export const BULK_CHUNK_MAX = 200;

/** The door: required for EVERY bulk action, on top of the per-action grant. */
export const BULK_GATE_PERMISSION = 'products.bulk';

/** The permission each action needs — the same grants the product pages use. */
export const BULK_PERMISSION: Record<BulkAction, string> = {
  price: 'products.pricing',
  stock: 'products.stock',
  // The grant the Information page and the Shown/Hidden switch use. The
  // approval-status column is ALSO checked per row against the caller's gates.
  status: 'products.manage',
};

export interface BulkColumn {
  key: string;
  label: string;
  required: boolean;
  hint: string;
  aliases: string[];
}

const KEY_COLUMNS: BulkColumn[] = [
  {
    key: 'sku',
    label: 'SKU',
    required: false,
    hint: 'SKU code. SKU or Product ID — at least one.',
    aliases: ['sku', 'sku code', 'sku_code', 'item code', 'code', 'رمز', 'كود', 'كود المنتج'],
  },
  {
    key: 'product_id',
    label: 'Product ID',
    required: false,
    hint: 'Numeric product id. SKU or Product ID — at least one.',
    aliases: ['product id', 'product_id', 'productid', 'pid', 'رقم المنتج', 'معرف المنتج'],
  },
];

const PRICE_COLUMNS: BulkColumn[] = [
  {
    key: 'product_price',
    label: 'Product price',
    required: false,
    hint: 'Cost / trader price. Blank = leave as is.',
    aliases: ['product price', 'trader price', 'cost', 'cost price', 'سعر المنتج', 'سعر التاجر'],
  },
  {
    key: 'selling_price',
    label: 'Selling price',
    required: false,
    hint: 'Blank = leave as is.',
    aliases: ['selling price', 'sell price', 'sale price', 'سعر البيع'],
  },
  {
    key: 'upsell_price',
    label: 'Upsell price',
    required: false,
    hint: 'Blank = leave as is.',
    aliases: ['upsell price', 'up sell price', 'up-sell price', 'upsell', 'سعر الرفع'],
  },
];

const STOCK_COLUMNS: BulkColumn[] = [
  {
    key: 'stock',
    label: 'Stock',
    required: true,
    hint: 'Whole units. Sets the real AND the public stock.',
    aliases: ['stock', 'quantity', 'qty', 'units', 'available', 'الكمية', 'المخزون'],
  },
];

const STATUS_COLUMNS: BulkColumn[] = [
  {
    key: 'show_price',
    label: 'Show price',
    required: false,
    hint: 'show / hide the price on the marketplace. Blank = leave as is.',
    aliases: ['show price', 'show_price', 'price visible', 'price visibility', 'إظهار السعر', 'عرض السعر'],
  },
  {
    key: 'show_stock',
    label: 'Show stock',
    required: false,
    hint: 'show / hide the stock on the marketplace. Blank = leave as is.',
    aliases: ['show stock', 'show_stock', 'stock visible', 'stock visibility', 'إظهار المخزون', 'عرض المخزون'],
  },
  {
    key: 'visibility',
    label: 'Visibility',
    required: false,
    hint: 'show / hide the product on the storefront listings. Blank = leave as is.',
    aliases: ['visibility', 'visible', 'availability', 'shown', 'hidden', 'الظهور', 'إظهار المنتج'],
  },
  {
    key: 'status',
    label: 'Status',
    required: false,
    hint: 'Approval status, e.g. accepted_admin or "Accepted — Live". Blank = leave as is.',
    aliases: ['status', 'approval status', 'product status', 'الحالة', 'حالة المنتج'],
  },
];

export function bulkColumns(action: BulkAction): BulkColumn[] {
  const own = action === 'price' ? PRICE_COLUMNS : action === 'stock' ? STOCK_COLUMNS : STATUS_COLUMNS;
  return [...KEY_COLUMNS, ...own];
}

/* ══════════════════════════════════════════════════════════════════════════
 * VALUE PARSING
 * ══════════════════════════════════════════════════════════════════════════ */

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

function normaliseNumber(raw: string): string {
  return raw
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)))
    .replace(/٫/g, '.')
    .replace(/[\s,٬]/g, '')
    .trim();
}

export type Parsed<T> = { ok: true; value: T | null } | { ok: false; error: string };

/** Money: blank → null (leave as is); otherwise a positive number, 2dp. */
export function parseMoneyCell(raw: string | null | undefined, label: string): Parsed<string> {
  const s = normaliseNumber(raw ?? '');
  if (!s) return { ok: true, value: null };
  if (!/^\d{1,10}(\.\d{1,4})?$/.test(s)) {
    return { ok: false, error: `${label} "${(raw ?? '').slice(0, 20)}" is not a valid number.` };
  }
  const n = Number(s);
  if (!(n > 0)) return { ok: false, error: `${label} must be greater than zero.` };
  if (n > 9_999_999_999.99) return { ok: false, error: `${label} is too large.` };
  return { ok: true, value: n.toFixed(2) };
}

/** Stock: blank → null (the row has nothing to do); otherwise whole units ≥ 0. */
export function parseStockCell(raw: string | null | undefined): Parsed<number> {
  const s = normaliseNumber(raw ?? '');
  if (!s) return { ok: true, value: null };
  if (!/^\d{1,9}(\.0+)?$/.test(s)) {
    return { ok: false, error: `Stock "${(raw ?? '').slice(0, 20)}" must be a whole number of units, zero or more.` };
  }
  return { ok: true, value: Number(s.split('.')[0]) };
}

export function parseProductIdCell(raw: string | null | undefined): Parsed<number> {
  const s = normaliseNumber(raw ?? '').replace(/^#/, '');
  if (!s) return { ok: true, value: null };
  if (!/^\d{1,10}(\.0+)?$/.test(s)) {
    return { ok: false, error: `Product ID "${(raw ?? '').slice(0, 20)}" is not a number.` };
  }
  const n = Number(s.split('.')[0]);
  if (n < 1 || n > 4_294_967_295) return { ok: false, error: 'Product ID is out of range.' };
  return { ok: true, value: n };
}

const TRUE_WORDS = new Set(['show', 'shown', 'visible', 'yes', 'y', 'true', '1', 'on', 'إظهار', 'اظهار', 'ظاهر', 'نعم']);
const FALSE_WORDS = new Set(['hide', 'hidden', 'invisible', 'no', 'n', 'false', '0', 'off', 'إخفاء', 'اخفاء', 'مخفي', 'لا']);

/** Show/hide: blank → null (leave as is); show/yes/1/true → true; hide/no/0/false → false. */
export function parseToggleCell(raw: string | null | undefined, label: string): Parsed<boolean> {
  const s = normaliseNumber(raw ?? '').toLowerCase();
  if (!s) return { ok: true, value: null };
  if (TRUE_WORDS.has(s)) return { ok: true, value: true };
  if (FALSE_WORDS.has(s)) return { ok: true, value: false };
  return { ok: false, error: `${label} "${(raw ?? '').slice(0, 20)}" must be show or hide.` };
}

/** Approval status: the key (accepted_admin) or its label (Accepted — Live), any case / punctuation. */
export function parseStatusCell(raw: string | null | undefined): Parsed<ProductStatus> {
  const s = (raw ?? '').trim();
  if (!s) return { ok: true, value: null };
  const flat = (v: string): string => v.toLowerCase().replace(/[^a-z]/g, '');
  const want = flat(s);
  const hit = PRODUCT_STATUSES.find((k) => flat(k) === want || flat(LABELS[k]) === want);
  if (!hit) return { ok: false, error: `Status "${s.slice(0, 30)}" is not a product status.` };
  return { ok: true, value: hit };
}
