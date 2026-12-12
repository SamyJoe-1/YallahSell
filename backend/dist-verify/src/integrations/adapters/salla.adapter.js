"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sallaOrderData = sallaOrderData;
exports.sallaAdapter = sallaAdapter;
const canonical_order_1 = require("./canonical-order");
function sallaOrderData(body) {
    const d = body.data;
    return d && typeof d === 'object' && !Array.isArray(d) ? d : body;
}
function sallaAdapter(body, cfg) {
    const o = sallaOrderData(body);
    const customer = o.customer ?? {};
    const receiver = o.shipping?.receiver ?? o.receiver ?? {};
    const addr = o.shipping?.address ?? o.ship_to ?? o.address ?? {};
    const first = (0, canonical_order_1.str)(customer.first_name);
    const last = (0, canonical_order_1.str)(customer.last_name);
    const clientName = (0, canonical_order_1.str)(receiver.name) ||
        [first, last].filter(Boolean).join(' ').trim() ||
        (0, canonical_order_1.str)(customer.full_name) ||
        null;
    const phone = sallaPhone(customer.mobile_code, customer.mobile) ??
        (0, canonical_order_1.cleanPhone)(receiver.phone) ??
        (0, canonical_order_1.cleanPhone)(customer.mobile);
    const street = (0, canonical_order_1.str)(addr.shipping_address) ?? (0, canonical_order_1.str)(addr.street);
    const address = [
        street,
        (0, canonical_order_1.str)(addr.district),
        (0, canonical_order_1.str)(addr.block),
        (0, canonical_order_1.str)(addr.city),
        (0, canonical_order_1.str)(addr.postal_code),
    ]
        .filter(Boolean)
        .join(', ') || null;
    const items = Array.isArray(o.items)
        ? o.items
        : Array.isArray(o.order_items)
            ? o.order_items
            : [];
    return {
        clientName,
        phone,
        phoneCodeHint: (0, canonical_order_1.str)(customer.mobile_code),
        city: (0, canonical_order_1.str)(addr.city) ?? (0, canonical_order_1.str)(customer.city),
        area: (0, canonical_order_1.str)(addr.district) ?? (0, canonical_order_1.str)(addr.state),
        address,
        nationalAddress: null,
        note: null,
        lat: (0, canonical_order_1.str)(addr.geolocation?.lat ?? addr.latitude),
        lng: (0, canonical_order_1.str)(addr.geolocation?.lng ?? addr.longitude),
        codAmount: (0, canonical_order_1.num)(o.amounts?.total?.amount ?? o.total?.amount ?? o.total ?? o.grand_total),
        lines: items.map((it) => {
            const q = Number(it.quantity);
            return {
                sku: (0, canonical_order_1.str)(it.sku ?? it.product?.sku),
                quantity: Number.isInteger(q) && q > 0 ? q : 1,
                unitPrice: (0, canonical_order_1.num)(it.amounts?.price_without_tax?.amount ??
                    it.price?.amount ??
                    it.price ??
                    it.product_price?.amount),
            };
        }),
        provenance: {
            source: 'salla',
            storeUrl: (0, canonical_order_1.str)(cfg.storefrontUrl),
            utmSource: null,
            externalRef: (0, canonical_order_1.str)(o.reference_id ?? o.id),
        },
        extras: prune({
            salla_order_id: (0, canonical_order_1.str)(o.id),
            payment_method: (0, canonical_order_1.str)(o.payment_method),
            currency: (0, canonical_order_1.str)(o.currency ?? o.amounts?.total?.currency ?? o.total?.currency),
        }),
    };
}
function sallaPhone(code, mobile) {
    const m = (0, canonical_order_1.str)(mobile);
    if (!m)
        return null;
    if (m.trim().startsWith('+') || m.trim().startsWith('00'))
        return (0, canonical_order_1.cleanPhone)(m);
    const c = (0, canonical_order_1.str)(code)?.replace(/[^0-9]/g, '');
    const national = m.replace(/[^0-9]/g, '').replace(/^0+/, '');
    if (!c || national.length < 5)
        return null;
    return (0, canonical_order_1.cleanPhone)(`+${c}${national}`);
}
function prune(o) {
    const out = {};
    for (const [k, v] of Object.entries(o))
        if (v)
            out[k] = v;
    return out;
}
//# sourceMappingURL=salla.adapter.js.map