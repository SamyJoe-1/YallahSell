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
Object.defineProperty(exports, "__esModule", { value: true });
exports.FeeWaiverService = void 0;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
const app_exception_1 = require("../common/errors/app.exception");
const activity_service_1 = require("../activity/activity.service");
const flagKey = (userId) => `feewaiver:on:${userId}`;
const FLAG_TTL_SEC = 24 * 60 * 60;
let FeeWaiverService = class FeeWaiverService {
    db;
    cache;
    activity;
    constructor(db, cache, activity) {
        this.db = db;
        this.cache = cache;
        this.activity = activity;
    }
    async isOn(userId) {
        return this.cache.getOrLoad(flagKey(userId), FLAG_TTL_SEC, async () => {
            const r = await this.db.userFeeWaiver.findUnique({
                where: { userId },
                select: { enabled: true, freeLeft: true },
            });
            return !!r && r.enabled && r.freeLeft > 0;
        });
    }
    async grant(tx, userId, n) {
        if (n <= 0 || !(await this.isOn(userId)))
            return 0;
        const rows = await tx.$queryRaw `
      SELECT enabled, free_left FROM user_fee_waiver
      WHERE user_id = ${userId} FOR UPDATE
    `;
        const row = rows[0];
        if (!row || !row.enabled || row.free_left <= 0) {
            await this.cache.del(flagKey(userId));
            return 0;
        }
        const take = Math.min(Number(row.free_left), n);
        const left = Number(row.free_left) - take;
        await tx.$executeRaw `
      UPDATE user_fee_waiver
      SET free_left = ${left}, enabled = ${left > 0 ? 1 : 0}
      WHERE user_id = ${userId}
    `;
        if (left === 0)
            await this.cache.del(flagKey(userId));
        return take;
    }
    async get(userId) {
        const r = await this.db.userFeeWaiver.findUnique({ where: { userId } });
        return {
            enabled: r?.enabled ?? false,
            freeLeft: r?.freeLeft ?? 0,
            granted: r?.granted ?? 0,
        };
    }
    async set(userId, enabled, limit, actorId) {
        if (!Number.isInteger(limit) || limit < 0 || limit > 1_000_000) {
            throw app_exception_1.AppException.validation('The limit must be a whole number from 0 to 1,000,000.');
        }
        const en = enabled ? 1 : 0;
        await this.db.$executeRaw `
      INSERT INTO user_fee_waiver (user_id, enabled, free_left, granted)
      VALUES (${userId}, ${limit > 0 ? en : 0}, ${limit}, ${limit})
      ON DUPLICATE KEY UPDATE
        free_left = GREATEST(${limit} - CAST(granted AS SIGNED) + CAST(free_left AS SIGNED), 0),
        granted = ${limit},
        enabled = IF(free_left > 0, ${en}, 0)
    `;
        await this.cache.del(flagKey(userId));
        const now = await this.get(userId);
        this.activity.record({
            action: 'user.feeWaiver.updated',
            entityType: 'user',
            entityId: userId,
            entityLabel: `#${userId}`,
            summary: `${now.enabled ? 'Enabled' : 'Disabled'} free-of-fees orders for user #${userId} (limit ${now.granted}, ${now.freeLeft} left)`,
            actorId,
        });
        return now;
    }
};
exports.FeeWaiverService = FeeWaiverService;
exports.FeeWaiverService = FeeWaiverService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        activity_service_1.ActivityService])
], FeeWaiverService);
//# sourceMappingURL=fee-waiver.service.js.map