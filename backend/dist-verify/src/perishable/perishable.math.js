"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.consume = consume;
exports.reconcile = reconcile;
exports.capToStock = capToStock;
exports.expiringN = expiringN;
function consume(batches, units) {
    let left = Number.isFinite(units) ? Math.max(0, Math.floor(units)) : 0;
    const order = batches
        .map((b, i) => ({ b, i }))
        .sort((x, y) => x.b.expiresAt.getTime() - y.b.expiresAt.getTime() || x.i - y.i);
    const out = batches.map((b) => ({ ...b }));
    for (const { b, i } of order) {
        if (left <= 0)
            break;
        const take = Math.min(Math.max(0, b.remaining), left);
        out[i].remaining = Math.max(0, b.remaining) - take;
        left -= take;
    }
    return out;
}
function reconcile(input) {
    const residual = input.stockNow - input.lastStock - (input.orderIn - input.orderOut);
    return { consumed: input.orderOut + Math.max(0, -residual) };
}
function capToStock(batches, stock) {
    const total = batches.reduce((a, b) => a + Math.max(0, b.remaining), 0);
    const cap = Math.max(0, stock);
    return total > cap ? consume(batches, total - cap) : batches.map((b) => ({ ...b }));
}
function expiringN(batch, stock) {
    return Math.max(0, Math.min(batch.remaining, stock));
}
//# sourceMappingURL=perishable.math.js.map