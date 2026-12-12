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
var WalletStatementService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.WalletStatementService = void 0;
exports.statementFilter = statementFilter;
exports.describe = describe;
exports.usd = usd;
exports.money = money;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const app_exception_1 = require("../common/errors/app.exception");
const admin_args_1 = require("../admin/admin.args");
const admin_util_1 = require("../admin/admin.util");
const admin_export_service_1 = require("../admin/admin.export.service");
const pdf_document_service_1 = require("../export/pdf-document.service");
const wallet_models_1 = require("./wallet.models");
const D = generated_1.Prisma.Decimal;
const ZERO = new D(0);
let WalletStatementService = class WalletStatementService {
    static { WalletStatementService_1 = this; }
    db;
    jobs;
    pdf;
    logger = new common_1.Logger(WalletStatementService_1.name);
    static CHUNK = 2_000;
    static MAX_LINES = 25_000;
    constructor(db, jobs, pdf) {
        this.db = db;
        this.jobs = jobs;
        this.pdf = pdf;
    }
    async start(viewer, args) {
        let userId = viewer.id;
        if (args.userId) {
            let want;
            try {
                want = BigInt(args.userId);
            }
            catch {
                throw app_exception_1.AppException.validation('Bad user id.');
            }
            if (viewer.canViewAll)
                userId = want;
            else if (viewer.agencyIds?.some((i) => i === want))
                userId = want;
        }
        const window = (0, admin_util_1.resolveDateWindow)(args.datePreset ?? admin_args_1.DatePreset.all, args.dateFrom ?? undefined, args.dateTo ?? undefined);
        const stamp = new Date().toISOString().slice(0, 10);
        return this.jobs.startCustom({
            ownerId: viewer.id,
            filename: `wallet-statement-${userId}-${stamp}.pdf`,
            windowLabel: (0, admin_util_1.describeWindow)(window),
            ext: 'pdf',
        }, (progress) => this.build(userId, window, viewer.id, progress, statementFilter(args)));
    }
    async build(userId, window, generatedBy, progress, filter = null) {
        const data = await this.compute(userId, window, progress, filter);
        const [owner, by] = await Promise.all([
            this.userLabel(userId),
            this.userLabel(generatedBy),
        ]);
        const loc = data.local;
        const L = loc?.currency ?? 'USD';
        const inL = (v) => `${money(v)} ${L}`;
        const cur = (v) => usd(v);
        const pair = (lv, uv) => (loc && lv ? `${inL(lv)}  (${usd(uv)})` : usd(uv));
        const period = (0, admin_util_1.describeWindow)(window).replace(' → ', ' to ');
        const summary = [
            {
                label: `Opening balance${data.periodStart ? ` (${dateTime(data.periodStart)})` : ''}`,
                value: data.opening == null ? 'n/a' : pair(loc?.opening, data.opening),
                strong: true,
            },
            {
                label: `${data.filtered ? 'Filtered credits' : 'Credits'} (${data.creditCount} movements)`,
                value: pair(loc?.credits, data.credits),
            },
            {
                label: `${data.filtered ? 'Filtered debits' : 'Debits'} (${data.debitCount} movements)`,
                value: pair(loc?.debits, data.debits),
            },
            {
                label: data.filtered ? 'Net of the listed movements' : 'Net movement',
                value: pair(loc?.credits.add(loc.debits), data.credits.add(data.debits)),
            },
            {
                label: `Closing balance${data.periodEnd ? ` (${dateTime(data.periodEnd)})` : ''}`,
                value: data.closing == null ? 'n/a' : pair(loc?.closing, data.closing),
                strong: true,
            },
            {
                label: 'Check: opening + net movement = closing',
                value: data.filtered
                    ? 'n/a (filtered: only some movements are listed)'
                    : data.opening == null
                        ? 'n/a (period before records begin)'
                        : data.reconciled
                            ? 'Reconciled'
                            : 'MISMATCH — contact support',
            },
        ];
        const notes = [];
        if (data.recordsStart) {
            notes.push(`Records for this wallet begin ${dateTime(data.recordsStart)}` +
                (data.broughtForward != null
                    ? ` with a balance brought forward of ${cur(data.broughtForward)}` +
                        (data.broughtForwardNote?.includes('converted at')
                            ? ` — ${data.broughtForwardNote.replace('Balance brought forward ', '').replace(/^\(|\)$/g, '')}.`
                            : '.')
                    : '.'));
        }
        else {
            notes.push('This wallet has no balance movements yet.');
        }
        if (data.filtered) {
            notes.push('Opening and closing are the wallet’s full balances; the filters above narrow the listed movements only.');
        }
        if (data.truncated) {
            notes.push(`This period has ${data.lineCount.toLocaleString('en-US')} movements; the first ` +
                `${WalletStatementService_1.MAX_LINES.toLocaleString('en-US')} are listed. The summary above covers ALL of them. ` +
                'Narrow the period to list the rest.');
        }
        return this.pdf.render({
            title: 'Wallet Statement',
            meta: [
                `Merchant: ${owner}`,
                `Period: ${period}`,
                ...(filter && filter.labels.length > 0
                    ? [`Filters: ${filter.labels.join(' · ')}`]
                    : []),
                loc
                    ? `Currency: ${L} — every movement in this period is in ${L}. The USD figure (the wallet's ledger currency) is shown beside each one.`
                    : 'Currency: USD (the wallet’s ledger currency). Local amounts are shown per line for reference.',
                `Generated: ${dateTime(new Date())} by ${by}`,
            ],
            summary,
            summaryNote: notes.join(' '),
            runningHeader: `Wallet Statement · ${owner} · ${period}`,
            sections: [
                {
                    heading: 'Movements',
                    note: 'Debits reduce the available balance; credits increase it. Balance is the available balance after each movement.',
                    zebra: true,
                    columns: [
                        { header: 'Date', width: 62 },
                        { header: 'Description', width: '*' },
                        { header: 'Order', width: 38, align: 'right' },
                        { header: `Debit (${L})`, width: 58, align: 'right' },
                        { header: `Credit (${L})`, width: 58, align: 'right' },
                        { header: `Balance (${L})`, width: 68, align: 'right' },
                        { header: loc ? 'USD' : 'Local amount', width: 56, align: 'right' },
                    ],
                    rows: data.lines.map((l) => loc
                        ? [
                            dateTime(l.createdAt),
                            describe(l),
                            l.orderId != null ? String(l.orderId) : '',
                            l.deltaBase.isNegative()
                                ? inL((l.deltaSrc ?? ZERO).abs())
                                : '',
                            l.deltaBase.isNegative() ? '' : inL(l.deltaSrc ?? ZERO),
                            inL(l.balanceAfterSrc ?? ZERO),
                            usd(l.deltaBase),
                        ]
                        : [
                            dateTime(l.createdAt),
                            describe(l),
                            l.orderId != null ? String(l.orderId) : '',
                            l.deltaBase.isNegative() ? usd(l.deltaBase.abs()) : '',
                            l.deltaBase.isNegative() ? '' : usd(l.deltaBase),
                            usd(l.balanceAfterBase),
                            l.deltaSrc != null &&
                                l.currencyCode &&
                                l.currencyCode !== 'USD'
                                ? `${money(l.deltaSrc)} ${l.currencyCode}`
                                : '',
                        ]),
                    footerRow: loc
                        ? [
                            '',
                            data.filtered ? 'Totals of listed movements' : 'Period totals',
                            '',
                            inL(loc.debits.abs()),
                            inL(loc.credits),
                            data.closing == null ? '' : inL(loc.closing),
                            usd(data.credits.add(data.debits)),
                        ]
                        : [
                            '',
                            data.filtered ? 'Totals of listed movements' : 'Period totals',
                            '',
                            usd(data.debits.abs()),
                            usd(data.credits),
                            data.closing == null ? '' : usd(data.closing),
                            '',
                        ],
                },
            ],
        });
    }
    async compute(userId, window, progress = async () => { }, filter = null) {
        const inWindow = {
            userId,
            ...(window.gte || window.lt
                ? {
                    createdAt: {
                        ...(window.gte ? { gte: window.gte } : {}),
                        ...(window.lt ? { lt: window.lt } : {}),
                    },
                }
                : {}),
        };
        const filtered = !!filter &&
            (Object.keys(filter.where).length > 0 || filter.countryIds.length > 0);
        const movements = {
            ...inWindow,
            AND: [{ event: { not: 'opening' } }, ...(filter ? [filter.where] : [])],
        };
        const byCountry = !!filter && filter.countryIds.length > 0;
        const [first, prior, last, credit, debit, lineCount] = await Promise.all([
            this.db.walletJournal.findFirst({
                where: { userId },
                orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            }),
            window.gte
                ? this.db.walletJournal.findFirst({
                    where: { userId, createdAt: { lt: window.gte } },
                    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                })
                : Promise.resolve(null),
            this.db.walletJournal.findFirst({
                where: {
                    userId,
                    ...(window.lt ? { createdAt: { lt: window.lt } } : {}),
                },
                orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            }),
            this.db.walletJournal.aggregate({
                where: { ...movements, deltaBase: { gt: 0 } },
                _sum: { deltaBase: true, deltaSrc: true },
                _count: { _all: true },
            }),
            this.db.walletJournal.aggregate({
                where: { ...movements, deltaBase: { lt: 0 } },
                _sum: { deltaBase: true, deltaSrc: true },
                _count: { _all: true },
            }),
            this.db.walletJournal.count({ where: movements }),
        ]);
        const broughtForward = first?.event === 'opening' ? first.balanceAfterBase : null;
        const beforeRecords = first?.event === 'opening' && !last;
        let opening;
        if (beforeRecords) {
            opening = null;
        }
        else if (prior) {
            opening = prior.balanceAfterBase;
        }
        else if (!first) {
            opening = ZERO;
        }
        else if (first.event === 'opening') {
            opening = first.balanceAfterBase;
        }
        else {
            opening = ZERO;
        }
        const closing = beforeRecords ? null : (last?.balanceAfterBase ?? ZERO);
        const credits = credit._sum.deltaBase ?? ZERO;
        const debits = debit._sum.deltaBase ?? ZERO;
        const reconciled = filtered
            ? true
            : opening == null || closing == null
                ? lineCount === 0
                : opening.add(credits).add(debits).sub(closing).abs().lt(0.005);
        if (!reconciled) {
            this.logger.error(`wallet statement for user ${userId} does not reconcile: opening=${String(opening)} credits=${credits.toString()} debits=${debits.toString()} closing=${String(closing)}`);
        }
        let localCur = null;
        let localOpening = ZERO;
        const L = last?.currencyCode ?? null;
        if (!beforeRecords &&
            last &&
            L &&
            L !== 'USD' &&
            last.balanceAfterSrc != null) {
            const basis = prior ?? (first?.event === 'opening' ? first : null);
            const basisOk = !basis ||
                (basis.balanceAfterSrc != null &&
                    (basis.currencyCode === L || basis.balanceAfterSrc.isZero()));
            const broken = basisOk
                ? await this.db.walletJournal.count({
                    where: {
                        ...inWindow,
                        OR: [
                            { currencyCode: { not: L } },
                            { currencyCode: null },
                            { balanceAfterSrc: null },
                        ],
                    },
                })
                : 1;
            if (broken === 0) {
                localCur = L;
                localOpening = basis?.balanceAfterSrc ?? ZERO;
            }
        }
        let credits2 = credits;
        let debits2 = debits;
        let creditsSrc = credit._sum.deltaSrc ?? ZERO;
        let debitsSrc = debit._sum.deltaSrc ?? ZERO;
        let creditCount = credit._count._all;
        let debitCount = debit._count._all;
        let matched = lineCount;
        if (byCountry) {
            credits2 = ZERO;
            debits2 = ZERO;
            creditsSrc = ZERO;
            debitsSrc = ZERO;
            creditCount = 0;
            debitCount = 0;
            matched = 0;
        }
        const cap = WalletStatementService_1.MAX_LINES;
        const total = byCountry ? lineCount : Math.min(lineCount, cap);
        const lines = [];
        let scanned = 0;
        let after = null;
        await progress(0, total);
        for (;;) {
            if (!byCountry && lines.length >= total)
                break;
            const page = await this.db.walletJournal.findMany({
                where: {
                    ...movements,
                    ...(after
                        ? {
                            OR: [
                                { createdAt: { gt: after.createdAt } },
                                { createdAt: after.createdAt, id: { gt: after.id } },
                            ],
                        }
                        : {}),
                },
                orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
                take: byCountry
                    ? WalletStatementService_1.CHUNK
                    : Math.min(WalletStatementService_1.CHUNK, total - lines.length),
            });
            if (page.length === 0)
                break;
            scanned += page.length;
            const tail = page[page.length - 1];
            after = { createdAt: tail.createdAt, id: tail.id };
            let keep = page;
            if (byCountry) {
                const ids = [
                    ...new Set(page.map((l) => l.orderId).filter((x) => x != null)),
                ];
                const inCountry = ids.length
                    ? new Set((await this.db.order.findMany({
                        where: {
                            id: { in: ids },
                            countryId: { in: filter.countryIds },
                        },
                        select: { id: true },
                    })).map((o) => o.id.toString()))
                    : new Set();
                keep = page.filter((l) => l.orderId != null && inCountry.has(l.orderId.toString()));
                for (const l of keep) {
                    matched += 1;
                    if (l.deltaBase.isNegative()) {
                        debits2 = debits2.add(l.deltaBase);
                        debitsSrc = debitsSrc.add(l.deltaSrc ?? ZERO);
                        debitCount += 1;
                    }
                    else {
                        credits2 = credits2.add(l.deltaBase);
                        creditsSrc = creditsSrc.add(l.deltaSrc ?? ZERO);
                        creditCount += 1;
                    }
                }
            }
            for (const l of keep) {
                if (lines.length < cap)
                    lines.push(l);
            }
            await progress(byCountry ? scanned : lines.length, total);
        }
        return {
            filtered,
            opening,
            closing,
            credits: credits2,
            debits: debits2,
            creditCount,
            debitCount,
            lineCount: matched,
            lines,
            truncated: matched > lines.length,
            reconciled,
            recordsStart: first?.createdAt ?? null,
            broughtForward,
            periodStart: window.gte ?? null,
            periodEnd: window.lt ? new Date(window.lt.getTime() - 1) : null,
            local: localCur
                ? {
                    currency: localCur,
                    opening: localOpening,
                    closing: last?.balanceAfterSrc ?? ZERO,
                    credits: creditsSrc,
                    debits: debitsSrc,
                }
                : null,
            broughtForwardNote: first?.event === 'opening' ? first.note : null,
        };
    }
    async userLabel(id) {
        const u = await this.db.users.findUnique({
            where: { id },
            select: { id: true, username: true },
        });
        return u ? `#${u.id} ${u.username}` : `#${id}`;
    }
};
exports.WalletStatementService = WalletStatementService;
exports.WalletStatementService = WalletStatementService = WalletStatementService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        admin_export_service_1.AdminExportService,
        pdf_document_service_1.PdfDocumentService])
], WalletStatementService);
function statementFilter(args) {
    const and = [];
    const labels = [];
    const ref = (args.orderRef ?? args.search)?.trim();
    if (ref) {
        and.push({ orderId: /^\d{1,15}$/.test(ref) ? BigInt(ref) : BigInt(0) });
        labels.push(`Order #${ref}`);
    }
    if (args.orderIds?.length) {
        const ids = args.orderIds
            .map((x) => x.trim())
            .filter((x) => /^\d{1,15}$/.test(x))
            .map((x) => BigInt(x));
        and.push({ orderId: { in: ids.length ? ids : [BigInt(0)] } });
        labels.push(`Orders ${args.orderIds.join(', ')}`);
    }
    if (args.kind) {
        const events = {
            [wallet_models_1.WalletTxnKindGql.order]: [
                'order_settled',
                'order_reversed',
                'order_refunded',
                'status_change',
            ],
            [wallet_models_1.WalletTxnKindGql.payout]: ['withdrawal', 'invoice_payment'],
            [wallet_models_1.WalletTxnKindGql.adjustment]: ['reset', 'adjustment'],
            [wallet_models_1.WalletTxnKindGql.store_fee]: ['store_fee'],
            [wallet_models_1.WalletTxnKindGql.agency_fee]: ['order_settled', 'order_reversed'],
        };
        and.push({ event: { in: events[args.kind] ?? [] } });
        labels.push(`Kind: ${args.kind}`);
    }
    if (args.status) {
        if (args.status !== wallet_models_1.WalletTxnStatusGql.approved) {
            and.push({ id: BigInt(0) });
        }
        labels.push(`Status: ${args.status}`);
    }
    const amount = {};
    if (args.minAmount)
        amount.gte = new generated_1.Prisma.Decimal(args.minAmount);
    if (args.maxAmount)
        amount.lte = new generated_1.Prisma.Decimal(args.maxAmount);
    if (args.docType === wallet_models_1.WalletDocTypeGql.payout)
        amount.gt = new generated_1.Prisma.Decimal(0);
    if (args.docType === wallet_models_1.WalletDocTypeGql.invoice)
        amount.lt = new generated_1.Prisma.Decimal(0);
    if (Object.keys(amount).length > 0)
        and.push({ deltaBase: amount });
    if (args.docType)
        labels.push(`Type: ${args.docType}`);
    if (args.minAmount || args.maxAmount) {
        labels.push(`Amount ${args.minAmount ?? '…'} to ${args.maxAmount ?? '…'} USD`);
    }
    if (args.currencyCode) {
        and.push({ currencyCode: args.currencyCode.toUpperCase() });
        labels.push(`Currency: ${args.currencyCode.toUpperCase()}`);
    }
    const countryIds = args.countryIds ?? [];
    if (countryIds.length)
        labels.push(`Countries: ${countryIds.length} selected`);
    return { where: and.length ? { AND: and } : {}, countryIds, labels };
}
function describe(l) {
    const order = l.orderId != null ? `order #${l.orderId}` : 'order';
    switch (l.event) {
        case 'order_settled':
            return `Settlement of ${order}`;
        case 'order_reversed':
            return `Reversal of ${order} (reset)`;
        case 'order_refunded':
            return `Refunded ${order}`;
        case 'status_change':
            return `Status of ${order}: ${l.note ?? 'changed'}`;
        case 'store_fee':
            return l.note ?? 'Store fee';
        case 'withdrawal':
            return 'Withdrawn Request';
        case 'invoice_payment':
            return 'Invoice Payment';
        case 'reset':
            return 'Wallet reset';
        case 'opening':
            return 'Balance brought forward';
        default:
            return l.note ?? 'Adjustment';
    }
}
function usd(v) {
    return v.isNegative() ? `-$${money(v.abs())}` : `$${money(v)}`;
}
function money(v) {
    const n = Number(v.toFixed(2));
    return n.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });
}
function dateTime(d) {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
//# sourceMappingURL=wallet-statement.service.js.map