"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PAYMENT_EDIT_WINDOW_DAYS = void 0;
exports.paymentEditDeadline = paymentEditDeadline;
exports.PAYMENT_EDIT_WINDOW_DAYS = 7;
function paymentEditDeadline(since) {
    return new Date(since.getTime() + exports.PAYMENT_EDIT_WINDOW_DAYS * 86_400_000);
}
//# sourceMappingURL=payment-edit.js.map