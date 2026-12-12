"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.cacheToken = cacheToken;
exports.narrow = narrow;
exports.inScope = inScope;
exports.assertMember = assertMember;
exports.prismaIn = prismaIn;
exports.sqlIn = sqlIn;
exports.decideKind = decideKind;
const client_1 = require("@prisma/client");
const app_exception_1 = require("../common/errors/app.exception");
function cacheToken(scope) {
    switch (scope.kind) {
        case 'all':
            return 'all';
        case 'agency':
            return `ag${scope.agencyId}v${scope.ver}`;
        case 'self':
            return `u${scope.id}`;
    }
}
function narrow(scope, requested) {
    if (!requested || requested.length === 0)
        return scope;
    if (scope.kind === 'all')
        return scope;
    const want = new Set(requested.map((r) => r.toString()));
    if (scope.kind === 'self')
        return want.has(scope.id.toString()) ? scope : 'empty';
    const ids = scope.ids.filter((i) => want.has(i.toString()));
    return ids.length === 0 ? 'empty' : { ...scope, ids };
}
function inScope(scope, merchantId) {
    if (merchantId === null || merchantId === undefined)
        return false;
    switch (scope.kind) {
        case 'all':
            return true;
        case 'self':
            return scope.id === merchantId;
        case 'agency':
            return scope.ids.some((i) => i === merchantId);
    }
}
function assertMember(scope, merchantId, what = 'Resource') {
    if (!inScope(scope, merchantId))
        throw app_exception_1.AppException.notFound(`${what} not found`);
}
function prismaIn(scope, field) {
    switch (scope.kind) {
        case 'all':
            return {};
        case 'self':
            return { [field]: scope.id };
        case 'agency':
            return { [field]: { in: scope.ids } };
    }
}
function sqlIn(scope, column) {
    const col = client_1.Prisma.raw(column);
    switch (scope.kind) {
        case 'all':
            return client_1.Prisma.sql `1 = 1`;
        case 'self':
            return client_1.Prisma.sql `${col} = ${scope.id}`;
        case 'agency':
            return client_1.Prisma.sql `${col} IN (${client_1.Prisma.join(scope.ids)})`;
    }
}
function decideKind(perms, keys, agencyActive) {
    if (perms.has(keys.all))
        return 'all';
    if (perms.has(keys.agency) && agencyActive)
        return 'agency';
    if (keys.self !== undefined && perms.has(keys.self))
        return 'self';
    return 'forbidden';
}
//# sourceMappingURL=merchant-scope.js.map