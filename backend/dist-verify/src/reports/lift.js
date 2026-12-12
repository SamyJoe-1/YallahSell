"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.liftFraction = liftFraction;
exports.liftLabel = liftLabel;
function liftFraction(lift, revenue) {
    const primary = Number(revenue) - Number(lift);
    return primary > 0 ? Number(lift) / primary : null;
}
function liftLabel(lift, revenue) {
    const f = liftFraction(lift, revenue);
    const amount = Number(lift).toFixed(2);
    return f === null ? amount : `${amount} (${(f * 100).toFixed(1)}%)`;
}
//# sourceMappingURL=lift.js.map