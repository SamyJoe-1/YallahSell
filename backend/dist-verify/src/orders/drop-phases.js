"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BOTH_ON = void 0;
exports.phasesOf = phasesOf;
exports.dropColumns = dropColumns;
exports.phasesValid = phasesValid;
exports.machineType = machineType;
exports.holdsGoodsAndMoney = holdsGoodsAndMoney;
exports.profileLegs = profileLegs;
const generated_1 = require("../prisma/catalog/generated");
exports.BOTH_ON = { callCenterOn: true, logisticOn: true };
function phasesOf(o) {
    return {
        callCenterOn: o.callCenterOn ?? true,
        logisticOn: o.logisticOn ?? true,
    };
}
function dropColumns(p) {
    return p
        ? { dropProfileId: p.id, callCenterOn: p.callCenterOn, logisticOn: p.logisticOn }
        : { dropProfileId: null, callCenterOn: true, logisticOn: true };
}
function phasesValid(p) {
    return p.callCenterOn || p.logisticOn;
}
function machineType(type, p) {
    if (type !== 'drop_shipping')
        return type;
    if (p.callCenterOn && p.logisticOn)
        return 'drop_shipping';
    if (p.logisticOn)
        return 'logistic';
    if (p.callCenterOn)
        return 'call_center';
    throw new Error('A drop-shipping order needs at least one phase switched on');
}
function holdsGoodsAndMoney(p) {
    return p.logisticOn;
}
function sum(group, keys) {
    return keys
        .reduce((s, k) => s.add(new generated_1.Prisma.Decimal(group[k] ?? '0')), new generated_1.Prisma.Decimal(0))
        .toString();
}
function profileLegs(details, p) {
    const cc = details?.call_center ?? {};
    const lg = details?.logistic ?? {};
    return {
        callcenterFee: p.callCenterOn
            ? sum(cc, ['order.confirmed', 'order.handling'])
            : '0',
        deliveryFee: p.logisticOn
            ? sum(lg, ['order.delivered', 'order.fulfilled'])
            : '0',
        rtoFee: p.logisticOn
            ? sum(lg, ['order.returned', 'order.fulfilled', 'order.rto_unpacking'])
            : '0',
    };
}
//# sourceMappingURL=drop-phases.js.map