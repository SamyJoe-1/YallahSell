"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.assertActorOutranksTarget = assertActorOutranksTarget;
const app_exception_1 = require("../common/errors/app.exception");
const TOP_TIER_KEYS = new Set(['developer', 'super-admin']);
const isTopTier = (roles) => roles.some((r) => TOP_TIER_KEYS.has(r.role.key));
const isAdminScoped = (roles) => roles.some((r) => r.role.scope === 'admin');
function assertActorOutranksTarget(actorId, actorRoles, targetRoles) {
    if (actorId === null)
        return;
    if (isTopTier(targetRoles) && !isTopTier(actorRoles)) {
        throw app_exception_1.AppException.forbidden('Only a developer or super-admin can act on another top-tier account.');
    }
    if (isAdminScoped(targetRoles) && !isAdminScoped(actorRoles)) {
        throw app_exception_1.AppException.forbidden('You cannot act on an account whose role outranks yours.');
    }
}
//# sourceMappingURL=rank.js.map