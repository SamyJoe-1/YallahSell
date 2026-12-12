"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LIGHTFUNNELS_COLUMNS = exports.EASYORDER_COLUMNS = void 0;
exports.toEasyOrderRows = toEasyOrderRows;
exports.toLightFunnelsRows = toLightFunnelsRows;
exports.rowsToCsv = rowsToCsv;
exports.rowsToJson = rowsToJson;
exports.rowsToXml = rowsToXml;
exports.rowsToXls = rowsToXls;
const shopify_export_1 = require("./shopify-export");
exports.EASYORDER_COLUMNS = [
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
exports.LIGHTFUNNELS_COLUMNS = [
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
const OPTION_SLOTS = [1, 2, 3];
function variantRows(rows) {
    return rows.filter((r) => r['Option1 value']);
}
function toEasyOrderRows(products) {
    return products.map((p) => {
        const rows = (0, shopify_export_1.toShopifyRows)([p]);
        const variants = variantRows(rows);
        const price = variants[0]?.Price ?? '';
        const discounted = Number(p.compareAtPrice) > Number(price);
        const row = {
            slug: p.handle,
            name: p.title,
            price: discounted ? p.compareAtPrice : price,
            sale_price: discounted ? price : '',
            sku: variants[0]?.SKU ?? '',
            categories: p.type,
            thumb: p.images[0] ?? '',
            images: p.images.slice(1).join(', '),
            quantity: String(variants.reduce((sum, r) => sum + Number(r['Inventory quantity'] ?? 0), 0)),
            track_stock: 'true',
            disable_orders_for_no_stock: 'true',
            description: p.body,
            meta_description: p.title,
        };
        let slot = 1;
        for (const n of OPTION_SLOTS) {
            const name = rows[0][`Option${n} name`];
            if (!name || name === 'Title')
                continue;
            const values = variants.map((r) => (r[`Option${n} value`] ?? '').replace(/,/g, ' '));
            row[`variation${slot++}`] = `${name}: ${[...new Set(values)].join(', ')}`;
        }
        return row;
    });
}
function toLightFunnelsRows(products) {
    return products.flatMap((p) => {
        const rows = (0, shopify_export_1.toShopifyRows)([p]);
        return variantRows(rows).map((r) => {
            const row = {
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
function xmlText(value) {
    return (value
        .replace(/[^\t\n\r -퟿-�\u{10000}-\u{10FFFF}]/gu, '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;'));
}
function rowsToCsv(columns, rows) {
    const cell = (value) => {
        const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
        return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
    };
    const lines = [columns, ...rows.map((r) => columns.map((c) => r[c] ?? ''))];
    return Buffer.from(`﻿${lines.map((l) => l.map(cell).join(',')).join('\r\n')}\r\n`, 'utf8');
}
function rowsToJson(rows) {
    return Buffer.from(JSON.stringify(rows, null, 2), 'utf8');
}
function rowsToXml(columns, rows) {
    const body = rows.map((r) => `<product>${columns.map((c) => `<${c}>${xmlText(r[c] ?? '')}</${c}>`).join('')}</product>`);
    return Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>\n<products>\n${body.join('\n')}\n</products>\n`, 'utf8');
}
function rowsToXls(columns, rows) {
    const line = (values) => `<Row>${values.map((v) => `<Cell><Data ss:Type="String">${xmlText(v)}</Data></Cell>`).join('')}</Row>`;
    const body = [
        line([...columns]),
        ...rows.map((r) => line(columns.map((c) => String(r[c] ?? '')))),
    ];
    return Buffer.from('<?xml version="1.0" encoding="UTF-8"?>\n<?mso-application progid="Excel.Sheet"?>\n' +
        '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">' +
        `<Worksheet ss:Name="Products"><Table>\n${body.join('\n')}\n</Table></Worksheet></Workbook>\n`, 'utf8');
}
//# sourceMappingURL=platform-export.js.map