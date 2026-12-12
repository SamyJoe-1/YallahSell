"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PUBLIC_STATUS = exports.LABELS = exports.STAGE_PERMISSION = exports.STATUS_STAGE = exports.STAGES = exports.PRODUCT_STATUSES = void 0;
exports.allowedTransitions = allowedTransitions;
exports.isProductStatus = isProductStatus;
exports.publicProductSql = publicProductSql;
const generated_1 = require("../prisma/catalog/generated");
exports.PRODUCT_STATUSES = [
    'moderator_approval',
    'rejected_moderator',
    'callcenter_approval',
    'rejected_callcenter',
    'admin_approval',
    'rejected_admin',
    'accepted_admin',
];
exports.STAGES = ['moderator', 'callcenter', 'admin'];
exports.STATUS_STAGE = {
    moderator_approval: 'moderator',
    rejected_moderator: 'moderator',
    callcenter_approval: 'callcenter',
    rejected_callcenter: 'callcenter',
    admin_approval: 'admin',
    rejected_admin: 'admin',
    accepted_admin: 'admin',
};
exports.STAGE_PERMISSION = {
    moderator: 'products.moderate',
    callcenter: 'products.callcenter',
    admin: 'products.approve',
};
const STAGE_PENDING = {
    moderator: 'moderator_approval',
    callcenter: 'callcenter_approval',
    admin: 'admin_approval',
};
const STAGE_REJECTED = {
    moderator: 'rejected_moderator',
    callcenter: 'rejected_callcenter',
    admin: 'rejected_admin',
};
function allowedTransitions(from, held) {
    const owner = exports.STATUS_STAGE[from];
    if (!held.has(exports.STAGE_PERMISSION[owner]))
        return [];
    const out = [];
    if (from === STAGE_REJECTED[owner]) {
        out.push({
            to: STAGE_PENDING[owner],
            label: 'Reopen for review',
            kind: 'undo',
        });
        return out;
    }
    if (from === 'accepted_admin') {
        out.push({ to: 'admin_approval', label: 'Return to review', kind: 'undo' });
        out.push({ to: 'rejected_admin', label: 'Reject', kind: 'reject' });
        return out;
    }
    out.push({ to: STAGE_REJECTED[owner], label: 'Reject', kind: 'reject' });
    const idx = exports.STAGES.indexOf(owner);
    for (let i = idx + 1; i < exports.STAGES.length; i++) {
        const next = exports.STAGES[i];
        out.push({
            to: STAGE_PENDING[next],
            label: `Approve → ${exports.LABELS[STAGE_PENDING[next]]}`,
            kind: 'approve',
        });
        if (!held.has(exports.STAGE_PERMISSION[next]))
            return out;
    }
    out.push({ to: 'accepted_admin', label: 'Approve → Live', kind: 'approve' });
    return out;
}
exports.LABELS = {
    moderator_approval: 'Moderator Approval',
    rejected_moderator: 'Rejected — Moderator',
    callcenter_approval: 'Call Center Approval',
    rejected_callcenter: 'Rejected — Call Center',
    admin_approval: 'Admin Approval',
    rejected_admin: 'Rejected — Admin',
    accepted_admin: 'Accepted — Live',
};
exports.PUBLIC_STATUS = 'accepted_admin';
function isProductStatus(v) {
    return exports.PRODUCT_STATUSES.includes(v);
}
function publicProductSql(alias) {
    const p = generated_1.Prisma.raw(alias ? `${alias}.` : '');
    return generated_1.Prisma.sql `${p}status = ${exports.PUBLIC_STATUS}
    AND ${p}deleted_at IS NULL
    AND ${p}availability = 1`;
}
//# sourceMappingURL=product-status.js.map