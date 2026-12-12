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
exports.AffiliateService = void 0;
const common_1 = require("@nestjs/common");
const generated_1 = require("../prisma/catalog/generated");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../prisma/prisma.service");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const activity_service_1 = require("../activity/activity.service");
const app_exception_1 = require("../common/errors/app.exception");
const CODE_RE = /^[A-Za-z0-9]{3,32}$/;
const DUPLICATE_KEY = 'P2002';
let AffiliateService = class AffiliateService {
    main;
    catalog;
    activity;
    constructor(main, catalog, activity) {
        this.main = main;
        this.catalog = catalog;
        this.activity = activity;
    }
    async profile(userId) {
        await this.assertUser(userId);
        const [codeRow, referredCount, countries, rates] = await Promise.all([
            this.main.referralCode.findFirst({
                where: { ownerUserId: userId },
                select: { code: true },
            }),
            this.main.user.count({
                where: { referredBy: userId, deletedAt: null },
            }),
            this.catalog.country.findMany({
                where: { active: true },
                select: { id: true, code: true, nameEn: true, currencyCode: true },
                orderBy: { nameEn: 'asc' },
            }),
            this.catalog.affiliateCommissionRate.findMany({
                where: { affiliateUserId: userId },
                select: {
                    countryId: true,
                    amount: true,
                    upsellAmount: true,
                    crossAmount: true,
                },
            }),
        ]);
        const byCountry = new Map(rates.map((r) => [r.countryId, r]));
        return {
            userId: userId.toString(),
            code: codeRow?.code ?? null,
            referredCount,
            rates: countries.map((c) => ({
                countryId: c.id,
                countryCode: c.code,
                countryName: c.nameEn,
                currencyCode: c.currencyCode,
                amount: byCountry.get(c.id)?.amount?.toFixed(2) ?? null,
                upsellAmount: byCountry.get(c.id)?.upsellAmount?.toFixed(2) ?? null,
                crossAmount: byCountry.get(c.id)?.crossAmount?.toFixed(2) ?? null,
            })),
        };
    }
    async generateCode(userId, rawCode, actorId) {
        const code = rawCode.trim();
        if (!CODE_RE.test(code)) {
            throw app_exception_1.AppException.validation('The code must be 3–32 letters or digits — no spaces or symbols.', { field: 'code' });
        }
        await this.assertUser(userId);
        try {
            await this.main.$transaction(async (tx) => {
                await tx.$queryRaw `SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
                const existing = await tx.referralCode.findFirst({
                    where: { ownerUserId: userId },
                    select: { id: true },
                });
                if (existing) {
                    await tx.referralCode.update({
                        where: { id: existing.id },
                        data: { code },
                    });
                }
                else {
                    await tx.referralCode.create({ data: { code, ownerUserId: userId } });
                }
            });
        }
        catch (e) {
            if (e instanceof client_1.Prisma.PrismaClientKnownRequestError &&
                e.code === DUPLICATE_KEY) {
                throw app_exception_1.AppException.conflict('That code is already taken.', {
                    field: 'code',
                });
            }
            throw e;
        }
        this.activity.record({
            action: 'affiliate.code_set',
            entityType: 'user',
            entityId: userId,
            summary: `Referral code set to "${code}" for user #${userId}`,
            diff: { code: [null, code] },
            actorId,
        });
        return code;
    }
    async setRates(userId, rates, actorId) {
        await this.assertUser(userId);
        const seen = new Set();
        for (const r of rates) {
            if (seen.has(r.countryId)) {
                throw app_exception_1.AppException.validation('A country appears twice.');
            }
            seen.add(r.countryId);
        }
        const known = await this.catalog.country.findMany({
            where: { id: { in: [...seen] } },
            select: { id: true },
        });
        if (known.length !== seen.size) {
            throw app_exception_1.AppException.validation('Unknown country.');
        }
        await this.catalog.$transaction(async (tx) => {
            for (const r of rates) {
                const pos = (v) => {
                    const d = v ? new generated_1.Prisma.Decimal(v) : null;
                    return d && d.gt(0) ? d : null;
                };
                const amount = pos(r.amount);
                const upsellAmount = pos(r.upsellAmount);
                const crossAmount = pos(r.crossAmount);
                if (!amount && !upsellAmount && !crossAmount) {
                    await tx.affiliateCommissionRate.deleteMany({
                        where: { affiliateUserId: userId, countryId: r.countryId },
                    });
                }
                else {
                    await tx.affiliateCommissionRate.upsert({
                        where: {
                            affiliateUserId_countryId: {
                                affiliateUserId: userId,
                                countryId: r.countryId,
                            },
                        },
                        create: {
                            affiliateUserId: userId,
                            countryId: r.countryId,
                            amount,
                            upsellAmount,
                            crossAmount,
                            updatedBy: actorId,
                        },
                        update: { amount, upsellAmount, crossAmount, updatedBy: actorId },
                    });
                }
            }
        });
        this.activity.record({
            action: 'affiliate.rates_set',
            entityType: 'user',
            entityId: userId,
            summary: `Affiliate commission rates updated for user #${userId} (${rates.length} countries)`,
            diff: { countries: [null, rates.length] },
            actorId,
        });
        return rates.length;
    }
    async assertUser(userId) {
        const u = await this.main.user.findFirst({
            where: { id: userId, deletedAt: null },
            select: { id: true },
        });
        if (!u)
            throw app_exception_1.AppException.notFound('That user no longer exists.');
    }
};
exports.AffiliateService = AffiliateService;
exports.AffiliateService = AffiliateService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        catalog_prisma_service_1.CatalogPrismaService,
        activity_service_1.ActivityService])
], AffiliateService);
//# sourceMappingURL=affiliate.service.js.map