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
exports.ReferralIndexService = exports.REFERRAL_INDEX_KEY = void 0;
const common_1 = require("@nestjs/common");
const cache_service_1 = require("../cache/cache.service");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
exports.REFERRAL_INDEX_KEY = 'aff:referrals';
const REDIS_TTL_SEC = 30 * 24 * 60 * 60;
const LOCAL_TTL_MS = 60_000;
let ReferralIndexService = class ReferralIndexService {
    cache;
    db;
    local = null;
    constructor(cache, db) {
        this.cache = cache;
        this.db = db;
    }
    async referrerOf(merchantId) {
        const index = await this.load();
        return index.get(merchantId.toString()) ?? null;
    }
    async invalidate() {
        this.local = null;
        await this.cache.del(exports.REFERRAL_INDEX_KEY);
    }
    load() {
        const now = Date.now();
        if (this.local && now - this.local.at < LOCAL_TTL_MS) {
            return this.local.index;
        }
        const index = this.cache
            .getOrLoad(exports.REFERRAL_INDEX_KEY, REDIS_TTL_SEC, async () => {
            const rows = await this.db.$queryRaw `SELECT id, referred_by FROM users WHERE referred_by IS NOT NULL`;
            return Object.fromEntries(rows.map((r) => [r.id.toString(), r.referred_by.toString()]));
        })
            .then((doc) => new Map(Object.entries(doc).map(([k, v]) => [k, BigInt(v)])));
        this.local = { at: now, index };
        index.catch(() => {
            if (this.local?.index === index)
                this.local = null;
        });
        return index;
    }
};
exports.ReferralIndexService = ReferralIndexService;
exports.ReferralIndexService = ReferralIndexService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [cache_service_1.CacheService,
        catalog_prisma_service_1.CatalogPrismaService])
], ReferralIndexService);
//# sourceMappingURL=referral-index.service.js.map