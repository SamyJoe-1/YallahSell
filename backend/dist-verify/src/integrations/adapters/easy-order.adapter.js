"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.easyOrderAdapter = easyOrderAdapter;
const canonical_order_1 = require("./canonical-order");
function easyOrderAdapter(body, cfg) {
    return {
        clientName: (0, canonical_order_1.str)(body.full_name ?? body.name),
        phone: (0, canonical_order_1.cleanPhone)(body.phone),
        phoneCodeHint: null,
        city: (0, canonical_order_1.str)(body.city),
        area: (0, canonical_order_1.str)(body.area),
        address: (0, canonical_order_1.str)(body.address),
        nationalAddress: null,
        note: null,
        lat: null,
        lng: null,
        codAmount: (0, canonical_order_1.num)(body.total_cost ?? body.cost),
        lines: (Array.isArray(body.cart_items) ? body.cart_items : []).map((it) => ({
            sku: (0, canonical_order_1.str)(it.product?.sku ?? it.sku),
            quantity: Number.isInteger(it.quantity) && it.quantity > 0 ? it.quantity : 1,
            unitPrice: (0, canonical_order_1.num)(it.price ?? it.product?.sale_price ?? it.product?.price),
        })),
        provenance: {
            source: 'easy_order',
            storeUrl: (0, canonical_order_1.str)(cfg.storefrontUrl),
            utmSource: null,
            externalRef: (0, canonical_order_1.str)(body.id),
        },
        extras: {},
    };
}
//# sourceMappingURL=easy-order.adapter.js.map