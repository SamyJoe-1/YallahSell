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
var FinanceService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.FinanceService = void 0;
const common_1 = require("@nestjs/common");
const generated_1 = require("../prisma/catalog/generated");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
const orders_cache_1 = require("../orders/orders.cache");
const order_prefix_1 = require("../orders/order-prefix");
const activity_service_1 = require("../activity/activity.service");
const app_exception_1 = require("../common/errors/app.exception");
const fee_options_1 = require("./fee-options");
const finance_models_1 = require("./finance.models");
let FinanceService = class FinanceService {
    static { FinanceService_1 = this; }
    db;
    cache;
    activity;
    static logger = new common_1.Logger(FinanceService_1.name);
    static KEY = 'finance:pfees:all:v5';
    static TTL_SEC = 2_592_000;
    constructor(db, cache, activity) {
        this.db = db;
        this.cache = cache;
        this.activity = activity;
    }
    async all() {
        return this.cache.getOrLoad(FinanceService_1.KEY, FinanceService_1.TTL_SEC, () => this.load());
    }
    async list(filter) {
        const all = await this.all();
        const rows = filter?.includeAgency ? all : all.filter((r) => !r.agencyId);
        if (!filter)
            return rows;
        const needle = filter.search?.trim().toLowerCase();
        return rows.filter((r) => (filter.countryId == null || r.countryId === filter.countryId) &&
            (filter.operation == null || r.operation === filter.operation) &&
            (!filter.operations?.length ||
                filter.operations.includes(r.operation)) &&
            (filter.public == null || r.public === filter.public) &&
            (!needle ||
                r.name.toLowerCase().includes(needle) ||
                r.countryName.toLowerCase().includes(needle)));
    }
    async listForAgency(agencyId) {
        const want = agencyId.toString();
        return (await this.all())
            .filter((r) => r.agencyId === want)
            .map((r) => {
            const lines = r.lines.filter((l) => Number(l.amount) > 0);
            return { ...r, lines, lineCount: lines.length };
        });
    }
    async byId(id) {
        const row = (await this.all()).find((r) => Number(r.id) === id);
        if (!row)
            throw app_exception_1.AppException.notFound('That fee profile no longer exists.');
        return row;
    }
    async load() {
        const rows = await this.db.profileFee.findMany({
            orderBy: [{ countryId: 'asc' }, { public: 'desc' }, { name: 'asc' }],
            include: {
                country: {
                    select: {
                        nameEn: true,
                        code: true,
                        flagSvg: true,
                        currencyCode: true,
                    },
                },
            },
        });
        const agencyIds = [...new Set(rows.flatMap((r) => (r.agencyId ? [r.agencyId] : [])))];
        const agencyUsers = agencyIds.length
            ? await this.db.users.findMany({
                where: { id: { in: agencyIds } },
                select: { id: true, username: true },
            })
            : [];
        const agencyLabel = new Map(agencyUsers.map((u) => [u.id.toString(), u.username ? `#${u.id} ${u.username}` : `#${u.id}`]));
        return rows.map((r) => ({
            id: String(r.id),
            agencyId: r.agencyId ? String(r.agencyId) : undefined,
            agencyLabel: r.agencyId ? agencyLabel.get(r.agencyId.toString()) : undefined,
            name: r.name,
            countryId: r.countryId,
            countryName: r.country.nameEn,
            countryCode: r.country.code,
            flagSvg: r.country.flagSvg ?? undefined,
            currencyCode: r.country.currencyCode,
            operation: r.operation,
            payment: r.payment,
            deductCost: r.deductCost,
            idPrefix: r.idPrefix,
            idSuffix: r.idSuffix,
            inventory: r.inventory,
            public: r.public,
            callCenterOn: r.callCenterOn,
            logisticOn: r.logisticOn,
            lines: this.readLines(r.details),
            lineCount: this.readLines(r.details).length,
        }));
    }
    readLines(details) {
        if (!details || typeof details !== 'object' || Array.isArray(details)) {
            FinanceService_1.logger.warn('profile_fees.details is not an object; ignoring');
            return [];
        }
        const out = [];
        for (const opt of fee_options_1.FEE_OPTIONS) {
            const group = details[opt.group];
            const amount = group?.[opt.key];
            if (typeof amount !== 'string')
                continue;
            out.push({
                key: opt.key,
                group: opt.group,
                label: opt.label,
                labelKey: opt.labelKey,
                amount,
            });
        }
        return out;
    }
    options() {
        return fee_options_1.FEE_OPTIONS.filter((o) => !o.retired);
    }
    async save(input, actorId) {
        const operation = input.operation;
        const allowed = fee_options_1.GROUPS_FOR_OPERATION[operation];
        const callCenterOnly = operation === finance_models_1.ProfileOperation.call_center;
        const payment = callCenterOnly ? false : (input.payment ?? false);
        const inventory = callCenterOnly ? false : (input.inventory ?? false);
        const deductCost = payment ? (input.deductCost ?? true) : true;
        const idPrefix = (0, order_prefix_1.normalizePrefix)(input.idPrefix);
        if (idPrefix !== null) {
            const problem = (0, order_prefix_1.prefixProblem)(idPrefix);
            if (problem)
                throw app_exception_1.AppException.validation(problem);
        }
        const idSuffix = (0, order_prefix_1.normalizeSuffix)(input.idSuffix);
        if (idSuffix !== null) {
            const problem = (0, order_prefix_1.suffixProblem)(idSuffix);
            if (problem)
                throw app_exception_1.AppException.validation(problem);
        }
        const details = this.buildDetails(input.lines, allowed);
        const country = await this.db.country.findFirst({
            where: { id: input.countryId, deletedAt: null },
            select: { id: true, nameEn: true },
        });
        if (!country) {
            throw app_exception_1.AppException.validation('Pick a country that still exists.');
        }
        const agencyId = input.agencyId ? BigInt(input.agencyId) : null;
        if (agencyId !== null) {
            const ag = await this.db.$queryRaw `SELECT user_id FROM agencies WHERE user_id = ${agencyId} LIMIT 1`;
            if (ag.length === 0)
                throw app_exception_1.AppException.validation('Pick an agency that still exists.');
        }
        const isPublic = agencyId !== null ? false : (input.public ?? true);
        const switchable = operation === finance_models_1.ProfileOperation.dropshipping && !isPublic;
        const callCenterOn = switchable ? (input.callCenterOn ?? true) : true;
        const logisticOn = switchable ? (input.logisticOn ?? true) : true;
        if (!callCenterOn && !logisticOn) {
            throw app_exception_1.AppException.validation('Switch at least one phase on — a profile with neither does nothing.');
        }
        const data = {
            name: input.name.trim(),
            countryId: input.countryId,
            operation,
            payment,
            deductCost,
            idPrefix,
            idSuffix,
            inventory,
            callCenterOn,
            logisticOn,
            public: isPublic,
            details: details,
        };
        const ownerData = agencyId !== null ? { agencyId } : {};
        const id = input.id ? Number(input.id) : null;
        const before = id
            ? await this.db.profileFee.findUnique({ where: { id } })
            : null;
        if (id && !before) {
            throw app_exception_1.AppException.notFound('That fee profile no longer exists.');
        }
        if (before && (before.agencyId ?? null) !== agencyId) {
            throw app_exception_1.AppException.validation('The agency of a profile cannot be changed.');
        }
        let row;
        try {
            row = id
                ? await this.db.profileFee.update({ where: { id }, data })
                : await this.db.profileFee.create({ data: { ...data, ...ownerData } });
        }
        catch (e) {
            if (e instanceof generated_1.Prisma.PrismaClientKnownRequestError &&
                e.code === 'P2002') {
                throw app_exception_1.AppException.conflict(agencyId !== null
                    ? `This agency already has a ${this.operationLabel(operation)} profile for ${country.nameEn}. Edit that one.`
                    : `${country.nameEn} already has a public ${this.operationLabel(operation)} profile. ` +
                        'Edit that one, or make this profile private.');
            }
            throw e;
        }
        await this.invalidate();
        this.activity.record({
            action: before ? 'profile-fee.updated' : 'profile-fee.created',
            entityType: 'profile-fee',
            entityId: row.id,
            entityLabel: data.name,
            summary: `${before ? 'Updated' : 'Created'} fee profile "${data.name}" (${country.nameEn})`,
            actorId,
            diff: this.diff(before, data),
        });
        return String(row.id);
    }
    async remove(id, actorId) {
        const before = await this.db.profileFee.findUnique({ where: { id } });
        if (!before)
            throw app_exception_1.AppException.notFound('That fee profile no longer exists.');
        await this.db.profileFee.delete({ where: { id } });
        await this.invalidate();
        this.activity.record({
            action: 'profile-fee.purged',
            entityType: 'profile-fee',
            entityId: id,
            entityLabel: before.name,
            summary: `Deleted fee profile "${before.name}"`,
            actorId,
            diff: { details: [before.details, null] },
        });
        return true;
    }
    buildDetails(lines, allowed) {
        const details = {};
        const seen = new Set();
        for (const line of lines) {
            const opt = (0, fee_options_1.findFeeOption)(line.key);
            if (!opt) {
                throw app_exception_1.AppException.validation(`Unknown fee "${line.key}".`);
            }
            if (!allowed.includes(opt.group)) {
                throw app_exception_1.AppException.validation(`"${opt.label}" cannot be charged on this kind of profile.`);
            }
            if (seen.has(opt.key)) {
                throw app_exception_1.AppException.validation(`"${opt.label}" is listed twice.`);
            }
            if (!(0, fee_options_1.isValidFeeAmount)(line.amount)) {
                throw app_exception_1.AppException.validation(`"${opt.label}" needs an amount like 12.00 (up to 4 decimals).`);
            }
            seen.add(opt.key);
            (details[opt.group] ??= {})[opt.key] = line.amount;
        }
        for (const g of allowed)
            details[g] ??= {};
        return details;
    }
    operationLabel(op) {
        switch (op) {
            case finance_models_1.ProfileOperation.call_center:
                return 'call center';
            case finance_models_1.ProfileOperation.logistic:
                return 'logistics';
            case finance_models_1.ProfileOperation.dropshipping:
                return 'drop-shipping';
            default:
                return 'full operation';
        }
    }
    async invalidate() {
        await this.cache.del(FinanceService_1.KEY, 'cat:lp:fees');
        await this.cache.bumpVersion(orders_cache_1.ORDER_FIN_NS);
    }
    diff(before, after) {
        if (!before)
            return null;
        const out = {};
        for (const [k, v] of Object.entries(after)) {
            const prev = before[k];
            if (JSON.stringify(prev) !== JSON.stringify(v))
                out[k] = [prev, v];
        }
        return Object.keys(out).length ? out : null;
    }
};
exports.FinanceService = FinanceService;
exports.FinanceService = FinanceService = FinanceService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        activity_service_1.ActivityService])
], FinanceService);
//# sourceMappingURL=finance.service.js.map