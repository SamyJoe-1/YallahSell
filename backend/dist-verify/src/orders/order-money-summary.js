"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SHIPPED = exports.REVENUE_EXCLUDED = void 0;
exports.marginOf = marginOf;
exports.returnFeesOf = returnFeesOf;
exports.toRollupGroup = toRollupGroup;
exports.foldMoneySummary = foldMoneySummary;
exports.foldRollup = foldRollup;
const generated_1 = require("../prisma/catalog/generated");
const D = generated_1.Prisma.Decimal;
const ZERO = new D(0);
exports.REVENUE_EXCLUDED = [
    'cancelled',
    'duplicated',
    'returned',
];
exports.SHIPPED = [
    'wfd',
    'dip',
    'delivered',
    'returned',
];
const n = (v) => v ?? ZERO;
function marginOf(g) {
    if (g.awaitingPayment)
        return ZERO;
    return n(g.grandTotal)
        .minus(n(g.primaryCostTotal))
        .minus(n(g.liftCostTotal))
        .minus(n(g.freeGiftCost))
        .minus(n(g.deliveryFee))
        .minus(n(g.callcenterFee))
        .minus(n(g.rtoFee))
        .minus(n(g.feesTotal));
}
function returnFeesOf(g) {
    return n(g.rtoFee).plus(n(g.feesTotal));
}
function block(groups, local, symbolOf) {
    let count = 0;
    let sumLocal = ZERO;
    let sumUsd = ZERO;
    const codes = new Set();
    for (const g of groups) {
        count += g.count;
        const l = local(g);
        sumLocal = sumLocal.plus(l);
        sumUsd = sumUsd.plus(g.exchangeRate.gt(0) ? l.div(g.exchangeRate) : l);
        codes.add(g.currencyCode);
    }
    const code = codes.size === 1 ? [...codes][0] : null;
    return {
        count,
        localAmount: sumLocal.toFixed(2),
        usdAmount: sumUsd.toFixed(2),
        currencyCode: code,
        currencySymbol: code ? symbolOf(code) : null,
    };
}
function toRollupGroup(g) {
    return {
        status: g.status,
        currencyCode: g.currencyCode,
        exchangeRate: g.exchangeRate,
        count: g.count,
        grand: n(g.grandTotal),
        margin: marginOf(g),
        retFees: returnFeesOf(g),
    };
}
function foldMoneySummary(groups, symbolOf) {
    return foldRollup(groups.map(toRollupGroup), symbolOf);
}
function foldRollup(groups, symbolOf) {
    const revenue = groups.filter((g) => !exports.REVENUE_EXCLUDED.includes(g.status));
    const delivered = groups.filter((g) => g.status === 'delivered');
    const returned = groups.filter((g) => g.status === 'returned');
    const sumCount = (gs) => gs.reduce((a, g) => a + g.count, 0);
    const earnings = block([...delivered, ...returned], (g) => (g.status === 'returned' ? g.retFees.negated() : g.margin), symbolOf);
    earnings.count = sumCount(delivered);
    return {
        revenue: block(revenue, (g) => g.grand, symbolOf),
        earnings,
        returns: block(returned, (g) => g.retFees, symbolOf),
        delivered: sumCount(delivered),
        shipped: sumCount(groups.filter((g) => exports.SHIPPED.includes(g.status))),
    };
}
//# sourceMappingURL=order-money-summary.js.map