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
var MerchantScopeService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.MerchantScopeService = exports.AGENCY_MAX_MEMBERS = void 0;
const common_1 = require("@nestjs/common");
const app_exception_1 = require("../common/errors/app.exception");
const cache_service_1 = require("../cache/cache.service");
const prisma_service_1 = require("../prisma/prisma.service");
const authz_service_1 = require("../authz/authz.service");
const merchant_scope_1 = require("./merchant-scope");
exports.AGENCY_MAX_MEMBERS = 2000;
let MerchantScopeService = class MerchantScopeService {
    static { MerchantScopeService_1 = this; }
    prisma;
    cache;
    authz;
    log = new common_1.Logger(MerchantScopeService_1.name);
    static NS = 'agency';
    static TTL_SEC = 86_400;
    constructor(prisma, cache, authz) {
        this.prisma = prisma;
        this.cache = cache;
        this.authz = authz;
    }
    version() {
        return this.cache.version(MerchantScopeService_1.NS);
    }
    async bump() {
        await this.cache.bumpVersion(MerchantScopeService_1.NS);
        await this.cache.bumpVersion('sellrules-private');
    }
    async members(agencyId) {
        const ver = await this.version();
        const doc = await this.cache.getOrLoad(`agency:members:v${ver}:${agencyId}`, MerchantScopeService_1.TTL_SEC, () => this.loadMembers(agencyId));
        return { ...doc, ver };
    }
    async loadMembers(agencyId) {
        const [row, rows] = await Promise.all([
            this.prisma.agency.findUnique({ where: { userId: agencyId }, select: { active: true } }),
            this.prisma.user.findMany({
                where: { agencyId, deletedAt: null },
                select: { id: true },
                orderBy: { id: 'asc' },
                take: exports.AGENCY_MAX_MEMBERS + 1,
            }),
        ]);
        if (rows.length > exports.AGENCY_MAX_MEMBERS) {
            this.log.error(`agency ${agencyId} exceeds AGENCY_MAX_MEMBERS=${exports.AGENCY_MAX_MEMBERS}; scope truncated`);
        }
        const ids = rows.slice(0, exports.AGENCY_MAX_MEMBERS).map((r) => r.id.toString());
        ids.push(agencyId.toString());
        return { active: row?.active === true, ids };
    }
    async scopeReportFilter(me, filter) {
        const clean = { ...filter, agencyScope: undefined };
        const perms = await this.authz.getEffectivePermissions(me.id);
        if (perms.has('reports.view')) {
            if (filter.agencyId && /^\d{1,18}$/.test(filter.agencyId)) {
                const m = await this.members(BigInt(filter.agencyId));
                const ids = m.ids.map((i) => BigInt(i));
                return { ...clean, agencyScope: { ids, token: `sf${filter.agencyId}v${m.ver}` } };
            }
            return clean;
        }
        if (perms.has('reports.viewAgency')) {
            const m = await this.members(me.id);
            if (m.active) {
                const sc = {
                    kind: 'agency',
                    agencyId: me.id,
                    ids: m.ids.map((i) => BigInt(i)),
                    ver: m.ver,
                };
                return { ...clean, agencyScope: { ids: sc.ids, token: (0, merchant_scope_1.cacheToken)(sc) } };
            }
        }
        if (perms.has('reports.viewOwn'))
            return { ...clean, merchantId: String(me.id) };
        throw app_exception_1.AppException.forbidden();
    }
    async idsOfAgency(agencyId) {
        const m = await this.members(agencyId);
        return { ids: m.ids.map((i) => BigInt(i)), token: `sf${agencyId}v${m.ver}` };
    }
    async resolve(userId, keys, perms) {
        const held = perms ?? (await this.authz.getEffectivePermissions(userId));
        if ((0, merchant_scope_1.decideKind)(held, keys, false) === 'all')
            return { kind: 'all' };
        if (held.has(keys.agency)) {
            const m = await this.members(userId);
            if ((0, merchant_scope_1.decideKind)(held, keys, m.active) === 'agency') {
                return { kind: 'agency', agencyId: userId, ids: m.ids.map((i) => BigInt(i)), ver: m.ver };
            }
        }
        if ((0, merchant_scope_1.decideKind)(held, keys, false) === 'self')
            return { kind: 'self', id: userId };
        throw app_exception_1.AppException.forbidden();
    }
};
exports.MerchantScopeService = MerchantScopeService;
exports.MerchantScopeService = MerchantScopeService = MerchantScopeService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        cache_service_1.CacheService,
        authz_service_1.AuthzService])
], MerchantScopeService);
//# sourceMappingURL=merchant-scope.service.js.map