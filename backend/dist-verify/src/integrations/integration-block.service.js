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
var IntegrationBlockService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.IntegrationBlockService = void 0;
const common_1 = require("@nestjs/common");
const activity_service_1 = require("../activity/activity.service");
const cache_service_1 = require("../cache/cache.service");
const app_exception_1 = require("../common/errors/app.exception");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const webhook_shield_1 = require("./webhook.shield");
let IntegrationBlockService = class IntegrationBlockService {
    static { IntegrationBlockService_1 = this; }
    db;
    cache;
    shield;
    activity;
    static logger = new common_1.Logger(IntegrationBlockService_1.name);
    static FAIL_LIMIT = 15;
    static FAIL_WINDOW_MS = 48 * 3_600_000;
    static NS = 'integrations';
    static BLOCK_TTL_SEC = 90 * 86_400;
    constructor(db, cache, shield, activity) {
        this.db = db;
        this.cache = cache;
        this.shield = shield;
        this.activity = activity;
    }
    async onApplicationBootstrap() {
        this.shield.onFlood = (hash) => this.disableByHash(hash, 'flood');
        try {
            const rows = await this.db.integration.findMany({
                where: { OR: [{ blockedAt: { not: null } }, { deletedAt: { not: null } }], secretHash: { not: null } },
                select: { secretHash: true },
            });
            for (const r of rows)
                if (r.secretHash)
                    await this.shield.markDead(r.secretHash, 'blocked', IntegrationBlockService_1.BLOCK_TTL_SEC);
            if (rows.length)
                IntegrationBlockService_1.logger.log(`re-seeded ${rows.length} blocked/archived webhook token(s)`);
        }
        catch (e) {
            IntegrationBlockService_1.logger.error(`could not re-seed blocked tokens: ${e.message}`);
        }
    }
    async disable(id, reason, actorId) {
        const row = await this.db.integration.findFirst({
            where: { id, deletedAt: null },
            select: { id: true, label: true, secretHash: true },
        });
        if (!row)
            return false;
        const res = await this.db.integration.updateMany({
            where: { id, deletedAt: null, blockedAt: null },
            data: { blockedAt: new Date(), blockedReason: reason, blockedBy: actorId, status: false },
        });
        if (res.count === 0)
            return false;
        if (row.secretHash)
            await this.shield.markDead(row.secretHash, 'blocked', IntegrationBlockService_1.BLOCK_TTL_SEC);
        await this.cache.bumpVersion(IntegrationBlockService_1.NS);
        this.activity.record({
            action: 'integration.disabled',
            entityType: 'integration',
            entityId: id,
            entityLabel: row.label ?? id,
            summary: `Integration ${id} DISABLED (${reason}) — its webhook is now blocked at the door`,
            actorId: actorId ?? undefined,
        });
        IntegrationBlockService_1.logger.warn(`integration ${id} disabled: ${reason}`);
        return true;
    }
    async disableByHash(hash, reason) {
        const row = await this.db.integration.findFirst({
            where: { secretHash: hash, deletedAt: null },
            select: { id: true },
        });
        if (row)
            await this.disable(row.id, reason, null);
    }
    async enable(id, actorId) {
        const row = await this.db.integration.findFirst({
            where: { id, deletedAt: null },
            select: { id: true, label: true, secretHash: true, blockedAt: true },
        });
        if (!row)
            throw app_exception_1.AppException.notFound('That integration no longer exists.');
        if (!row.blockedAt)
            throw app_exception_1.AppException.validation('This integration is not disabled.');
        await this.db.integration.update({
            where: { id },
            data: { blockedAt: null, blockedReason: null, blockedBy: null, verifiedAt: null, status: false },
        });
        await this.shield.clearDead(row.secretHash);
        await this.cache.bumpVersion(IntegrationBlockService_1.NS);
        this.activity.record({
            action: 'integration.enabled',
            entityType: 'integration',
            entityId: id,
            entityLabel: row.label ?? id,
            summary: `Integration ${id} re-enabled — back to unverified; it must send a fresh valid request`,
            actorId,
        });
    }
    async checkFailures(integrationId) {
        try {
            const n = await this.db.integrationIntakeJob.count({
                where: {
                    integrationId,
                    status: { in: ['dead', 'retrying'] },
                    createdAt: { gte: new Date(Date.now() - IntegrationBlockService_1.FAIL_WINDOW_MS) },
                },
            });
            if (n >= IntegrationBlockService_1.FAIL_LIMIT)
                await this.disable(integrationId, 'failures', null);
        }
        catch (e) {
            IntegrationBlockService_1.logger.error(`failure check failed for ${integrationId}: ${e.message}`);
        }
    }
};
exports.IntegrationBlockService = IntegrationBlockService;
exports.IntegrationBlockService = IntegrationBlockService = IntegrationBlockService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        webhook_shield_1.WebhookShield,
        activity_service_1.ActivityService])
], IntegrationBlockService);
//# sourceMappingURL=integration-block.service.js.map