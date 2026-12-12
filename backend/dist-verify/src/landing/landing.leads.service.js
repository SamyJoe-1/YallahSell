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
var LandingLeadsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.LandingLeadsService = void 0;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const prisma_service_1 = require("../prisma/prisma.service");
const cache_service_1 = require("../cache/cache.service");
const authz_service_1 = require("../authz/authz.service");
const activity_service_1 = require("../activity/activity.service");
const app_exception_1 = require("../common/errors/app.exception");
const merchant_ref_1 = require("../common/merchant-ref");
const landing_public_service_1 = require("./landing.public.service");
const landing_service_1 = require("./landing.service");
let LandingLeadsService = class LandingLeadsService {
    static { LandingLeadsService_1 = this; }
    db;
    auth;
    cache;
    authz;
    activity;
    pub;
    static logger = new common_1.Logger(LandingLeadsService_1.name);
    purgeTimer;
    onModuleInit() {
        this.purgeTimer = setInterval(() => void this.purgeOld(), 86_400_000);
        this.purgeTimer.unref();
        setTimeout(() => void this.purgeOld(), 60_000).unref();
    }
    onModuleDestroy() {
        if (this.purgeTimer)
            clearInterval(this.purgeTimer);
    }
    async purgeOld() {
        const days = Number(process.env.LEAD_RETENTION_DAYS);
        const keep = Number.isFinite(days) && days >= 30 ? days : 180;
        const before = new Date(Date.now() - keep * 86_400_000);
        let total = 0;
        try {
            for (const status of ['open', 'converted', 'dismissed']) {
                for (;;) {
                    const n = await this.db.$executeRaw `
            DELETE FROM landing_leads WHERE status = ${status} AND created_at < ${before} LIMIT 1000`;
                    total += n;
                    if (n < 1000)
                        break;
                }
            }
            if (total)
                LandingLeadsService_1.logger.log(`Retention: deleted ${total} leads older than ${keep} days`);
        }
        catch (e) {
            LandingLeadsService_1.logger.error(`Lead retention purge failed: ${e.message}`);
        }
        return total;
    }
    constructor(db, auth, cache, authz, activity, pub) {
        this.db = db;
        this.auth = auth;
        this.cache = cache;
        this.authz = authz;
        this.activity = activity;
        this.pub = pub;
    }
    async list(args, actorId) {
        const staff = await this.authz.hasAny(actorId, ['landing-pages.viewAll']);
        const where = {
            ...(staff
                ? args.merchantId && /^\d+$/.test(args.merchantId)
                    ? { merchantId: BigInt(args.merchantId) }
                    : {}
                : { merchantId: actorId }),
            ...(args.status ? { status: args.status } : {}),
            ...(args.landingPageId ? { landingPageId: args.landingPageId } : {}),
        };
        const total = await this.db.landingLead.count({ where });
        const totalPages = Math.max(1, Math.ceil(total / args.perPage));
        const page = Math.min(Math.max(1, args.page), totalPages);
        const rows = await this.db.landingLead.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            skip: (page - 1) * args.perPage,
            take: args.perPage,
            include: { page: { select: { title: true, slug: true } } },
        });
        const skuIds = [...new Set(rows.map((r) => r.skuId).filter((x) => x !== null))];
        const skus = skuIds.length
            ? await this.db.productSku.findMany({
                where: { id: { in: skuIds } },
                select: { id: true, skuList: { select: { code: true } } },
            })
            : [];
        const codeById = new Map(skus.map((s) => [s.id.toString(), s.skuList.code]));
        let names = new Map();
        let canViewPii = false;
        if (staff) {
            canViewPii = await this.authz.hasAll(actorId, ['users.viewPii']);
            const ids = [...new Set(rows.map((r) => r.merchantId))];
            const users = ids.length
                ? await this.auth.user.findMany({
                    where: { id: { in: ids } },
                    select: { id: true, username: true },
                })
                : [];
            names = new Map(users.map((u) => [u.id.toString(), u.username]));
        }
        const from = total === 0 ? 0 : (page - 1) * args.perPage + 1;
        return {
            rows: rows.map((r) => this.toModel(r, codeById, staff ? names : null, canViewPii)),
            pageInfo: {
                page,
                perPage: args.perPage,
                total,
                totalPages,
                from,
                to: total === 0 ? 0 : from + rows.length - 1,
                clamped: page !== args.page,
            },
        };
    }
    async dismiss(id, actorId) {
        const lead = await this.owned(id, actorId);
        if (lead.status !== 'open') {
            throw app_exception_1.AppException.validation('Only an open lead can be dismissed.');
        }
        await this.db.landingLead.updateMany({
            where: { id: lead.id, status: 'open' },
            data: { status: 'dismissed' },
        });
        await this.cache.del((0, landing_service_1.landingStatsKey)(lead.merchantId));
        return true;
    }
    async convert(id, actorId) {
        const lead = await this.owned(id, actorId);
        if (lead.status === 'converted' && lead.orderId) {
            return { orderId: lead.orderId.toString() };
        }
        if (lead.status !== 'open') {
            throw app_exception_1.AppException.validation('This lead was dismissed.');
        }
        const missing = [
            !lead.fullName && 'name',
            !lead.city && 'city',
            !lead.address && 'address',
        ].filter(Boolean);
        if (missing.length) {
            throw app_exception_1.AppException.validation(`The customer left before typing their ${missing.join(', ')}. Call them, then create the order from the Orders page.`);
        }
        let code = null;
        if (lead.skuId) {
            const sku = await this.db.productSku.findUnique({
                where: { id: lead.skuId },
                select: { skuList: { select: { code: true } } },
            });
            code = sku?.skuList.code ?? null;
        }
        if (!code) {
            const first = await this.db.landingPageSku.findFirst({
                where: { landingPageId: lead.landingPageId },
                orderBy: { sortOrder: 'asc' },
                select: { skuId: true },
            });
            const sku = first
                ? await this.db.productSku.findUnique({
                    where: { id: first.skuId },
                    select: { skuList: { select: { code: true } } },
                })
                : null;
            code = sku?.skuList.code ?? null;
        }
        if (!code)
            throw app_exception_1.AppException.validation('This offer is no longer available.');
        const utm = lead.utm && typeof lead.utm === 'object'
            ? Object.entries(lead.utm).map(([key, value]) => ({
                key,
                value: String(value),
            }))
            : undefined;
        const res = await this.pub.placeOrder({
            landingPageId: lead.landingPageId,
            skuCode: code,
            quantity: lead.quantity,
            fullName: lead.fullName,
            phoneCode: lead.phoneCode,
            phone: lead.phone,
            city: lead.city,
            address: lead.address,
            paymentMethod: 'cod',
            idempotencyKey: lead.sessionKey,
            utm,
        });
        await this.db.landingLead.updateMany({
            where: { id: lead.id },
            data: { status: 'converted', orderId: BigInt(res.id) },
        });
        this.activity.record({
            action: 'landing_lead.converted',
            entityType: 'order',
            entityId: res.id,
            entityLabel: res.id,
            summary: `Converted abandoned checkout #${lead.id} into order ${res.id}`,
            actorId,
        });
        return { orderId: res.id };
    }
    async owned(id, actorId) {
        let leadId;
        try {
            leadId = BigInt(id);
        }
        catch {
            throw app_exception_1.AppException.notFound('That lead no longer exists.');
        }
        const lead = await this.db.landingLead.findUnique({ where: { id: leadId } });
        if (!lead)
            throw app_exception_1.AppException.notFound('That lead no longer exists.');
        if (lead.merchantId !== actorId &&
            !(await this.authz.hasAny(actorId, ['landing-pages.viewAll']))) {
            throw app_exception_1.AppException.notFound('That lead no longer exists.');
        }
        return lead;
    }
    toModel(r, codeById, names, canViewPii) {
        return {
            id: r.id.toString(),
            landingPageId: r.landingPageId,
            pageTitle: r.page.title,
            pageSlug: r.page.slug,
            fullName: r.fullName,
            phone: `${r.phoneCode.startsWith('+') ? r.phoneCode : `+${r.phoneCode}`} ${r.phone}`,
            city: r.city,
            address: r.address,
            quantity: r.quantity,
            varietyCode: r.skuId ? (codeById.get(r.skuId.toString()) ?? null) : null,
            status: r.status,
            orderId: r.orderId ? r.orderId.toString() : null,
            merchantName: names
                ? (0, merchant_ref_1.merchantRef)(r.merchantId, names.get(r.merchantId.toString()), canViewPii)
                : null,
            createdAt: r.createdAt.toISOString(),
            updatedAt: r.updatedAt.toISOString(),
        };
    }
};
exports.LandingLeadsService = LandingLeadsService;
exports.LandingLeadsService = LandingLeadsService = LandingLeadsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        prisma_service_1.PrismaService,
        cache_service_1.CacheService,
        authz_service_1.AuthzService,
        activity_service_1.ActivityService,
        landing_public_service_1.LandingPublicService])
], LandingLeadsService);
//# sourceMappingURL=landing.leads.service.js.map