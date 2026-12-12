"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.customAdapter = customAdapter;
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
function customAdapter(body, cfg) {
    const { fields, products } = (0, integration_keys_1.invertMapping)(cfg.document);
    const read = (ourKey) => {
        for (const [theirParam, mapped] of fields) {
            if (mapped === ourKey)
                return body[theirParam];
        }
        return undefined;
    };
    const param = (ourKey) => {
        for (const [theirParam, mapped] of products) {
            if (mapped === ourKey)
                return theirParam;
        }
        return null;
    };
    const rawLines = Array.isArray(body.products)
        ? body.products
        : Array.isArray(body.Products)
            ? body.Products
            : Array.isArray(body.items)
                ? body.items
                : [];
    const skuParam = param('SKU');
    const qtyParam = param('Pieces');
    const priceParam = param('Price');
    const extras = {};
    for (const [theirParam, ourKey] of fields) {
        if (CANONICAL_TOP.has(ourKey))
            continue;
        const v = (0, canonical_order_1.str)(body[theirParam]);
        if (v)
            extras[ourKey] = v;
    }
    const storeFromBody = (0, canonical_order_1.str)(read('Store'));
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
            sku: skuParam ? (0, canonical_order_1.str)(li?.[skuParam]) : null,
            quantity: qtyParam
                ? Number.isInteger(li?.[qtyParam]) && li[qtyParam] > 0
                    ? li[qtyParam]
                    : 1
                : 1,
            unitPrice: priceParam ? (0, canonical_order_1.num)(li?.[priceParam]) : null,
        })),
        provenance: {
            source: 'custom',
            storeUrl: storeFromBody ?? (0, canonical_order_1.str)(cfg.platformUrl),
            utmSource: null,
            externalRef: (0, canonical_order_1.str)(read('Reference')),
        },
        extras,
    };
}
//# sourceMappingURL=custom.adapter.js.map