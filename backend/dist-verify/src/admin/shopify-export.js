"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SHOPIFY_COLUMNS = exports.SHOPIFY_FORMATS = void 0;
exports.shopifyCategory = shopifyCategory;
exports.variantLabel = variantLabel;
exports.shopifyImageUrl = shopifyImageUrl;
exports.toShopifyRows = toShopifyRows;
exports.toCsv = toCsv;
exports.toInventoryCsv = toInventoryCsv;
exports.toXml = toXml;
exports.SHOPIFY_FORMATS = ['csv', 'xlsx', 'xls', 'pdf', 'xml', 'json', 'url'];
exports.SHOPIFY_COLUMNS = [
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
];
const SHOPIFY_CATEGORIES = {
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
function shopifyCategory(name) {
    return SHOPIFY_CATEGORIES[name.trim().replace(/\.$/, '').toLowerCase()] ?? '';
}
function variantOptions(p) {
    const keys = [...new Set(p.variants.flatMap((v) => v.options.map((o) => o.key)))];
    const countries = new Set(p.variants.map((v) => v.country)).size > 1 ? 1 : 0;
    const out = keys.length + countries > 3
        ? [['Variant', (v) => variantLabel(v) || 'Default']]
        : keys.map((key) => [
            key.charAt(0).toUpperCase() + key.slice(1),
            (v) => v.options.find((o) => o.key === key)?.value ?? 'Default',
        ]);
    if (countries)
        out.push(['Country', (v) => v.country]);
    if (out.length === 0)
        out.push(['Title', () => 'Default Title']);
    return out;
}
function variantLabel(v) {
    return v.options.map((o) => o.value).join(' / ');
}
function shopifyImageUrl(src) {
    if (/^https?:\/\//i.test(src))
        return src;
    const origin = [process.env.PUBLIC_MEDIA_URL, process.env.FRONTEND_ORIGIN?.split(',')[0]]
        .map((o) => o?.trim())
        .find((o) => o && !/\/\/(localhost|127\.0\.0\.1)/.test(o));
    return `${(origin ?? 'https://yallahsell.com').replace(/\/+$/, '')}/${src.replace(/^\/+/, '')}`;
}
function distinctVariants(p) {
    const options = variantOptions(p);
    const seen = new Map();
    for (const v of p.variants) {
        const key = options.map(([, get]) => get(v)).join('\u0000');
        const kept = seen.get(key);
        if (!kept) {
            seen.set(key, { ...v });
        }
        else {
            kept.stock += v.stock;
            kept.price ||= v.price;
        }
    }
    return [...seen.values()];
}
function toShopifyRows(products) {
    const rows = [];
    for (const p of products) {
        const options = variantOptions(p);
        const variants = distinctVariants(p);
        const count = Math.max(1, variants.length, p.images.length);
        for (let i = 0; i < count; i++) {
            const row = { 'URL handle': p.handle };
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
                    row[`Option${(n + 1)} name`] = name;
                });
            }
            const v = variants[i];
            if (v) {
                options.forEach(([, get], n) => {
                    row[`Option${(n + 1)} value`] = get(v);
                });
                Object.assign(row, {
                    SKU: v.sku,
                    Price: v.price,
                    'Compare-at price': Number(p.compareAtPrice) > Number(v.price) ? p.compareAtPrice : '',
                    'Charge tax': 'TRUE',
                    'Inventory tracker': 'shopify',
                    'Inventory quantity': String(v.stock),
                    'Continue selling when out of stock': 'DENY',
                    'Requires shipping': 'TRUE',
                    'Fulfillment service': 'manual',
                });
            }
            else if (i === 0) {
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
function csvCell(value) {
    const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
    return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
function toCsv(rows) {
    const lines = [
        exports.SHOPIFY_COLUMNS.map(csvCell).join(','),
        ...rows.map((r) => exports.SHOPIFY_COLUMNS.map((c) => csvCell(r[c] ?? '')).join(',')),
    ];
    return Buffer.from(`﻿${lines.join('\r\n')}\r\n`, 'utf8');
}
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
function toInventoryCsv(products, location = 'Shop location') {
    const lines = [INVENTORY_COLUMNS.map(csvCell).join(',')];
    for (const p of products) {
        const rows = toShopifyRows([p]);
        for (const r of rows.filter((row) => row['Option1 value'])) {
            const cells = {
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
function xmlText(value) {
    return String(value)
        .replace(/[^\t\n\r -퟿-�\u{10000}-\u{10FFFF}]/gu, '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}
function toXml(products) {
    const tag = (name, value) => `<${name}>${xmlText(value)}</${name}>`;
    const body = products.map((p) => {
        const options = variantOptions(p);
        const variants = distinctVariants(p).map((v) => `<variant>${options.map(([name, get]) => tag(name.toLowerCase(), get(v))).join('')}` +
            tag('sku', v.sku) +
            tag('price', v.price) +
            tag('currency', v.currency) +
            tag('inventory_quantity', v.stock) +
            '</variant>');
        return ('<product>' +
            tag('handle', p.handle) +
            tag('title', p.title) +
            tag('body_html', p.body) +
            tag('product_type', p.type) +
            tag('tags', p.tags) +
            tag('status', p.published ? 'active' : 'draft') +
            tag('compare_at_price', p.compareAtPrice) +
            `<images>${p.images.map((src) => tag('image', src)).join('')}</images>` +
            `<variants>${variants.join('')}</variants>` +
            '</product>');
    });
    return Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>\n<products>\n${body.join('\n')}\n</products>\n`, 'utf8');
}
//# sourceMappingURL=shopify-export.js.map