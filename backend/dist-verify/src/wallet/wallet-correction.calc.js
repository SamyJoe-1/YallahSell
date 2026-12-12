"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MONEY_RE = exports.LIFT_FEE_KEYS = void 0;
exports.computeOrderCorrection = computeOrderCorrection;
exports.toBase = toBase;
exports.buildOrderDraft = buildOrderDraft;
const generated_1 = require("../prisma/catalog/generated");
const D = generated_1.Prisma.Decimal;
const ZERO = new D(0);
exports.LIFT_FEE_KEYS = new Set(['order.upsell', 'order.crosssell']);
exports.MONEY_RE = /^-?\d{1,10}(\.\d{1,2})?$/;
const m = (v) => v.toFixed(2);
function computeOrderCorrection(d, exchangeRate) {
    let primaryCost = new D(d.primaryCostTotal);
    let liftCost = new D(d.liftCostTotal);
    let freeGift = new D(d.freeGiftCost);
    const costLines = d.costLines.map((l) => ({
        productId: l.productId,
        kind: l.kind,
        qty: l.qty,
        unitCost: new D(l.unitCost).toFixed(2),
        lineCost: new D(l.unitCost).mul(l.qty).toFixed(2),
    }));
    if (d.costLines.length > 0) {
        const sum = (kinds) => costLines
            .filter((l) => kinds.includes(l.kind))
            .reduce((s, l) => s.add(l.lineCost), ZERO);
        primaryCost = sum(['primary']);
        liftCost = sum(['up_sell', 'cross_sell']);
        freeGift = sum(['free_gift']);
    }
    const delivery = new D(d.deliveryLegFee);
    const callcenter = new D(d.callcenterFee);
    const rto = new D(d.rtoFee);
    const primaryNet = new D(d.primaryTotal)
        .sub(primaryCost)
        .sub(delivery)
        .sub(callcenter)
        .sub(rto)
        .add(new D(d.primaryOther));
    const liftTotal = new D(d.liftTotal);
    const marketerLiftNet = liftTotal
        .sub(liftCost)
        .sub(freeGift)
        .add(new D(d.liftOther));
    const liftFees = d.fees
        .filter((f) => exports.LIFT_FEE_KEYS.has(f.feeKey))
        .reduce((s, f) => s.add(f.amount), ZERO);
    const otherFees = d.fees
        .filter((f) => !exports.LIFT_FEE_KEYS.has(f.feeKey))
        .reduce((s, f) => s.add(f.amount), ZERO);
    const liftNetAfterFees = marketerLiftNet.sub(liftFees);
    const payout = primaryNet.add(liftNetAfterFees).sub(otherFees);
    return {
        breakdown: {
            primaryTotal: m(new D(d.primaryTotal)),
            primaryCostTotal: m(primaryCost),
            deliveryFee: m(delivery.add(callcenter)),
            callcenterFee: m(callcenter),
            deliveryLegFee: m(delivery),
            rtoFee: m(rto),
            primaryNet: m(primaryNet),
            liftTotal: m(liftTotal),
            liftCostTotal: m(liftCost),
            liftProfit: m(liftTotal.sub(liftCost)),
            marketerLiftNet: m(marketerLiftNet),
            liftFeesTotal: m(liftFees),
            liftNetAfterFees: m(liftNetAfterFees),
            companyLiftNet: m(ZERO),
            freeGiftCost: m(freeGift),
            feesTotal: m(liftFees.add(otherFees)),
            payout: m(payout),
            exchangeRate: new D(exchangeRate).toFixed(6),
        },
        costLines,
        fees: d.fees.map((f) => ({
            feeKey: f.feeKey,
            label: f.label,
            amount: new D(f.amount).toFixed(2),
        })),
        payout,
    };
}
function toBase(src, exchangeRate) {
    const rate = new D(exchangeRate);
    if (rate.lte(0))
        return src;
    return src.div(rate).toDecimalPlaces(2, generated_1.Prisma.Decimal.ROUND_HALF_UP);
}
function buildOrderDraft(src) {
    const b = src.breakdown;
    const base = {
        primaryTotal: b.primaryTotal,
        primaryCostTotal: b.primaryCostTotal,
        deliveryLegFee: b.deliveryLegFee,
        callcenterFee: b.callcenterFee,
        rtoFee: b.rtoFee,
        primaryOther: '0.00',
        liftTotal: b.liftTotal,
        liftCostTotal: b.liftCostTotal,
        freeGiftCost: b.freeGiftCost,
        liftOther: '0.00',
        costLines: src.costLines.map((l) => ({
            productId: l.productId,
            kind: l.kind,
            qty: l.qty,
            unitCost: l.unitCost,
        })),
        fees: src.fees.map((f) => ({ ...f })),
    };
    const once = computeOrderCorrection(base, b.exchangeRate).breakdown;
    base.primaryOther = m(new D(b.primaryNet).sub(once.primaryNet));
    base.liftOther = m(new D(b.marketerLiftNet).sub(once.marketerLiftNet));
    const twice = computeOrderCorrection(base, b.exchangeRate);
    const residual = new D(src.targetPayout ?? b.payout).sub(twice.payout);
    if (!residual.isZero()) {
        base.fees.push({
            feeKey: 'adjustment',
            label: 'Other fees',
            amount: m(residual.negated()),
        });
    }
    return base;
}
//# sourceMappingURL=wallet-correction.calc.js.map