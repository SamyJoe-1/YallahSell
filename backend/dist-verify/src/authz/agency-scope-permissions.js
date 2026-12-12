"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FORBIDDEN_FOR_AGENCY = exports.AGENCY_SCOPE_ALLOWED_PERMISSIONS = void 0;
exports.isForbiddenForAgency = isForbiddenForAgency;
exports.AGENCY_SCOPE_ALLOWED_PERMISSIONS = new Set([
    'dashboard.view',
    'orders.view', 'orders.export', 'orders.viewAgency', 'nav.merchantsOrders',
    'orders.finance.viewMarketer',
    'reports.viewOwn', 'reports.viewAgency',
    'products.view', 'products.request', 'products.viewAgency',
    'wallet.view', 'wallet.export', 'wallet.viewAgency',
    'wallet.bankAccounts.manageAgency', 'profile.manage',
    'profile-fees.viewAgency', 'margin-profiles.viewAgency',
    'integrations.view', 'integrations.manage', 'integrations.viewAgency',
    'landing-pages.view', 'landing-pages.manage', 'landing-pages.viewAgency',
    'agency.merchants.view', 'agency.merchants.create',
    'agency.merchants.edit', 'agency.merchants.setStatus',
    'subscriptions.viewOwn', 'subscriptions.pay',
]);
exports.FORBIDDEN_FOR_AGENCY = [
    'orders.viewAll', 'reports.view', 'products.viewAll',
    'wallet.viewAll', 'wallet.invoices.view', 'integrations.viewAll', 'landing-pages.viewAll',
    'orders.create', 'orders.import', 'orders.reset', 'orders.markPaid',
    'orders.refund', 'orders.delete', 'orders.items.edit',
    'wallet.review', 'wallet.reset', 'wallet.invoices.settle',
    'profile-fees.manage', 'margin-profiles.manage',
    'products.manage', 'products.stock', 'products.skus', 'products.publish', 'products.delete',
    'agencies.manage', 'subscriptions.manage',
    'users.*', 'orders.status.*', 'roles.*', 'permissions.*', 'settings.*', 'archive.*',
];
function isForbiddenForAgency(key) {
    return exports.FORBIDDEN_FOR_AGENCY.some((f) => f.endsWith('.*') ? key.startsWith(f.slice(0, -1)) : key === f);
}
//# sourceMappingURL=agency-scope-permissions.js.map