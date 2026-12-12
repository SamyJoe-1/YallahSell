"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.str = str;
exports.num = num;
exports.int = int;
exports.cleanPhone = cleanPhone;
exports.utmSourceFrom = utmSourceFrom;
function str(v) {
    if (v === null || v === undefined)
        return null;
    if (typeof v === 'string')
        return v.trim().slice(0, 500) || null;
    if (typeof v === 'number' || typeof v === 'boolean')
        return String(v);
    return null;
}
function num(v) {
    if (v === null || v === undefined || v === '')
        return null;
    const n = typeof v === 'number' ? v : Number(String(v).replace(/[^\d.-]/g, ''));
    return Number.isFinite(n) ? n.toFixed(2) : null;
}
function int(v, fallback) {
    const n = Number(v);
    return Number.isInteger(n) && n > 0 && n < 100_000 ? n : fallback;
}
function cleanPhone(v) {
    const s = str(v);
    if (!s)
        return null;
    const cleaned = s.replace(/[^0-9+]/g, '');
    return cleaned.length >= 6 ? cleaned.slice(0, 32) : null;
}
function utmSourceFrom(landingSite) {
    const s = str(landingSite);
    if (!s)
        return null;
    const q = s.includes('?') ? s.slice(s.indexOf('?') + 1) : s;
    try {
        const val = new URLSearchParams(q).get('utm_source');
        return val ? val.trim().slice(0, 190) : null;
    }
    catch {
        return null;
    }
}
//# sourceMappingURL=canonical-order.js.map