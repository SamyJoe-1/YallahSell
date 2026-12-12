"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AllocationError = void 0;
exports.unallocated = unallocated;
exports.planAllocation = planAllocation;
exports.planSync = planSync;
function unallocated(total, liveRows) {
    return total - liveRows.reduce((a, b) => a + b, 0);
}
class AllocationError extends Error {
    excessInfo;
    constructor(message, excessInfo) {
        super(message);
        this.excessInfo = excessInfo;
    }
}
exports.AllocationError = AllocationError;
function planAllocation(total, rows, moves, confirmExcess) {
    const before = unallocated(total, rows.map((r) => r.stock));
    const byId = new Map(rows.map((r) => [r.skuId, r]));
    const out = [];
    let net = 0;
    for (const [skuId, n] of moves) {
        if (!Number.isInteger(n))
            throw new AllocationError('Amounts must be whole units.');
        if (n === 0)
            continue;
        const r = byId.get(skuId);
        if (!r)
            throw new AllocationError('That owner row does not belong to this SKU.');
        const to = r.stock + n;
        if (to < 0) {
            throw new AllocationError(`Cannot take ${-n} units — that owner holds only ${r.stock}.`);
        }
        out.push({ skuId, from: r.stock, to });
        net += n;
    }
    let excess = 0;
    if (net > 0)
        excess = Math.max(0, net - Math.max(0, before));
    else if (net < 0)
        excess = Math.max(0, -net - Math.max(0, -before));
    if (excess > 0 && !confirmExcess) {
        throw new AllocationError(net > 0
            ? `Only ${Math.max(0, before)} units are unallocated — ${excess} more would be added to the physical stock.`
            : `Only ${Math.max(0, -before)} units are missing — taking ${excess} more would lower the physical stock.`, { excess, totalDelta: net > 0 ? excess : -excess });
    }
    const totalDelta = excess === 0 ? 0 : net > 0 ? excess : -excess;
    return {
        rows: out,
        totalDelta,
        excess,
        unallocatedAfter: total + totalDelta - (rows.reduce((a, r) => a + r.stock, 0) + net),
    };
}
function planSync(total, liveRows, qsQuantity) {
    const q = Math.max(0, Math.floor(qsQuantity));
    if (liveRows.length === 1) {
        return { kind: 'single', skuId: liveRows[0].skuId, from: liveRows[0].stock, to: q, totalTo: q };
    }
    return {
        kind: 'pooled',
        totalFrom: total,
        totalTo: q,
        unallocatedAfter: unallocated(q, liveRows.map((r) => r.stock)),
    };
}
//# sourceMappingURL=sku-list.math.js.map