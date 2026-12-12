"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sumLiftFeeLines = exports.LIFT_FEE_KEYS = exports.LIFT_FEES = void 0;
exports.liftRatesOf = liftRatesOf;
exports.pickDropProfileId = pickDropProfileId;
exports.projectLiftFeeLines = projectLiftFeeLines;
exports.accruedLiftFeeLines = accruedLiftFeeLines;
const generated_1 = require("../prisma/catalog/generated");
exports.LIFT_FEES = [
    { key: 'order.upsell', kind: 'up_sell', name: 'Up-sell' },
    { key: 'order.crosssell', kind: 'cross_sell', name: 'Cross-sell' },
];
exports.LIFT_FEE_KEYS = exports.LIFT_FEES.map((f) => f.key);
function liftRatesOf(details) {
    const cc = details?.call_center;
    return {
        upsell: cc?.['order.upsell'] ?? null,
        crosssell: cc?.['order.crosssell'] ?? null,
    };
}
function pickDropProfileId(profiles, countryId, pinnedId) {
    if (pinnedId !== null)
        return pinnedId;
    const own = profiles
        .filter((p) => p.countryId === countryId)
        .sort((a, b) => Number(b.public) - Number(a.public) || a.id - b.id);
    return own[0]?.id ?? null;
}
const labelOf = (name, _rate, _qty) => name;
function projectLiftFeeLines(rates, qty) {
    const out = [];
    for (const f of exports.LIFT_FEES) {
        const raw = f.key === 'order.upsell' ? rates.upsell : rates.crosssell;
        const n = f.key === 'order.upsell' ? qty.upsell : qty.crosssell;
        if (raw === null || n <= 0)
            continue;
        const rate = new generated_1.Prisma.Decimal(raw);
        out.push({
            feeKey: f.key,
            label: labelOf(f.name, rate, n),
            amount: rate.mul(n).toFixed(2),
        });
    }
    return out;
}
function accruedLiftFeeLines(rows, qty) {
    const out = [];
    for (const f of exports.LIFT_FEES) {
        const row = rows.find((r) => r.feeKey === f.key);
        if (!row)
            continue;
        const n = f.key === 'order.upsell' ? qty.upsell : qty.crosssell;
        out.push({
            feeKey: f.key,
            label: n > 0 ? labelOf(f.name, row.amount.div(n), n) : f.name,
            amount: row.amount.toFixed(2),
        });
    }
    return out;
}
const sumLiftFeeLines = (lines) => lines.reduce((s, l) => s.add(l.amount), new generated_1.Prisma.Decimal(0));
exports.sumLiftFeeLines = sumLiftFeeLines;
//# sourceMappingURL=lift-fees.js.map