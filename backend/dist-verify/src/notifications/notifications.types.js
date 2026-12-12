"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RETENTION_DAYS = exports.NOTIFICATIONS_TOPIC = exports.ALL_TYPES = exports.AUDIENCE = void 0;
exports.sectionOf = sectionOf;
exports.AUDIENCE = {
    'product.created': { permission: 'products.manage' },
    'sku.stock_low': {
        permission: 'products.stock',
        ownerScoped: true,
        addressed: true,
    },
    'sku.stock_critical': {
        permission: 'products.stock',
        ownerScoped: true,
        addressed: true,
    },
    'sku.stock_out': {
        permission: 'products.stock',
        ownerScoped: true,
        addressed: true,
    },
    'user.registered': { permission: 'users.view' },
    'user.created': { permission: 'users.view' },
    'user.disabled': { permission: 'users.view' },
    'user.enabled': { permission: 'users.view' },
    'banner.created': { permission: 'banners.view' },
    'collection.created': { permission: 'collections.view' },
    'order.created': { permission: 'orders.viewAll', addressed: true },
    'order.imported': { permission: 'orders.viewAll', addressed: true },
    'order.confirmed': { permission: 'orders.viewAll', addressed: true },
    'order.delivered': { permission: 'orders.viewAll', addressed: true },
    'security.new_device': { permission: null, addressed: true },
    'security.access_link': { permission: null, addressed: true },
    'invoice.request_submitted': { permission: 'wallet.invoices.settle' },
    'invoice.request_approved': { permission: null, addressed: true },
    'invoice.request_rejected': { permission: null, addressed: true },
    'invoice.payment_recorded': { permission: null, addressed: true },
    'invoice.withdrawal_submitted': { permission: 'wallet.invoices.settle' },
    'invoice.withdrawal_approved': { permission: null, addressed: true },
    'invoice.withdrawal_rejected': { permission: null, addressed: true },
    'invoice.wallet_reset': { permission: null, addressed: true },
    'invoice.subscription_submitted': { permission: 'subscriptions.manage' },
    'invoice.subscription_approved': { permission: null, addressed: true },
    'invoice.subscription_rejected': { permission: null, addressed: true },
    'invoice.subscription_due': { permission: null, addressed: true },
    'invoice.subscription_expired': { permission: null, addressed: true },
    'system.announcement': { permission: 'dashboard.view' },
};
function sectionOf(type) {
    return type.slice(0, type.indexOf('.'));
}
exports.ALL_TYPES = Object.keys(exports.AUDIENCE);
exports.NOTIFICATIONS_TOPIC = 'notifications.v1';
exports.RETENTION_DAYS = 14;
//# sourceMappingURL=notifications.types.js.map