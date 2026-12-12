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
var MarginProfileService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.MarginProfileService = void 0;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const app_exception_1 = require("../common/errors/app.exception");
const activity_service_1 = require("../activity/activity.service");
const sell_rules_service_1 = require("./sell-rules.service");
const primary_margin_1 = require("./primary-margin");
let MarginProfileService = class MarginProfileService {
    static { MarginProfileService_1 = this; }
    db;
    rules;
    activity;
    constructor(db, rules, activity) {
        this.db = db;
        this.rules = rules;
        this.activity = activity;
    }
    static COUNTRY_SELECT = {
        nameEn: true,
        code: true,
        flagSvg: true,
        currencyCode: true,
        currencySymbol: true,
    };
    async list(filter) {
        const [rows, feeMap] = await Promise.all([
            this.db.marginProfile.findMany({
                orderBy: { country: { nameEn: 'asc' } },
                include: { country: { select: MarginProfileService_1.COUNTRY_SELECT } },
            }),
            this.rules.all(),
        ]);
        const needle = filter?.search?.trim().toLowerCase();
        const labels = await this.labels(rows.flatMap((r) => [r.merchantId, r.agencyId]));
        return rows
            .filter((r) => (filter?.countryId == null || r.countryId === filter.countryId) &&
            (!needle || r.country.nameEn.toLowerCase().includes(needle)))
            .map((r) => MarginProfileService_1.toModel(r, feeMap[r.countryId]?.operationFee ?? null, r.merchantId ? labels.get(r.merchantId) : undefined, r.agencyId ? labels.get(r.agencyId) : undefined));
    }
    async listForAgency(agencyId) {
        const [rows, feeMap] = await Promise.all([
            this.db.marginProfile.findMany({
                where: { agencyId },
                orderBy: { country: { nameEn: 'asc' } },
                include: { country: { select: MarginProfileService_1.COUNTRY_SELECT } },
            }),
            this.rules.all(),
        ]);
        return rows.map((r) => MarginProfileService_1.toModel(r, feeMap[r.countryId]?.operationFee ?? null, undefined, undefined));
    }
    async byId(id) {
        const row = await this.db.marginProfile.findUnique({
            where: { id },
            include: { country: { select: MarginProfileService_1.COUNTRY_SELECT } },
        });
        if (!row)
            throw app_exception_1.AppException.notFound('That margin profile no longer exists.');
        const feeMap = await this.rules.all();
        const labels = await this.labels([row.merchantId, row.agencyId]);
        return MarginProfileService_1.toModel(row, feeMap[row.countryId]?.operationFee ?? null, row.merchantId ? labels.get(row.merchantId) : undefined, row.agencyId ? labels.get(row.agencyId) : undefined);
    }
    async labels(ids) {
        const uniq = [...new Set(ids.filter((i) => i !== null))];
        if (uniq.length === 0)
            return new Map();
        const users = await this.db.users.findMany({
            where: { id: { in: uniq } },
            select: { id: true, username: true },
        });
        return new Map(users.map((u) => [u.id, u.username ? `#${u.id} ${u.username}` : `#${u.id}`]));
    }
    static toModel(r, operationFee, merchantLabel, agencyLabel) {
        const mp = r.merchantProfit;
        const sf = r.systemFee;
        const floor = mp !== null && sf !== null ? mp.plus(sf).toFixed(2) : undefined;
        const rule = (0, primary_margin_1.readPrimaryMargin)(r.primaryMargin);
        return {
            id: String(r.id),
            countryId: r.countryId,
            merchantId: r.merchantId ? String(r.merchantId) : undefined,
            merchantLabel,
            agencyId: r.agencyId ? String(r.agencyId) : undefined,
            agencyLabel,
            countryName: r.country.nameEn,
            countryCode: r.country.code,
            flagSvg: r.country.flagSvg ?? undefined,
            currencyCode: r.country.currencyCode,
            currencySymbol: r.country.currencySymbol ?? undefined,
            merchantProfit: mp?.toFixed(2),
            systemFee: sf?.toFixed(2),
            autoUplift: r.autoUplift?.toFixed(2),
            floor,
            primaryMargin: rule ? JSON.stringify(rule) : undefined,
            operationFee: operationFee ?? undefined,
            updatedAt: r.updatedAt.toISOString(),
        };
    }
    static amount(raw, label) {
        if (raw == null || raw.trim() === '')
            return null;
        let d;
        try {
            d = new generated_1.Prisma.Decimal(raw.trim());
        }
        catch {
            throw app_exception_1.AppException.validation(`${label} is not a number.`);
        }
        if (!d.isFinite() || d.isNegative()) {
            throw app_exception_1.AppException.validation(`${label} cannot be negative.`);
        }
        return d.toDecimalPlaces(2, generated_1.Prisma.Decimal.ROUND_HALF_UP);
    }
    static primaryMargin(raw) {
        if (raw === undefined)
            return undefined;
        const s = (raw ?? '').trim();
        if (s === '')
            return generated_1.Prisma.DbNull;
        let parsed;
        try {
            parsed = JSON.parse(s);
        }
        catch {
            throw app_exception_1.AppException.validation('Primary margin is not valid JSON.');
        }
        const rule = (0, primary_margin_1.validatePrimaryMargin)(parsed);
        return rule ?? generated_1.Prisma.DbNull;
    }
    async save(input, actorId) {
        const country = await this.db.country.findFirst({
            where: { id: input.countryId, deletedAt: null },
            select: { id: true, nameEn: true },
        });
        if (!country)
            throw app_exception_1.AppException.validation('Pick a country that still exists.');
        const merchantProfit = MarginProfileService_1.amount(input.merchantProfit, 'Merchant profit');
        const systemFee = MarginProfileService_1.amount(input.systemFee, 'System fee');
        const autoUplift = MarginProfileService_1.amount(input.autoUplift, 'Auto uplift');
        const amounts = { merchantProfit, systemFee, autoUplift };
        const primaryMargin = MarginProfileService_1.primaryMargin(input.primaryMargin);
        const merchantId = input.merchantId ? BigInt(input.merchantId) : null;
        if (merchantId !== null) {
            const m = await this.db.users.findFirst({
                where: { id: merchantId },
                select: { id: true },
            });
            if (!m)
                throw app_exception_1.AppException.validation('Pick a merchant that still exists.');
        }
        const merchantKey = merchantId ?? 0n;
        const agencyId = input.agencyId ? BigInt(input.agencyId) : null;
        if (agencyId !== null) {
            if (merchantId !== null) {
                throw app_exception_1.AppException.validation('A margin profile belongs to a merchant OR an agency, not both.');
            }
            const ag = await this.db.$queryRaw `SELECT user_id FROM agencies WHERE user_id = ${agencyId} LIMIT 1`;
            if (ag.length === 0)
                throw app_exception_1.AppException.validation('Pick an agency that still exists.');
        }
        const agencyKey = agencyId ?? 0n;
        const idKey = {
            countryId_merchantKey_agencyKey: { countryId: input.countryId, merchantKey, agencyKey },
        };
        const before = await this.db.marginProfile.findUnique({ where: idKey });
        const row = await this.db.marginProfile.upsert({
            where: idKey,
            create: {
                countryId: input.countryId,
                merchantId,
                merchantKey,
                agencyId,
                agencyKey,
                ...amounts,
                ...(primaryMargin && primaryMargin !== generated_1.Prisma.DbNull
                    ? { primaryMargin }
                    : {}),
            },
            update: {
                ...amounts,
                ...(primaryMargin !== undefined ? { primaryMargin } : {}),
            },
        });
        await this.rules.invalidate();
        this.activity.record({
            action: before ? 'margin-profile.updated' : 'margin-profile.created',
            entityType: 'margin-profile',
            entityId: row.id,
            entityLabel: country.nameEn,
            summary: `${before ? 'Updated' : 'Created'} ${agencyId ? `agency (#${agencyId})` : merchantId ? `private (merchant #${merchantId})` : 'public'} margin profile for ${country.nameEn}`,
            actorId,
        });
        return String(row.id);
    }
    async remove(id, actorId) {
        const before = await this.db.marginProfile.findUnique({
            where: { id },
            include: { country: { select: { nameEn: true } } },
        });
        if (!before) {
            throw app_exception_1.AppException.notFound('That margin profile no longer exists.');
        }
        await this.db.marginProfile.delete({ where: { id } });
        await this.rules.invalidate();
        this.activity.record({
            action: 'margin-profile.purged',
            entityType: 'margin-profile',
            entityId: id,
            entityLabel: before.country.nameEn,
            summary: `Deleted margin profile for ${before.country.nameEn}` +
                ' — that country now has no margin policy and its add-on lines cannot be auto-priced',
            actorId,
        });
        return true;
    }
};
exports.MarginProfileService = MarginProfileService;
exports.MarginProfileService = MarginProfileService = MarginProfileService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        sell_rules_service_1.SellRulesService,
        activity_service_1.ActivityService])
], MarginProfileService);
//# sourceMappingURL=margin-profile.service.js.map