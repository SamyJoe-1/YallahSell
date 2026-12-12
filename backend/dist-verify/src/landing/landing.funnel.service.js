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
var LandingFunnelService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.LandingFunnelService = void 0;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const cache_service_1 = require("../cache/cache.service");
const blog_analytics_classify_1 = require("../blog/blog.analytics.classify");
const landing_service_1 = require("./landing.service");
const landing_guard_service_1 = require("./landing.guard.service");
let LandingFunnelService = class LandingFunnelService {
    static { LandingFunnelService_1 = this; }
    db;
    cache;
    guard;
    static logger = new common_1.Logger(LandingFunnelService_1.name);
    static FLUSH_MS = 10_000;
    static WINDOW_SEC = 60;
    static MAX_VIEWS_PER_IP = 60;
    static MAX_LEADS_PER_IP = 30;
    views = new Map();
    timer;
    flushing = false;
    constructor(db, cache, guard) {
        this.db = db;
        this.cache = cache;
        this.guard = guard;
    }
    onModuleInit() {
        this.timer = setInterval(() => void this.flush(), LandingFunnelService_1.FLUSH_MS);
        this.timer.unref();
    }
    async onModuleDestroy() {
        if (this.timer)
            clearInterval(this.timer);
        await this.flush();
    }
    async view(pageId, ip, ua) {
        if (!/^\d{7}$/.test(pageId) || (0, blog_analytics_classify_1.isBot)(ua))
            return false;
        if (ip) {
            const bucket = Math.floor(Date.now() / 1000 / LandingFunnelService_1.WINDOW_SEC);
            const n = await this.cache.incrWindow(`rl:lpv:${ip}:${bucket}`, LandingFunnelService_1.WINDOW_SEC);
            if (n > LandingFunnelService_1.MAX_VIEWS_PER_IP)
                return false;
        }
        const key = `${utcDay()}|${pageId}`;
        this.views.set(key, (this.views.get(key) ?? 0) + 1);
        return true;
    }
    async flush() {
        if (this.flushing || this.views.size === 0)
            return;
        this.flushing = true;
        const batch = this.views;
        this.views = new Map();
        try {
            for (const [key, n] of batch) {
                const [day, pageId] = key.split('|');
                await this.db.$executeRaw `
          INSERT INTO landing_page_stats (landing_page_id, day, views)
          SELECT id, ${day}, ${n} FROM landing_pages WHERE id = ${pageId}
          ON DUPLICATE KEY UPDATE views = views + ${n}`;
            }
        }
        catch (e) {
            for (const [key, n] of batch)
                this.views.set(key, (this.views.get(key) ?? 0) + n);
            LandingFunnelService_1.logger.error(`Landing view flush failed (${batch.size} keys kept for retry): ${e.message}`);
        }
        finally {
            this.flushing = false;
        }
    }
    async orderPlaced(page, sessionKey, orderId, total) {
        try {
            await this.db.$executeRaw `
        INSERT INTO landing_page_stats (landing_page_id, day, orders, revenue)
        VALUES (${page.id}, ${utcDay()}, 1, ${total.toFixed(2)})
        ON DUPLICATE KEY UPDATE orders = orders + 1, revenue = revenue + ${total.toFixed(2)}`;
            await this.db.landingLead.updateMany({
                where: { sessionKey, landingPageId: page.id, status: { not: 'converted' } },
                data: { status: 'converted', orderId },
            });
        }
        catch (e) {
            LandingFunnelService_1.logger.error(`Landing funnel write after order ${orderId} failed: ${e.message}`);
        }
        await this.cache.del((0, landing_service_1.landingStatsKey)(page.merchantId));
    }
    async captureLead(input, ip) {
        const digits = input.phone.replace(/\D/g, '');
        if (digits.length < 7 || digits.length > 15)
            return false;
        if (ip) {
            const bucket = Math.floor(Date.now() / 1000 / LandingFunnelService_1.WINDOW_SEC);
            const n = await this.cache.incrWindow(`rl:lpl:${ip}:${bucket}`, LandingFunnelService_1.WINDOW_SEC);
            if (n > LandingFunnelService_1.MAX_LEADS_PER_IP)
                return false;
        }
        const page = await this.db.landingPage.findFirst({
            where: { id: input.landingPageId, status: 'approved', deletedAt: null },
            select: { id: true, merchantId: true },
        });
        if (!page)
            return false;
        if (await this.guard.isDeviceBlocked(page.merchantId, input.deviceId))
            return false;
        let skuId = null;
        if (input.skuCode) {
            const onPage = await this.db.landingPageSku.findMany({
                where: { landingPageId: page.id },
                select: { skuId: true },
            });
            const sku = onPage.length
                ? await this.db.productSku.findFirst({
                    where: {
                        id: { in: onPage.map((r) => r.skuId) },
                        skuList: { code: input.skuCode },
                    },
                    select: { id: true },
                })
                : null;
            skuId = sku?.id ?? null;
        }
        const clip = (v, n) => {
            const s = (v ?? '').trim();
            return s ? s.slice(0, n) : null;
        };
        const data = {
            fullName: clip(input.fullName, 120),
            phoneCode: input.phoneCode.replace(/[^\d+]/g, '').slice(0, 6),
            phone: digits,
            city: clip(input.city, 120),
            address: clip(input.address, 500),
            skuId,
            quantity: input.quantity,
            utm: input.utm?.length
                ? Object.fromEntries(input.utm.map((u) => [u.key, u.value]))
                : undefined,
        };
        const updated = await this.db.landingLead.updateMany({
            where: { sessionKey: input.sessionKey, landingPageId: page.id, status: 'open' },
            data,
        });
        if (updated.count)
            return true;
        try {
            await this.db.landingLead.create({
                data: {
                    ...data,
                    sessionKey: input.sessionKey,
                    landingPageId: page.id,
                    merchantId: page.merchantId,
                },
            });
        }
        catch (e) {
            if (e instanceof generated_1.Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
                return false;
            }
            throw e;
        }
        await this.db.$executeRaw `
      INSERT INTO landing_page_stats (landing_page_id, day, leads)
      VALUES (${page.id}, ${utcDay()}, 1)
      ON DUPLICATE KEY UPDATE leads = leads + 1`;
        await this.cache.del((0, landing_service_1.landingStatsKey)(page.merchantId));
        return true;
    }
};
exports.LandingFunnelService = LandingFunnelService;
exports.LandingFunnelService = LandingFunnelService = LandingFunnelService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        landing_guard_service_1.LandingGuardService])
], LandingFunnelService);
function utcDay(d = new Date()) {
    return d.toISOString().slice(0, 10);
}
//# sourceMappingURL=landing.funnel.service.js.map