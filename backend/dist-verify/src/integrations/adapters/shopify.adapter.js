"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.shopifyAdapter = shopifyAdapter;
const canonical_order_1 = require("./canonical-order");
function shopifyAdapter(body, headers, cfg) {
    const ship = body.shipping_address ?? body.billing_address ?? {};
    const storeUrl = (0, canonical_order_1.str)(headers['x-shopify-shop-domain']) ?? (0, canonical_order_1.str)(cfg.storefrontUrl);
    const utmSource = (0, canonical_order_1.utmSourceFrom)(body.landing_site) ?? (0, canonical_order_1.str)(body.source_name);
    return {
        clientName: [ship.first_name, ship.last_name].filter(Boolean).join(' ').trim() ||
            (0, canonical_order_1.str)(body.customer?.first_name) ||
            null,
        phone: (0, canonical_order_1.cleanPhone)(ship.phone ?? body.phone ?? body.customer?.phone),
        phoneCodeHint: null,
        city: (0, canonical_order_1.str)(ship.city),
        area: (0, canonical_order_1.str)(ship.province),
        address: [ship.address1, ship.address2, ship.city, ship.province, ship.zip]
            .filter(Boolean)
            .join(', ') || null,
        nationalAddress: null,
        note: null,
        lat: (0, canonical_order_1.str)(ship.latitude),
        lng: (0, canonical_order_1.str)(ship.longitude),
        codAmount: (0, canonical_order_1.num)(body.total_price ?? body.current_total_price),
        lines: (Array.isArray(body.line_items) ? body.line_items : []).map((li) => ({
            sku: (0, canonical_order_1.str)(li.sku),
            quantity: Number.isInteger(li.quantity) && li.quantity > 0 ? li.quantity : 1,
            unitPrice: (0, canonical_order_1.num)(li.price),
        })),
        provenance: {
            source: 'shopify',
            storeUrl,
            utmSource,
            externalRef: (0, canonical_order_1.str)(body.order_number ?? body.number ?? body.id),
        },
        extras: prune({
            financial_status: (0, canonical_order_1.str)(body.financial_status),
            currency: (0, canonical_order_1.str)(body.currency),
            shopify_order_name: (0, canonical_order_1.str)(body.name),
        }),
    };
}
function prune(o) {
    const out = {};
    for (const [k, v] of Object.entries(o))
        if (v)
            out[k] = v;
    return out;
}
//# sourceMappingURL=shopify.adapter.js.map