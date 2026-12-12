"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.lightfunnelsOrderNode = lightfunnelsOrderNode;
exports.lightfunnelsAdapter = lightfunnelsAdapter;
const canonical_order_1 = require("./canonical-order");
function lightfunnelsOrderNode(body) {
    const n = body.node;
    return n && typeof n === 'object' && !Array.isArray(n) ? n : body;
}
function lightfunnelsAdapter(body, cfg) {
    const o = lightfunnelsOrderNode(body);
    const ship = obj(o.shipping_address);
    const bill = obj(o.billing_address);
    const addr = Object.keys(ship).length ? ship : bill;
    const clientName = [(0, canonical_order_1.str)(addr.first_name), (0, canonical_order_1.str)(addr.last_name)].filter(Boolean).join(' ').trim() ||
        (0, canonical_order_1.str)(obj(o.customer).full_name) ||
        null;
    const phone = (0, canonical_order_1.cleanPhone)(o.phone) ?? (0, canonical_order_1.cleanPhone)(addr.phone) ?? (0, canonical_order_1.cleanPhone)(bill.phone) ?? null;
    const street = [(0, canonical_order_1.str)(addr.line1), (0, canonical_order_1.str)(addr.line2)].filter(Boolean).join(', ') || null;
    const address = [street, (0, canonical_order_1.str)(addr.area), (0, canonical_order_1.str)(addr.city), (0, canonical_order_1.str)(addr.state), (0, canonical_order_1.str)(addr.zip)]
        .filter(Boolean)
        .join(', ') || null;
    const items = Array.isArray(o.items) ? o.items : [];
    return {
        clientName,
        phone,
        phoneCodeHint: null,
        city: (0, canonical_order_1.str)(addr.city),
        area: (0, canonical_order_1.str)(addr.area) ?? (0, canonical_order_1.str)(addr.state),
        address,
        nationalAddress: null,
        note: (0, canonical_order_1.str)(o.notes),
        lat: null,
        lng: null,
        codAmount: (0, canonical_order_1.num)(o.total),
        lines: items.map((it) => {
            const q = Number(it?.quantity);
            return {
                sku: (0, canonical_order_1.str)(it?.sku),
                quantity: Number.isInteger(q) && q > 0 ? q : 1,
                unitPrice: (0, canonical_order_1.num)(it?.price),
            };
        }),
        provenance: {
            source: 'lightfunnels',
            storeUrl: (0, canonical_order_1.str)(cfg.storefrontUrl),
            utmSource: null,
            externalRef: (0, canonical_order_1.str)(o.name ?? o.id),
        },
        extras: prune({
            lightfunnels_order_id: (0, canonical_order_1.str)(o.id),
            currency: (0, canonical_order_1.str)(o.currency),
            financial_status: (0, canonical_order_1.str)(o.financial_status),
            lightfunnels_test: o.test === true ? '1' : null,
        }),
    };
}
function obj(v) {
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
}
function prune(o) {
    const out = {};
    for (const [k, v] of Object.entries(o))
        if (v)
            out[k] = v;
    return out;
}
//# sourceMappingURL=lightfunnels.adapter.js.map