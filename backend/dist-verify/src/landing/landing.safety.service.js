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
var LandingSafetyService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.LandingSafetyService = void 0;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const cache_service_1 = require("../cache/cache.service");
const authz_service_1 = require("../authz/authz.service");
const activity_service_1 = require("../activity/activity.service");
const app_exception_1 = require("../common/errors/app.exception");
const landing_service_1 = require("./landing.service");
const landing_guard_service_1 = require("./landing.guard.service");
let LandingSafetyService = class LandingSafetyService {
    static { LandingSafetyService_1 = this; }
    db;
    cache;
    authz;
    activity;
    landing;
    guard;
    static logger = new common_1.Logger(LandingSafetyService_1.name);
    static REPORTS_PER_IP_HOUR = 5;
    constructor(db, cache, authz, activity, landing, guard) {
        this.db = db;
        this.cache = cache;
        this.authz = authz;
        this.activity = activity;
        this.landing = landing;
        this.guard = guard;
    }
    async scope(actorId, merchantId, platform) {
        if (platform) {
            const ok = await this.authz.hasAny(actorId, ['landing-pages.review']);
            if (!ok)
                throw app_exception_1.AppException.forbidden('Only reviewers can manage the platform-wide list.');
            return null;
        }
        return this.landing.ownerFor(actorId, merchantId);
    }
    async blockedPhones(args, actorId) {
        const owner = await this.scope(actorId, args.merchantId, args.platform);
        const digits = (args.search ?? '').replace(/\D/g, '');
        const where = {
            scopeKey: owner ?? 0n,
            ...(digits ? { phone: { contains: digits } } : {}),
        };
        const total = await this.db.blockedPhone.count({ where });
        const info = pageInfo(total, args.page, args.perPage);
        const rows = await this.db.blockedPhone.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            skip: (info.page - 1) * args.perPage,
            take: args.perPage,
        });
        return {
            rows: rows.map((r) => ({
                id: r.id.toString(),
                merchantId: r.merchantId?.toString() ?? null,
                phone: r.phone,
                reason: r.reason,
                createdAt: r.createdAt.toISOString(),
            })),
            pageInfo: { ...info, to: total === 0 ? 0 : info.from + rows.length - 1 },
        };
    }
    async block(input, actorId) {
        const owner = await this.scope(actorId, input.merchantId, input.platform);
        const phone = (0, landing_guard_service_1.phoneKey)(input.phoneCode, input.phone);
        if (!phone)
            throw app_exception_1.AppException.validation('Enter a valid phone number.');
        try {
            await this.db.blockedPhone.create({
                data: {
                    merchantId: owner,
                    phone,
                    reason: input.reason?.trim() || null,
                    createdBy: actorId,
                },
            });
        }
        catch (e) {
            if (e instanceof generated_1.Prisma.PrismaClientKnownRequestError &&
                e.code === 'P2002')
                return true;
            throw e;
        }
        this.activity.record({
            action: 'store.phone.blocked',
            entityType: 'store',
            entityId: owner?.toString() ?? 'platform',
            entityLabel: `${phone.slice(0, 4)}…${phone.slice(-2)}`,
            summary: `Blocked a phone number ${owner ? `for merchant ${owner}` : 'platform-wide'}`,
            actorId,
        });
        return true;
    }
    async unblock(id, actorId) {
        let rowId;
        try {
            rowId = BigInt(id);
        }
        catch {
            throw app_exception_1.AppException.validation('That entry is not valid.');
        }
        const row = await this.db.blockedPhone.findUnique({
            where: { id: rowId },
            select: { merchantId: true },
        });
        if (!row)
            return true;
        const owner = await this.scope(actorId, row.merchantId?.toString(), row.merchantId === null);
        if (owner !== null && owner !== row.merchantId) {
            throw app_exception_1.AppException.forbidden('That entry is not yours.');
        }
        await this.db.blockedPhone.deleteMany({ where: { id: rowId } });
        this.activity.record({
            action: 'store.phone.unblocked',
            entityType: 'store',
            entityId: row.merchantId?.toString() ?? 'platform',
            entityLabel: id,
            summary: 'Removed a blocked phone number',
            actorId,
        });
        return true;
    }
    async abuseBlocks(args, actorId) {
        const isStaff = await this.authz.hasAny(actorId, ['landing-pages.viewAll']);
        const all = isStaff && args.all;
        const owner = all
            ? null
            : await this.landing.ownerFor(actorId, args.merchantId);
        const where = {
            liftedAt: null,
            OR: [{ until: null }, { until: { gt: new Date() } }],
            ...(owner !== null ? { scopeKey: { in: [owner, 0n] } } : {}),
        };
        const total = await this.db.abuseBlock.count({ where });
        const info = pageInfo(total, args.page, args.perPage);
        const rows = await this.db.abuseBlock.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            skip: (info.page - 1) * args.perPage,
            take: args.perPage,
        });
        return {
            rows: rows.map((r) => ({
                id: r.id.toString(),
                kind: r.kind,
                value: r.value,
                mode: r.mode,
                reason: r.reason,
                strike: r.strike,
                until: r.until?.toISOString() ?? null,
                merchantId: r.merchantId?.toString() ?? null,
                createdAt: r.createdAt.toISOString(),
            })),
            pageInfo: { ...info, to: total === 0 ? 0 : info.from + rows.length - 1 },
        };
    }
    async liftAbuseBlock(id, actorId) {
        let rowId;
        try {
            rowId = BigInt(id);
        }
        catch {
            throw app_exception_1.AppException.validation('That block is not valid.');
        }
        const row = await this.db.abuseBlock.findUnique({
            where: { id: rowId },
            select: { merchantId: true, kind: true },
        });
        if (!row)
            return true;
        if (row.merchantId === null) {
            if (!(await this.authz.hasAny(actorId, ['landing-pages.review']))) {
                throw app_exception_1.AppException.forbidden('Only reviewers can lift a platform-wide block.');
            }
        }
        else {
            const owner = await this.landing.ownerFor(actorId, row.merchantId.toString());
            if (owner !== row.merchantId)
                throw app_exception_1.AppException.forbidden('That block is not yours.');
        }
        await this.db.abuseBlock.updateMany({
            where: { id: rowId, liftedAt: null },
            data: { liftedAt: new Date(), liftedBy: actorId },
        });
        this.activity.record({
            action: 'store.phone.unblocked',
            entityType: 'store',
            entityId: row.merchantId?.toString() ?? 'platform',
            entityLabel: `${row.kind} #${id}`,
            summary: `Lifted an automatic ${row.kind} block`,
            actorId,
        });
        return true;
    }
};
exports.LandingSafetyService = LandingSafetyService;
exports.LandingSafetyService = LandingSafetyService = LandingSafetyService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        authz_service_1.AuthzService,
        activity_service_1.ActivityService,
        landing_service_1.LandingService,
        landing_guard_service_1.LandingGuardService])
], LandingSafetyService);
function pageInfo(total, requested, perPage) {
    const totalPages = Math.max(1, Math.ceil(total / perPage));
    const page = Math.min(Math.max(1, requested), totalPages);
    const from = total === 0 ? 0 : (page - 1) * perPage + 1;
    return {
        page,
        perPage,
        total,
        totalPages,
        from,
        to: 0,
        clamped: page !== requested,
    };
}
//# sourceMappingURL=landing.safety.service.js.map