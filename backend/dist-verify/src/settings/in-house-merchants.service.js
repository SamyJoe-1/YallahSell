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
var InHouseMerchantsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.InHouseMerchantsService = exports.IN_HOUSE_MERCHANTS_CACHE_KEY = exports.IN_HOUSE_MERCHANTS_SETTING = void 0;
const common_1 = require("@nestjs/common");
const prisma_service_1 = require("../prisma/prisma.service");
const cache_service_1 = require("../cache/cache.service");
const app_exception_1 = require("../common/errors/app.exception");
exports.IN_HOUSE_MERCHANTS_SETTING = 'yallahsell_merchant_ids';
exports.IN_HOUSE_MERCHANTS_CACHE_KEY = 'cfg:yallahsell-merchants';
const IN_HOUSE_TTL = 30 * 24 * 60 * 60;
const MAX_IDS = 50;
let InHouseMerchantsService = InHouseMerchantsService_1 = class InHouseMerchantsService {
    prisma;
    cache;
    logger = new common_1.Logger(InHouseMerchantsService_1.name);
    constructor(prisma, cache) {
        this.prisma = prisma;
        this.cache = cache;
    }
    async ids() {
        const raw = await this.cache.getOrLoad(exports.IN_HOUSE_MERCHANTS_CACHE_KEY, IN_HOUSE_TTL, async () => {
            const row = await this.prisma.appSetting.findUnique({
                where: { key: exports.IN_HOUSE_MERCHANTS_SETTING },
                select: { value: true },
            });
            return InHouseMerchantsService_1.fromJson(row?.value);
        });
        return raw.map((s) => BigInt(s));
    }
    async includes(userId) {
        return (await this.ids()).includes(userId);
    }
    async set(text, updatedById) {
        const ids = InHouseMerchantsService_1.parse(text);
        if (ids.length) {
            const found = await this.prisma.user.findMany({
                where: { id: { in: ids }, deletedAt: null },
                select: { id: true },
            });
            const have = new Set(found.map((u) => u.id.toString()));
            const missing = ids.filter((id) => !have.has(id.toString()));
            if (missing.length) {
                throw app_exception_1.AppException.validation(`No such user: ${missing.join(', ')}`, { field: 'ids' });
            }
        }
        const value = ids.map((id) => id.toString());
        await this.prisma.appSetting.upsert({
            where: { key: exports.IN_HOUSE_MERCHANTS_SETTING },
            update: { value, updatedById },
            create: {
                key: exports.IN_HOUSE_MERCHANTS_SETTING,
                value,
                updatedById,
                description: 'User ids of the company’s own merchant accounts ("YallahSell Merchants"). Their orders are hidden from the normal Orders queue and shown under Cold Orders.',
            },
        });
        await this.cache.del(exports.IN_HOUSE_MERCHANTS_CACHE_KEY);
        this.logger.log(`In-house merchants set to [${value.join(',')}] by user ${updatedById}`);
        return ids;
    }
    static parse(text) {
        const tokens = text
            .split(/[\s,;]+/)
            .map((t) => t.trim())
            .filter(Boolean);
        const out = new Set();
        for (const t of tokens) {
            if (!/^\d{1,15}$/.test(t) || /^0+$/.test(t)) {
                throw app_exception_1.AppException.validation(`"${t}" is not a user id. Use numbers separated by commas, e.g. 5212,5921,5485`, { field: 'ids' });
            }
            out.add(BigInt(t).toString());
        }
        if (out.size > MAX_IDS) {
            throw app_exception_1.AppException.validation(`At most ${MAX_IDS} accounts.`, {
                field: 'ids',
            });
        }
        return [...out].map((s) => BigInt(s)).sort((a, b) => (a < b ? -1 : 1));
    }
    static fromJson(value) {
        if (!Array.isArray(value))
            return [];
        return value
            .map((v) => String(v))
            .filter((s) => /^\d{1,15}$/.test(s));
    }
};
exports.InHouseMerchantsService = InHouseMerchantsService;
exports.InHouseMerchantsService = InHouseMerchantsService = InHouseMerchantsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        cache_service_1.CacheService])
], InHouseMerchantsService);
//# sourceMappingURL=in-house-merchants.service.js.map