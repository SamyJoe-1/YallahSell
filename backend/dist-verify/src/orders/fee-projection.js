"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sumFeeLines = void 0;
exports.projectDeliveredFeeLines = projectDeliveredFeeLines;
const generated_1 = require("../prisma/catalog/generated");
const fee_options_1 = require("../finance/fee-options");
const DELIVERED_FLAT = [
    'order.confirmed',
    'order.delivered',
    'order.fulfilled',
    'order.handling',
];
function projectDeliveredFeeLines(input) {
    const lines = [];
    for (const [feeKey, amount] of input.accrued) {
        lines.push({
            feeKey,
            label: (0, fee_options_1.findFeeOption)(feeKey)?.label ?? feeKey,
            amount,
            accrued: true,
        });
    }
    const rateOf = (feeKey) => {
        const opt = (0, fee_options_1.findFeeOption)(feeKey);
        const raw = opt ? input.details?.[opt.group]?.[feeKey] : undefined;
        return raw === undefined ? null : new generated_1.Prisma.Decimal(raw);
    };
    const add = (feeKey, qty) => {
        if (input.accrued.has(feeKey) || qty <= 0)
            return;
        const rate = rateOf(feeKey);
        if (!rate)
            return;
        lines.push({
            feeKey,
            label: (0, fee_options_1.findFeeOption)(feeKey)?.label ?? feeKey,
            amount: rate.mul(qty),
            accrued: false,
        });
    };
    for (const key of DELIVERED_FLAT)
        add(key, 1);
    add('order.upsell', input.upsellQty);
    add('order.crosssell', input.crosssellQty);
    return lines;
}
const sumFeeLines = (lines) => lines.reduce((s, l) => s.add(l.amount), new generated_1.Prisma.Decimal(0));
exports.sumFeeLines = sumFeeLines;
//# sourceMappingURL=fee-projection.js.map