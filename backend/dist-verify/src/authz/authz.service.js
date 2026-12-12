"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var AuthzService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthzService = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../prisma/prisma.service");
const cache_service_1 = require("../cache/cache.service");
let AuthzService = class AuthzService {
    static { AuthzService_1 = this; }
    prisma;
    cache;
    static NS = 'authz';
    static PERMS_TTL_SEC = 86_400;
    constructor(prisma, cache) {
        this.prisma = prisma;
        this.cache = cache;
    }
    async permsKey(userId) {
        const v = await this.cache.version(AuthzService_1.NS);
        return `authz:v${v}:perms:u${userId}`;
    }
    async getEffectivePermissions(userId) {
        const key = await this.permsKey(userId);
        const perms = await this.cache.getOrLoad(key, AuthzService_1.PERMS_TTL_SEC, () => this.loadEffectivePermissions(userId));
        return new Set(perms);
    }
    async loadEffectivePermissions(userId) {
        const [rolePerms, overrides] = await Promise.all([
            this.prisma.rolePermission.findMany({
                where: {
                    role: { deletedAt: null, members: { some: { userId } } },
                    permission: { deletedAt: null },
                },
                select: { permission: { select: { key: true } } },
            }),
            this.prisma.userPermission.findMany({
                where: { userId, permission: { deletedAt: null } },
                select: { effect: true, permission: { select: { key: true } } },
            }),
        ]);
        const set = new Set(rolePerms.map((r) => r.permission.key));
        for (const o of overrides) {
            if (o.effect === client_1.PermissionEffect.allow)
                set.add(o.permission.key);
        }
        for (const o of overrides) {
            if (o.effect === client_1.PermissionEffect.deny)
                set.delete(o.permission.key);
        }
        return [...set];
    }
    async hasAny(userId, candidates) {
        if (candidates.length === 0)
            return true;
        const set = await this.getEffectivePermissions(userId);
        return candidates.some((p) => set.has(p));
    }
    async hasAll(userId, required) {
        if (required.length === 0)
            return true;
        const set = await this.getEffectivePermissions(userId);
        return required.every((p) => set.has(p));
    }
    async invalidateUserPerms(userId) {
        const v = await this.cache.version(AuthzService_1.NS);
        await this.cache.del(await this.permsKey(userId), `auth:v${v}:me:u${userId}`);
    }
    async invalidateAllPerms() {
        await this.cache.bumpVersion(AuthzService_1.NS);
    }
};
exports.AuthzService = AuthzService;
exports.AuthzService = AuthzService = AuthzService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        cache_service_1.CacheService])
], AuthzService);
//# sourceMappingURL=authz.service.js.map