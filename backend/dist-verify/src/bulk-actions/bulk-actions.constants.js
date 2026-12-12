"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BULK_PERMISSION = exports.BULK_GATE_PERMISSION = exports.BULK_CHUNK_MAX = exports.BULK_MARKETS = exports.BULK_ACTIONS = void 0;
exports.bulkColumns = bulkColumns;
exports.parseMoneyCell = parseMoneyCell;
exports.parseStockCell = parseStockCell;
exports.parseProductIdCell = parseProductIdCell;
exports.parseToggleCell = parseToggleCell;
exports.parseStatusCell = parseStatusCell;
const product_status_1 = require("../catalog/product-status");
exports.BULK_ACTIONS = ['price', 'stock', 'status'];
exports.BULK_MARKETS = ['dropshipping', 'services'];
exports.BULK_CHUNK_MAX = 200;
exports.BULK_GATE_PERMISSION = 'products.bulk';
exports.BULK_PERMISSION = {
    price: 'products.pricing',
    stock: 'products.stock',
    status: 'products.manage',
};
const KEY_COLUMNS = [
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
const PRICE_COLUMNS = [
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
const STOCK_COLUMNS = [
    {
        key: 'stock',
        label: 'Stock',
        required: true,
        hint: 'Whole units. Sets the real AND the public stock.',
        aliases: ['stock', 'quantity', 'qty', 'units', 'available', 'الكمية', 'المخزون'],
    },
];
const STATUS_COLUMNS = [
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
function bulkColumns(action) {
    const own = action === 'price' ? PRICE_COLUMNS : action === 'stock' ? STOCK_COLUMNS : STATUS_COLUMNS;
    return [...KEY_COLUMNS, ...own];
}
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
function normaliseNumber(raw) {
    return raw
        .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)))
        .replace(/٫/g, '.')
        .replace(/[\s,٬]/g, '')
        .trim();
}
function parseMoneyCell(raw, label) {
    const s = normaliseNumber(raw ?? '');
    if (!s)
        return { ok: true, value: null };
    if (!/^\d{1,10}(\.\d{1,4})?$/.test(s)) {
        return { ok: false, error: `${label} "${(raw ?? '').slice(0, 20)}" is not a valid number.` };
    }
    const n = Number(s);
    if (!(n > 0))
        return { ok: false, error: `${label} must be greater than zero.` };
    if (n > 9_999_999_999.99)
        return { ok: false, error: `${label} is too large.` };
    return { ok: true, value: n.toFixed(2) };
}
function parseStockCell(raw) {
    const s = normaliseNumber(raw ?? '');
    if (!s)
        return { ok: true, value: null };
    if (!/^\d{1,9}(\.0+)?$/.test(s)) {
        return { ok: false, error: `Stock "${(raw ?? '').slice(0, 20)}" must be a whole number of units, zero or more.` };
    }
    return { ok: true, value: Number(s.split('.')[0]) };
}
function parseProductIdCell(raw) {
    const s = normaliseNumber(raw ?? '').replace(/^#/, '');
    if (!s)
        return { ok: true, value: null };
    if (!/^\d{1,10}(\.0+)?$/.test(s)) {
        return { ok: false, error: `Product ID "${(raw ?? '').slice(0, 20)}" is not a number.` };
    }
    const n = Number(s.split('.')[0]);
    if (n < 1 || n > 4_294_967_295)
        return { ok: false, error: 'Product ID is out of range.' };
    return { ok: true, value: n };
}
const TRUE_WORDS = new Set(['show', 'shown', 'visible', 'yes', 'y', 'true', '1', 'on', 'إظهار', 'اظهار', 'ظاهر', 'نعم']);
const FALSE_WORDS = new Set(['hide', 'hidden', 'invisible', 'no', 'n', 'false', '0', 'off', 'إخفاء', 'اخفاء', 'مخفي', 'لا']);
function parseToggleCell(raw, label) {
    const s = normaliseNumber(raw ?? '').toLowerCase();
    if (!s)
        return { ok: true, value: null };
    if (TRUE_WORDS.has(s))
        return { ok: true, value: true };
    if (FALSE_WORDS.has(s))
        return { ok: true, value: false };
    return { ok: false, error: `${label} "${(raw ?? '').slice(0, 20)}" must be show or hide.` };
}
function parseStatusCell(raw) {
    const s = (raw ?? '').trim();
    if (!s)
        return { ok: true, value: null };
    const flat = (v) => v.toLowerCase().replace(/[^a-z]/g, '');
    const want = flat(s);
    const hit = product_status_1.PRODUCT_STATUSES.find((k) => flat(k) === want || flat(product_status_1.LABELS[k]) === want);
    if (!hit)
        return { ok: false, error: `Status "${s.slice(0, 30)}" is not a product status.` };
    return { ok: true, value: hit };
}
//# sourceMappingURL=bulk-actions.constants.js.map