"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.finishedAtOf = finishedAtOf;
function finishedAtOf(o) {
    const payment = o.payment ?? 'unpaid';
    if (o.status === 'cancelled')
        return o.cancelledAt ?? o.closedAt ?? o.createdAt;
    if (o.type === 'call_center') {
        return o.status === 'confirmed' ? o.confirmedAt : null;
    }
    if (o.status === 'returned')
        return o.returnedAt;
    if (o.status === 'delivered' && !(o.financeManaged && payment === 'unpaid')) {
        return payment === 'paid' ? (o.paidAt ?? o.deliveredAt) : o.deliveredAt;
    }
    return null;
}
//# sourceMappingURL=order-finished.js.map