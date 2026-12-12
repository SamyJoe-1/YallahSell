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
var ActorLabelService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.ActorLabelService = void 0;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
const merchant_ref_1 = require("../common/merchant-ref");
let ActorLabelService = class ActorLabelService {
    static { ActorLabelService_1 = this; }
    db;
    cache;
    static TTL = 24 * 60 * 60;
    constructor(db, cache) {
        this.db = db;
        this.cache = cache;
    }
    static key(userId) {
        return `user:label:${userId}`;
    }
    async labelFor(userId) {
        return this.cache.getOrLoad(ActorLabelService_1.key(userId), ActorLabelService_1.TTL, async () => {
            const u = await this.db.users.findUnique({
                where: { id: userId },
                select: { first_name: true, last_name: true, username: true },
            });
            if (!u)
                return null;
            return `${u.first_name} ${u.last_name}`.trim() || u.username;
        });
    }
    async labelForMany(ids) {
        const uniq = [
            ...new Set(ids.filter((v) => v !== null && v !== undefined).map(String)),
        ];
        const pairs = await Promise.all(uniq.map(async (s) => [s, await this.labelFor(BigInt(s))]));
        return new Map(pairs);
    }
    static unameKey(userId) {
        return `user:uname:${userId}`;
    }
    async username(userId) {
        return this.cache.getOrLoad(ActorLabelService_1.unameKey(userId), ActorLabelService_1.TTL, async () => {
            const u = await this.db.users.findUnique({
                where: { id: userId },
                select: { username: true },
            });
            return u?.username ?? null;
        });
    }
    async merchantRefFor(userId, canViewPii) {
        if (!canViewPii)
            return (0, merchant_ref_1.merchantRef)(userId, null, false);
        return (0, merchant_ref_1.merchantRef)(userId, await this.username(userId), true);
    }
    async merchantRefForMany(ids, canViewPii) {
        const uniq = [
            ...new Set(ids.filter((v) => v !== null && v !== undefined).map(String)),
        ];
        const pairs = await Promise.all(uniq.map(async (s) => [s, await this.merchantRefFor(BigInt(s), canViewPii)]));
        return new Map(pairs);
    }
    async invalidate(userId) {
        await Promise.all([
            this.cache.del(ActorLabelService_1.key(userId)),
            this.cache.del(ActorLabelService_1.unameKey(userId)),
        ]);
    }
};
exports.ActorLabelService = ActorLabelService;
exports.ActorLabelService = ActorLabelService = ActorLabelService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService])
], ActorLabelService);
//# sourceMappingURL=actor-label.service.js.map