"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SIGNAL_RETENTION_DAYS = exports.SIGNAL_CAP = exports.SIGNAL_WINDOW_HOURS = exports.SECTION_SPEC = exports.SIGNAL_SECTIONS = void 0;
exports.SIGNAL_SECTIONS = [
    'user',
    'product',
    'order',
];
exports.SECTION_SPEC = {
    user: { audience: 'users.view', staffGrants: ['users.manage'] },
    product: { audience: 'products.manage', staffGrants: ['products.manage'] },
    order: {
        audience: 'orders.viewAll',
        staffGrants: ['orders.create', 'orders.import'],
    },
};
exports.SIGNAL_WINDOW_HOURS = 48;
exports.SIGNAL_CAP = 99;
exports.SIGNAL_RETENTION_DAYS = 2;
//# sourceMappingURL=signals.types.js.map