"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.cellByColumn = cellByColumn;
exports.sheetAdapter = sheetAdapter;
const canonical_order_1 = require("./canonical-order");
const integration_keys_1 = require("../integration-keys");
const CANONICAL_TOP = new Set([
    'Reference',
    'Name',
    'Phone',
    'City',
    'Area',
    'Address',
    'National Address',
    'Note',
    'COD Amount',
]);
function parsePieces(v) {
    if (typeof v === 'number') {
        return Number.isInteger(v) && v > 0 && v < 100_000 ? v : 0;
    }
    const s = String(v ?? '').trim();
    if (!/^\d+$/.test(s))
        return 0;
    const n = Number(s);
    return n > 0 && n < 100_000 ? n : 0;
}
function cellByColumn(rec, col) {
    if (!rec)
        return undefined;
    if (Object.prototype.hasOwnProperty.call(rec, col))
        return rec[col];
    const want = col.trim().toLowerCase();
    for (const k of Object.keys(rec)) {
        if (k.trim().toLowerCase() === want)
            return rec[k];
    }
    return undefined;
}
function sheetAdapter(record, cfg) {
    const { fields, products } = (0, integration_keys_1.invertMapping)(cfg.columnMapping);
    const read = (ourKey) => {
        for (const [theirCol, mapped] of fields) {
            if (mapped === ourKey)
                return cellByColumn(record, theirCol);
        }
        return undefined;
    };
    const param = (ourKey) => {
        for (const [theirCol, mapped] of products) {
            if (mapped === ourKey)
                return theirCol;
        }
        return null;
    };
    const rawLines = Array.isArray(record.Products)
        ? record.Products
        : Array.isArray(record.products)
            ? record.products
            : [record];
    const skuParam = param('SKU');
    const qtyParam = param('Pieces');
    const priceParam = param('Price');
    const extras = {};
    for (const [theirCol, ourKey] of fields) {
        if (CANONICAL_TOP.has(ourKey))
            continue;
        const v = (0, canonical_order_1.str)(cellByColumn(record, theirCol));
        if (v)
            extras[ourKey] = v;
    }
    return {
        clientName: (0, canonical_order_1.str)(read('Name')),
        phone: (0, canonical_order_1.cleanPhone)(read('Phone')),
        phoneCodeHint: null,
        city: (0, canonical_order_1.str)(read('City')),
        area: (0, canonical_order_1.str)(read('Area')),
        address: (0, canonical_order_1.str)(read('Address')),
        nationalAddress: (0, canonical_order_1.str)(read('National Address')),
        note: (0, canonical_order_1.str)(read('Note')),
        lat: null,
        lng: null,
        codAmount: (0, canonical_order_1.num)(read('COD Amount')),
        lines: rawLines.map((li) => ({
            sku: skuParam ? (0, canonical_order_1.str)(cellByColumn(li, skuParam)) : null,
            quantity: qtyParam ? parsePieces(cellByColumn(li, qtyParam)) : 1,
            unitPrice: priceParam ? (0, canonical_order_1.num)(cellByColumn(li, priceParam)) : null,
        })),
        provenance: {
            source: cfg.source,
            storeUrl: (0, canonical_order_1.str)(cfg.sheetRef),
            utmSource: null,
            externalRef: (0, canonical_order_1.str)(read('Reference')),
        },
        extras,
    };
}
//# sourceMappingURL=sheet.adapter.js.map