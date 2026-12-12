"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DISPATCH_STAGE_LABEL_KEY = exports.DISPATCH_STAGES = exports.STATUS_LABEL_KEY = exports.REASON_NO_ANSWER_STREAK = exports.NO_ANSWER_STREAK_LIMIT = exports.TERMINAL = exports.INITIAL_STATUS = exports.TYPE_PHASES = exports.STATUS_PHASE = exports.ORDER_STATUSES = exports.ORDER_TYPES = void 0;
exports.statusAllowedForType = statusAllowedForType;
exports.nextStatuses = nextStatuses;
exports.canTransition = canTransition;
exports.itemsEditable = itemsEditable;
exports.canGoBackToPending = canGoBackToPending;
exports.stockAppliesAt = stockAppliesAt;
exports.isBillingPoint = isBillingPoint;
exports.transitionPermission = transitionPermission;
exports.dispatchStageApplies = dispatchStageApplies;
exports.dispatchStageOnEnter = dispatchStageOnEnter;
exports.nextDispatchStages = nextDispatchStages;
exports.canAdvanceDispatch = canAdvanceDispatch;
exports.mergeOrderTypes = mergeOrderTypes;
exports.ORDER_TYPES = [
    'drop_shipping',
    'call_center',
    'logistic',
    'full_operation',
];
exports.ORDER_STATUSES = [
    'pending',
    'processing',
    'no_answer',
    'duplicated',
    'cancelled',
    'confirmed',
    'wfd',
    'dip',
    'delivered',
    'returned',
    'delayed',
];
exports.STATUS_PHASE = {
    pending: 'call_center',
    processing: 'call_center',
    no_answer: 'call_center',
    duplicated: 'call_center',
    cancelled: 'call_center',
    confirmed: 'call_center',
    wfd: 'logistic',
    dip: 'logistic',
    delivered: 'logistic',
    returned: 'logistic',
    delayed: 'call_center',
};
exports.TYPE_PHASES = {
    drop_shipping: ['call_center', 'logistic'],
    call_center: ['call_center'],
    logistic: ['logistic'],
    full_operation: ['call_center', 'logistic'],
};
exports.INITIAL_STATUS = {
    drop_shipping: 'pending',
    call_center: 'pending',
    logistic: 'pending',
    full_operation: 'pending',
};
const EDGES = {
    pending: ['processing', 'no_answer', 'duplicated', 'cancelled'],
    processing: ['no_answer', 'duplicated', 'cancelled', 'confirmed', 'delayed'],
    no_answer: ['processing', 'cancelled', 'confirmed'],
    duplicated: [],
    cancelled: [],
    confirmed: ['wfd'],
    wfd: ['dip', 'cancelled'],
    dip: ['delivered', 'returned'],
    delivered: [],
    returned: [],
    delayed: ['no_answer', 'duplicated', 'cancelled', 'confirmed'],
};
exports.TERMINAL = new Set([
    'duplicated',
    'cancelled',
    'delivered',
    'returned',
]);
const TYPE_EDGES = {
    logistic: {
        pending: ['wfd', 'cancelled'],
    },
};
function statusAllowedForType(type, status) {
    if (status === 'cancelled' || status === 'pending')
        return true;
    return exports.TYPE_PHASES[type].includes(exports.STATUS_PHASE[status]);
}
function nextStatuses(type, status) {
    const override = TYPE_EDGES[type]?.[status];
    if (override)
        return override;
    return EDGES[status].filter((s) => statusAllowedForType(type, s));
}
function canTransition(type, from, to) {
    return nextStatuses(type, from).includes(to);
}
function itemsEditable(status) {
    return (status === 'pending' ||
        status === 'processing' ||
        status === 'no_answer' ||
        status === 'delayed');
}
function canGoBackToPending(type, status) {
    return (exports.STATUS_PHASE[status] === 'call_center' &&
        status !== 'pending' &&
        exports.TYPE_PHASES[type].includes('call_center'));
}
function stockAppliesAt(type) {
    return type === 'call_center' ? null : 'wfd';
}
function isBillingPoint(type, status) {
    switch (type) {
        case 'call_center':
            return status === 'confirmed' || status === 'cancelled';
        case 'drop_shipping':
        case 'logistic':
        case 'full_operation':
            return status === 'delivered' || status === 'returned';
    }
}
exports.NO_ANSWER_STREAK_LIMIT = 9;
exports.REASON_NO_ANSWER_STREAK = 56;
const STATUS_LABEL_KEY = (type, status) => type === 'logistic' ? `status.logistic.${status}` : `status.${status}`;
exports.STATUS_LABEL_KEY = STATUS_LABEL_KEY;
function transitionPermission(to) {
    if (to === 'cancelled')
        return 'orders.status.cancel';
    return 'orders.status.advance';
}
exports.DISPATCH_STAGES = ['label_created', 'preparing', 'ready'];
const DISPATCH_EDGES = {
    label_created: ['preparing'],
    preparing: ['ready'],
    ready: [],
};
function dispatchStageApplies(type, status) {
    return type === 'logistic' && status === 'wfd';
}
function dispatchStageOnEnter(type, status) {
    return dispatchStageApplies(type, status) ? 'label_created' : null;
}
function nextDispatchStages(type, status, stage) {
    if (!dispatchStageApplies(type, status) || stage === null)
        return [];
    return DISPATCH_EDGES[stage];
}
function canAdvanceDispatch(type, status, from, to) {
    return from !== null && nextDispatchStages(type, status, from).includes(to);
}
const DISPATCH_STAGE_LABEL_KEY = (stage) => `status.dispatch.${stage}`;
exports.DISPATCH_STAGE_LABEL_KEY = DISPATCH_STAGE_LABEL_KEY;
function mergeOrderTypes(type, types) {
    const set = new Set(types ?? []);
    if (type)
        set.add(type);
    return set.size > 0 ? [...set].sort() : undefined;
}
//# sourceMappingURL=order-status.js.map