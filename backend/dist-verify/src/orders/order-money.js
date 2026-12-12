"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.rollUp = rollUp;
exports.settle = settle;
exports.unitsBySku = unitsBySku;
const generated_1 = require("../prisma/catalog/generated");
const D = generated_1.Prisma.Decimal;
const ZERO = new D(0);
function money(v) {
    return v.toDecimalPlaces(2, D.ROUND_HALF_UP);
}
function rollUp(lines, primaryTotal, deductCost = true) {
    let primaryCostTotal = ZERO;
    let liftTotal = ZERO;
    let liftCostTotal = ZERO;
    let freeGiftCost = ZERO;
    for (const l of lines) {
        const qty = new D(l.qty);
        const cost = l.unitCost.mul(qty);
        switch (l.kind) {
            case 'primary':
                primaryCostTotal = primaryCostTotal.add(cost);
                break;
            case 'up_sell':
            case 'cross_sell':
                liftTotal = liftTotal.add((l.unitPrice ?? ZERO).mul(qty));
                liftCostTotal = liftCostTotal.add(cost);
                break;
            case 'free_gift':
                freeGiftCost = freeGiftCost.add(cost);
                break;
        }
    }
    if (!deductCost) {
        primaryCostTotal = ZERO;
        liftCostTotal = ZERO;
        freeGiftCost = ZERO;
    }
    return {
        primaryCostTotal: money(primaryCostTotal),
        liftTotal: money(liftTotal),
        liftCostTotal: money(liftCostTotal),
        freeGiftCost: money(freeGiftCost),
        grandTotal: money(primaryTotal.add(liftTotal)),
    };
}
function settle(i) {
    const primaryNet = i.primaryTotal
        .sub(i.primaryCostTotal)
        .sub(i.deliveryFee)
        .sub(i.callcenterFee)
        .sub(i.rtoFee);
    const liftProfit = money(i.liftTotal.sub(i.liftCostTotal));
    const marketerLift = liftProfit;
    const companyLift = ZERO;
    const marketerLiftRaw = marketerLift.sub(i.freeGiftCost);
    const marketerLiftNet = marketerLiftRaw.isNegative()
        ? ZERO
        : marketerLiftRaw;
    const giftOverflow = marketerLiftRaw.isNegative()
        ? marketerLiftRaw.abs()
        : ZERO;
    return {
        marketerPrimaryNet: money(primaryNet),
        marketerLiftNet: money(marketerLiftNet),
        companyLiftNet: money(companyLift),
        payout: money(primaryNet.add(marketerLiftNet)),
        giftOverflow: money(giftOverflow),
    };
}
function unitsBySku(lines) {
    const out = new Map();
    for (const l of lines)
        out.set(l.skuId, (out.get(l.skuId) ?? 0) + l.qty);
    return out;
}
//# sourceMappingURL=order-money.js.map