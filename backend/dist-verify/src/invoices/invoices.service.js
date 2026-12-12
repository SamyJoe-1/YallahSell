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
var InvoicesService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.InvoicesService = void 0;
const world_countries_1 = require("./world-countries");
const bank_fields_1 = require("./bank-fields");
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const cache_service_1 = require("../cache/cache.service");
const authz_service_1 = require("../authz/authz.service");
const app_exception_1 = require("../common/errors/app.exception");
const merchant_ref_1 = require("../common/merchant-ref");
const admin_util_1 = require("../admin/admin.util");
const admin_args_1 = require("../admin/admin.args");
const invoices_cache_1 = require("./invoices.cache");
const stamped_1 = require("../cache/stamped");
const invoices_models_1 = require("./invoices.models");
const D = generated_1.Prisma.Decimal;
const ZERO = new D(0);
let InvoicesService = class InvoicesService {
    static { InvoicesService_1 = this; }
    db;
    cache;
    authz;
    static LIST_TTL = 6 * 60 * 60;
    static NS = invoices_cache_1.INVOICES_LIST_NS;
    constructor(db, cache, authz) {
        this.db = db;
        this.cache = cache;
        this.authz = authz;
    }
    async resolveCurrencies(userIds) {
        const out = new Map();
        if (userIds.length === 0)
            return out;
        const groups = await this.db.walletTxn.groupBy({
            by: ['userId', 'currencyCode'],
            where: { userId: { in: userIds }, status: 'approved' },
            _sum: { grossBase: true, grossSrc: true },
        });
        const perUser = new Map();
        for (const g of groups) {
            if (!g.currencyCode)
                continue;
            const key = g.userId.toString();
            let bucket = perUser.get(key);
            if (!bucket)
                perUser.set(key, (bucket = []));
            bucket.push({
                code: g.currencyCode,
                base: g._sum.grossBase ?? ZERO,
                src: g._sum.grossSrc ?? ZERO,
            });
        }
        for (const id of userIds) {
            const rows = perUser.get(id.toString()) ?? [];
            if (rows.length !== 1) {
                out.set(id.toString(), { currency: 'USD', blendedRate: new D(1) });
                continue;
            }
            const only = rows[0];
            const rate = only.base.isZero() || only.src.isZero()
                ? new D(1)
                : only.src.div(only.base).abs();
            out.set(id.toString(), { currency: only.code, blendedRate: rate });
        }
        return out;
    }
    async merchantInvoices(args, viewerId, agency) {
        const canViewPii = await this.authz.hasAll(viewerId, ['users.viewPii']);
        const search = args.search?.trim() ?? '';
        const sig = [
            agency ? agency.token : 'all',
            canViewPii ? 'pii' : 'nopii',
            args.page,
            args.perPage,
            args.dir,
            search,
        ].join('|');
        const page = await (0, stamped_1.getOrLoadStamped)(this.cache, `inv:list3:${sig}`, InvoicesService_1.LIST_TTL, (0, stamped_1.nsStamp)(this.cache, [InvoicesService_1.NS, 'admincount']), async () => {
            const where = {
                withdrawnBase: { not: 0 },
                ...(agency ? { userId: { in: agency.ids } } : {}),
            };
            if (search && /^\d+$/.test(search)) {
                const want = BigInt(search);
                where.userId =
                    agency && !agency.ids.some((i) => i === want) ? { in: [] } : want;
            }
            const total = await this.db.walletRollup.count({ where });
            const { skip, take, info } = (0, admin_util_1.paginate)(args, total);
            const rollups = await this.db.walletRollup.findMany({
                where,
                orderBy: [
                    { withdrawnBase: args.dir === admin_args_1.SortDir.asc ? 'asc' : 'desc' },
                ],
                skip,
                take,
            });
            const ids = rollups.map((r) => r.userId);
            const [labels, banks, openReqs, currencies] = await Promise.all([
                this.labelsFor(ids, canViewPii),
                this.primaryBanksFor(ids),
                this.db.walletInvoicePayment.findMany({
                    where: { userId: { in: ids }, status: 'pending' },
                }),
                this.resolveCurrencies(ids),
            ]);
            const openByUser = new Map(openReqs.map((p) => [p.userId.toString(), p]));
            const decidedLabels = await this.labelsFor(openReqs
                .map((p) => p.decidedBy)
                .filter((x) => x != null), canViewPii);
            const rows = rollups.map((r) => {
                const uid = r.userId.toString();
                const cur = currencies.get(uid) ?? {
                    currency: 'USD',
                    blendedRate: new D(1),
                };
                const direction = r.withdrawnBase.isNegative()
                    ? invoices_models_1.InvoiceDirectionGql.invoice
                    : invoices_models_1.InvoiceDirectionGql.withdrawal;
                const magnitudeBase = r.withdrawnBase.abs();
                const magnitudeSrc = cur.currency === 'USD'
                    ? magnitudeBase
                    : magnitudeBase.mul(cur.blendedRate);
                const bank = banks.get(uid) ?? null;
                const open = openByUser.get(uid) ?? null;
                return {
                    userId: uid,
                    userLabel: labels.get(uid) ?? null,
                    direction,
                    bankAccountId: bank ? bank.id.toString() : null,
                    bankLabel: bank
                        ? (0, bank_fields_1.bankLabel)(bank.bankName, bank.fields)
                        : null,
                    amountSrc: magnitudeSrc.toFixed(2),
                    currencyCode: cur.currency,
                    amountBase: magnitudeBase.toFixed(2),
                    balanceBase: r.withdrawnBase.toFixed(2),
                    openRequest: open
                        ? this.toPaymentRow(open, null, decidedLabels.get(open.decidedBy?.toString() ?? '') ?? null)
                        : null,
                };
            });
            return { rows, pageInfo: info };
        });
        return {
            ...page,
            rows: page.rows.map((r) => ({
                ...r,
                openRequest: r.openRequest
                    ? {
                        ...r.openRequest,
                        createdAt: new Date(r.openRequest.createdAt),
                        decidedAt: r.openRequest.decidedAt
                            ? new Date(r.openRequest.decidedAt)
                            : null,
                    }
                    : null,
            })),
        };
    }
    async myInvoice(userId) {
        return this.myStanding(userId, invoices_models_1.InvoiceDirectionGql.invoice);
    }
    async myWithdrawable(userId) {
        return this.myStanding(userId, invoices_models_1.InvoiceDirectionGql.withdrawal);
    }
    async myStanding(userId, want) {
        const rollup = await this.db.walletRollup.findUnique({ where: { userId } });
        const balance = rollup?.withdrawnBase ?? ZERO;
        const have = balance.isNegative()
            ? invoices_models_1.InvoiceDirectionGql.invoice
            : invoices_models_1.InvoiceDirectionGql.withdrawal;
        if (balance.isZero() || have !== want)
            return null;
        const [currencies, open] = await Promise.all([
            this.resolveCurrencies([userId]),
            this.db.walletInvoicePayment.findFirst({
                where: { userId, status: 'pending' },
            }),
        ]);
        const cur = currencies.get(userId.toString()) ?? {
            currency: 'USD',
            blendedRate: new D(1),
        };
        const magnitudeBase = balance.abs();
        const magnitudeSrc = cur.currency === 'USD'
            ? magnitudeBase
            : magnitudeBase.mul(cur.blendedRate);
        return {
            direction: want,
            amountSrc: magnitudeSrc.toFixed(2),
            currencyCode: cur.currency,
            amountBase: magnitudeBase.toFixed(2),
            blendedRate: cur.currency === 'USD' ? '1' : cur.blendedRate.toString(),
            openRequest: open ? this.toPaymentRow(open, null, null) : null,
        };
    }
    async paymentHistory(args, viewer) {
        const where = {};
        if (!viewer.canViewAll) {
            where.userId = viewer.id;
        }
        else if (args.userId && /^\d+$/.test(args.userId)) {
            where.userId = BigInt(args.userId);
        }
        if (args.status)
            where.status = args.status;
        if (args.direction)
            where.direction = args.direction;
        const total = await this.db.walletInvoicePayment.count({ where });
        const { skip, take, info } = (0, admin_util_1.paginate)(args, total);
        const rows = await this.db.walletInvoicePayment.findMany({
            where,
            orderBy: [
                { createdAt: args.dir === admin_args_1.SortDir.asc ? 'asc' : 'desc' },
                { id: 'desc' },
            ],
            skip,
            take,
        });
        const canViewPii = viewer.canViewAll &&
            (await this.authz.hasAll(viewer.id, ['users.viewPii']));
        const idSet = new Set();
        for (const r of rows) {
            idSet.add(r.userId);
            if (r.decidedBy)
                idSet.add(r.decidedBy);
        }
        const labels = await this.labelsFor([...idSet], canViewPii);
        return {
            rows: rows.map((r) => this.toPaymentRow(r, viewer.canViewAll ? (labels.get(r.userId.toString()) ?? null) : null, r.decidedBy ? (labels.get(r.decidedBy.toString()) ?? null) : null)),
            pageInfo: info,
        };
    }
    async bankAccounts(args, viewer) {
        const where = { deletedAt: null };
        const inSet = (id) => viewer.agencyIds?.some((i) => i === id) ?? false;
        if (viewer.canManageAll) {
            if (args.userId && /^\d+$/.test(args.userId))
                where.userId = BigInt(args.userId);
        }
        else if (viewer.agencyIds) {
            const want = args.userId && /^\d+$/.test(args.userId) ? BigInt(args.userId) : null;
            where.userId = want !== null ? (inSet(want) ? want : { in: [] }) : { in: viewer.agencyIds };
        }
        else {
            where.userId = viewer.id;
        }
        const search = args.search?.trim();
        if (search) {
            if (/^\d+$/.test(search)) {
                const want = BigInt(search);
                if (viewer.canManageAll)
                    where.userId = want;
                else if (viewer.agencyIds)
                    where.userId = inSet(want) ? want : { in: [] };
            }
            else
                where.bankName = { contains: search };
        }
        const total = await this.db.merchantBankAccount.count({ where });
        const { skip, take, info } = (0, admin_util_1.paginate)(args, total);
        const rows = await this.db.merchantBankAccount.findMany({
            where,
            orderBy: [{ isPrimary: 'desc' }, { id: 'desc' }],
            skip,
            take,
        });
        const canViewPii = viewer.canManageAll &&
            (await this.authz.hasAll(viewer.id, ['users.viewPii']));
        const showOwner = viewer.canManageAll || !!viewer.agencyIds;
        const labels = await this.labelsFor(rows.map((r) => r.userId), canViewPii);
        return {
            rows: rows.map((r) => this.toBankRow(r, showOwner ? (labels.get(r.userId.toString()) ?? null) : null)),
            pageInfo: info,
        };
    }
    async bankAccountOptions(forUserId) {
        const rows = await this.db.merchantBankAccount.findMany({
            where: { userId: forUserId, deletedAt: null },
            orderBy: [{ isPrimary: 'desc' }, { id: 'desc' }],
        });
        return rows.map((r) => ({
            id: r.id.toString(),
            label: (0, bank_fields_1.bankLabel)(r.bankName, r.fields),
            isPrimary: r.isPrimary,
        }));
    }
    async invalidateLists() {
        await this.cache.bumpVersion(InvoicesService_1.NS);
    }
    toPaymentRow(r, userLabel, decidedByLabel) {
        return {
            id: r.id.toString(),
            userId: r.userId.toString(),
            userLabel,
            direction: (r.direction ??
                'invoice'),
            bankAccountId: r.bankAccountId?.toString() ?? null,
            bankLabel: r.bankNameSnap
                ? (0, bank_fields_1.bankLabel)(r.bankNameSnap, r.fieldsSnap)
                : null,
            amountSrc: r.amountSrc.toFixed(2),
            currencyCode: r.currencyCode,
            amountBase: r.amountBase.toFixed(2),
            proofUrl: r.proofPath ?? null,
            status: r.status,
            source: r.source,
            note: r.note ?? null,
            decidedByLabel,
            decidedAt: r.decidedAt ?? null,
            createdAt: r.createdAt,
        };
    }
    toBankRow(r, userLabel) {
        return {
            id: r.id.toString(),
            userId: r.userId.toString(),
            userLabel,
            bankName: r.bankName,
            fields: (0, bank_fields_1.bankFields)(r.fields),
            holderName: r.holderName ?? null,
            countryName: (0, world_countries_1.worldCountryName)(r.countryCode),
            countryCode: r.countryCode ?? null,
            isPrimary: r.isPrimary,
            createdAt: r.createdAt,
        };
    }
    async labelsFor(ids, canViewPii) {
        const uniq = [...new Set(ids.map((i) => i.toString()))].map((s) => BigInt(s));
        if (uniq.length === 0)
            return new Map();
        const users = await this.db.users.findMany({
            where: { id: { in: uniq } },
            select: { id: true, username: true },
        });
        return new Map(users.map((u) => [
            u.id.toString(),
            (0, merchant_ref_1.merchantRef)(u.id, u.username, canViewPii),
        ]));
    }
    async primaryBanksFor(ids) {
        if (ids.length === 0)
            return new Map();
        const banks = await this.db.merchantBankAccount.findMany({
            where: { userId: { in: ids }, isPrimary: true, deletedAt: null },
        });
        return new Map(banks.map((b) => [b.userId.toString(), b]));
    }
    async paymentById(id, viewer) {
        const r = await this.db.walletInvoicePayment.findUnique({ where: { id } });
        if (!r)
            throw app_exception_1.AppException.notFound('That payment no longer exists.');
        if (!viewer.canViewAll && r.userId !== viewer.id) {
            throw app_exception_1.AppException.notFound('That payment no longer exists.');
        }
        const canViewPii = viewer.canViewAll &&
            (await this.authz.hasAll(viewer.id, ['users.viewPii']));
        const labels = await this.labelsFor([r.userId, ...(r.decidedBy ? [r.decidedBy] : [])], canViewPii);
        return this.toPaymentRow(r, viewer.canViewAll ? (labels.get(r.userId.toString()) ?? null) : null, r.decidedBy ? (labels.get(r.decidedBy.toString()) ?? null) : null);
    }
};
exports.InvoicesService = InvoicesService;
exports.InvoicesService = InvoicesService = InvoicesService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        authz_service_1.AuthzService])
], InvoicesService);
//# sourceMappingURL=invoices.service.js.map