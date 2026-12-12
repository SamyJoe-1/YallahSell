"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.mapQsStatus = mapQsStatus;
exports.isFinal = isFinal;
const DELIVERED = new Set([
    'delivered',
    'delivery',
    'done',
    'completed',
    'closed',
]);
const RETURNED = new Set([
    'returned',
    'return',
    'rto',
    'return_to_origin',
    'returned_to_shipper',
    'return_completed',
]);
const HOLD = new Set(['cancel', 'cancelled', 'canceled']);
const STAYS_IN_DIP = new Set(['new_order', 'approve']);
const norm = (v) => v.trim().toLowerCase();
function mapQsStatus(code, override) {
    const c = norm(code);
    const extra = (k) => new Set((override?.[k] ?? []).map(norm));
    const hit = (set) => set.has(c);
    if (hit(extra('delivered')))
        return known('delivered');
    if (hit(extra('returned')))
        return known('returned');
    if (hit(extra('cancelled')))
        return hold();
    if (HOLD.has(c))
        return hold();
    if (RETURNED.has(c))
        return known('returned');
    if (DELIVERED.has(c))
        return known('delivered');
    if (STAYS_IN_DIP.has(c))
        return known('dip');
    return { status: 'dip', hold: false, recognised: false };
}
const known = (status) => ({
    status,
    hold: false,
    recognised: true,
});
const hold = () => ({
    status: 'dip',
    hold: true,
    recognised: true,
});
function isFinal(m) {
    return m.hold || m.status !== 'dip';
}
//# sourceMappingURL=qs-status.js.map