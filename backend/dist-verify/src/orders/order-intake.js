"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.IntakeError = void 0;
exports.orderShape = orderShape;
exports.needsFeeProfile = needsFeeProfile;
exports.saleTypeFor = saleTypeFor;
const order_status_1 = require("./order-status");
class IntakeError extends Error {
}
exports.IntakeError = IntakeError;
function orderShape(type, merchantId, profile) {
    const status = order_status_1.INITIAL_STATUS[type];
    const base = {
        status,
        dispatchStage: (0, order_status_1.dispatchStageOnEnter)(type, status),
        merchantKey: type === 'drop_shipping' ? 0n : merchantId,
    };
    switch (type) {
        case 'drop_shipping':
            if (profile) {
                throw new IntakeError('A drop-shipping order is billed by us and cannot carry a fee profile');
            }
            return { ...base, stockManaged: true, financeManaged: true, deductCost: true };
        case 'call_center':
            if (!profile)
                throw new IntakeError('Pick a fee profile for this order');
            return { ...base, stockManaged: false, financeManaged: false, deductCost: true };
        case 'logistic':
        case 'full_operation':
            if (!profile)
                throw new IntakeError('Pick a fee profile for this order');
            return {
                ...base,
                stockManaged: profile.inventory,
                financeManaged: profile.payment,
                deductCost: profile.payment ? profile.deductCost : true,
            };
    }
}
function needsFeeProfile(type) {
    return type !== 'drop_shipping';
}
function saleTypeFor(type) {
    return type === 'drop_shipping' ? 'dropshipping' : 'wholesale';
}
//# sourceMappingURL=order-intake.js.map