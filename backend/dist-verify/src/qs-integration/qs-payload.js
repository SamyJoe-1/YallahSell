"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.coord = exports.qsReference = exports.qsWireReference = void 0;
exports.toLocalMobile = toLocalMobile;
exports.buildQsPayload = buildQsPayload;
const qsWireReference = (orderId, idPrefix, idSuffix) => `${idPrefix ?? ''}${orderId}${idSuffix ?? ''}`;
exports.qsWireReference = qsWireReference;
const qsReference = (orderId, epoch) => epoch > 1 ? `${orderId}-${epoch}` : String(orderId);
exports.qsReference = qsReference;
function toLocalMobile(e164, raw) {
    const digits = (s) => s.replace(/\D/g, '');
    const e = digits(e164);
    if (e.startsWith('966') && e.length === 12)
        return `0${e.slice(3)}`;
    const r = digits(raw);
    if (r.startsWith('966') && r.length === 12)
        return `0${r.slice(3)}`;
    if (r.startsWith('5') && r.length === 9)
        return `0${r}`;
    return r;
}
function buildQsPayload(o) {
    const problems = [];
    if (!o.clientName.trim())
        problems.push('customer name is empty');
    const mobile = toLocalMobile(o.clientPhoneE164, o.clientPhone);
    const isSaudi = o.clientPhoneE164.replace(/\D/g, '').startsWith('966');
    if (mobile.length < (isSaudi ? 9 : 8))
        problems.push('customer mobile is missing or too short');
    if (!o.city?.trim())
        problems.push('customer city is empty');
    if (!o.address?.trim())
        problems.push('customer address is empty');
    if (!(o.codAmount > 0))
        problems.push('COD amount is zero');
    if (o.items.length === 0)
        problems.push('order has no items');
    for (const i of o.items) {
        if (!i.sku.trim())
            problems.push('an item has no SKU code');
        if (!(i.qty > 0))
            problems.push(`item ${i.sku}: quantity must be > 0`);
    }
    if (problems.length)
        return { ok: false, problems };
    return {
        ok: true,
        payload: {
            reference: (0, exports.qsWireReference)(o.id, o.idPrefix, o.idSuffix),
            name: o.clientName.trim(),
            mobile,
            email: o.clientEmail?.trim() || '',
            city: o.city.trim(),
            area: o.area?.trim() || o.city.trim(),
            latitude: (0, exports.coord)(o.lat),
            longitude: (0, exports.coord)(o.lng),
            short_address: o.nationalAddress?.trim() || '',
            address: o.address.trim(),
            payment_type: 'COD',
            cod_amount: round2(o.codAmount),
            items: o.items.map((i) => ({
                sku: i.sku.trim(),
                pieces: i.qty,
                weight: 1,
                price: round2(i.price),
                product_image_url: i.imageUrl ?? '',
            })),
        },
    };
}
const coord = (n) => n === null || !Number.isFinite(n) || n === 0 ? '0.0' : String(n);
exports.coord = coord;
const round2 = (n) => Math.round(n * 100) / 100;
//# sourceMappingURL=qs-payload.js.map