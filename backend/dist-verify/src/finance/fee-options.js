"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.GROUPS_FOR_OPERATION = exports.FEE_OPTIONS = void 0;
exports.findFeeOption = findFeeOption;
exports.isValidFeeAmount = isValidFeeAmount;
exports.FEE_OPTIONS = [
    {
        key: 'order.handling',
        group: 'call_center',
        label: 'Per order handling',
        labelKey: 'fee.orderHandling',
    },
    {
        key: 'order.confirmed',
        group: 'call_center',
        label: 'Per confirmed order',
        labelKey: 'fee.orderConfirmed',
    },
    {
        key: 'order.upsell',
        group: 'call_center',
        label: 'Per up-sell',
        labelKey: 'fee.orderUpsell',
    },
    {
        key: 'order.crosssell',
        group: 'call_center',
        label: 'Per cross-sell',
        labelKey: 'fee.orderCrosssell',
    },
    {
        key: 'contact.call',
        group: 'call_center',
        label: 'Per call',
        labelKey: 'fee.contactCall',
    },
    {
        key: 'contact.email',
        group: 'call_center',
        label: 'Per email',
        labelKey: 'fee.contactEmail',
    },
    {
        key: 'contact.whatsapp',
        group: 'call_center',
        label: 'Per WhatsApp',
        labelKey: 'fee.contactWhatsapp',
    },
    {
        key: 'order.fulfilled',
        group: 'logistic',
        label: 'Fulfillment',
        labelKey: 'fee.orderFulfilled',
    },
    {
        key: 'order.delivered',
        group: 'logistic',
        label: 'Per delivered order',
        labelKey: 'fee.orderDelivered',
    },
    {
        key: 'order.returned',
        group: 'logistic',
        label: 'Per returned order',
        labelKey: 'fee.orderReturned',
    },
    {
        key: 'order.rto_unpacking',
        group: 'logistic',
        label: 'Unpacking RTO',
        labelKey: 'fee.rtoUnpacking',
    },
];
const BY_KEY = new Map(exports.FEE_OPTIONS.map((o) => [o.key, o]));
function findFeeOption(key) {
    return BY_KEY.get(key);
}
exports.GROUPS_FOR_OPERATION = {
    call_center: ['call_center'],
    logistic: ['logistic'],
    full_operation: ['call_center', 'logistic'],
    dropshipping: ['call_center', 'logistic'],
};
const AMOUNT_RE = /^\d{1,10}(\.\d{1,4})?$/;
function isValidFeeAmount(raw) {
    return typeof raw === 'string' && AMOUNT_RE.test(raw);
}
//# sourceMappingURL=fee-options.js.map