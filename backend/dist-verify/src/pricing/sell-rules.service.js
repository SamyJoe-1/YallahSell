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
var SellRulesService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.SellRulesService = exports.PRIVATE_RULES_NS = exports.SELL_RULES_KEY = void 0;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const cache_service_1 = require("../cache/cache.service");
const primary_margin_1 = require("./primary-margin");
exports.SELL_RULES_KEY = 'pricing:sellrules:all';
exports.PRIVATE_RULES_NS = 'sellrules-private';
let SellRulesService = class SellRulesService {
    static { SellRulesService_1 = this; }
    db;
    cache;
    static TTL = 30 * 24 * 60 * 60;
    constructor(db, cache) {
        this.db = db;
        this.cache = cache;
    }
    async all() {
        return this.cache.getOrLoad(exports.SELL_RULES_KEY, SellRulesService_1.TTL, () => this.load(0n));
    }
    async forMerchant(merchantKey) {
        if (merchantKey === 0n)
            return this.all();
        const v = await this.cache.version(exports.PRIVATE_RULES_NS);
        return this.cache.getOrLoad(`pricing:sellrules:p${v}:${merchantKey.toString()}`, SellRulesService_1.TTL, () => this.load(merchantKey));
    }
    async agencyOf(merchantKey) {
        if (merchantKey === 0n)
            return null;
        const rows = await this.db.$queryRaw `
      SELECT u.agency_id FROM users u
        JOIN agencies a ON a.user_id = u.agency_id AND a.active = 1
       WHERE u.id = ${merchantKey} AND u.agency_id IS NOT NULL LIMIT 1`;
        return rows.length ? BigInt(rows[0].agency_id) : null;
    }
    async load(merchantKey) {
        {
            const agencyId = await this.agencyOf(merchantKey);
            const [profiles, fees] = await Promise.all([
                this.db.marginProfile.findMany({
                    where: {
                        OR: [
                            { merchantKey, agencyKey: 0n },
                            ...(agencyId !== null ? [{ merchantKey: 0n, agencyKey: agencyId }] : []),
                        ],
                    },
                    select: {
                        countryId: true,
                        agencyKey: true,
                        merchantProfit: true,
                        systemFee: true,
                        autoUplift: true,
                        primaryMargin: true,
                    },
                }),
                this.db.countryFee.findMany({
                    where: { active: true, deletedAt: null },
                    select: { countryId: true, deliveryFee: true, callcenterFee: true },
                }),
            ]);
            const out = {};
            const row = (id) => (out[id] ??= {
                merchantProfit: null,
                systemFee: null,
                autoUplift: null,
                operationFee: null,
                primaryMargin: null,
            });
            profiles.sort((a, b) => (a.agencyKey !== 0n ? 0 : 1) - (b.agencyKey !== 0n ? 0 : 1));
            for (const p of profiles) {
                const r = row(p.countryId);
                r.merchantProfit = p.merchantProfit?.toFixed(2) ?? null;
                r.systemFee = p.systemFee?.toFixed(2) ?? null;
                r.autoUplift = p.autoUplift?.toFixed(2) ?? null;
                r.primaryMargin = p.primaryMargin ?? null;
            }
            for (const f of fees) {
                if (merchantKey !== 0n && !out[f.countryId])
                    continue;
                row(f.countryId).operationFee = f.deliveryFee
                    .plus(f.callcenterFee)
                    .toFixed(2);
            }
            return out;
        }
    }
    async bounds(countryId, traderPrice) {
        const rules = (await this.all())[countryId];
        return SellRulesService_1.derive(rules, traderPrice);
    }
    static derive(rules, traderPrice) {
        if (!rules)
            return { floor: null, autoFill: null };
        const floor = rules.merchantProfit !== null && rules.systemFee !== null
            ? traderPrice
                .add(new generated_1.Prisma.Decimal(rules.merchantProfit))
                .add(new generated_1.Prisma.Decimal(rules.systemFee))
                .toDecimalPlaces(2, generated_1.Prisma.Decimal.ROUND_HALF_UP)
            : null;
        const autoFill = rules.autoUplift !== null
            ? traderPrice
                .add(new generated_1.Prisma.Decimal(rules.autoUplift))
                .toDecimalPlaces(2, generated_1.Prisma.Decimal.ROUND_HALF_UP)
            : null;
        return { floor, autoFill };
    }
    async primaryBounds(countryId, traderPrice) {
        return SellRulesService_1.derivePrimary((await this.all())[countryId], traderPrice);
    }
    static derivePrimary(rules, traderPrice) {
        if (!rules || rules.operationFee == null)
            return { floor: null, auto: null };
        const floor = traderPrice
            .add(new generated_1.Prisma.Decimal(rules.operationFee))
            .toDecimalPlaces(2, generated_1.Prisma.Decimal.ROUND_HALF_UP);
        const auto = (0, primary_margin_1.applyPrimaryMargin)(floor, (0, primary_margin_1.readPrimaryMargin)(rules.primaryMargin), traderPrice);
        return { floor, auto };
    }
    async invalidate() {
        await this.cache.del(exports.SELL_RULES_KEY);
        await this.cache.bumpVersion(exports.PRIVATE_RULES_NS);
        await this.cache.bumpVersion('sellcfg');
    }
};
exports.SellRulesService = SellRulesService;
exports.SellRulesService = SellRulesService = SellRulesService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService])
], SellRulesService);
//# sourceMappingURL=sell-rules.service.js.map