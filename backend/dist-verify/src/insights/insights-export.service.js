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
var InsightsExportService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.InsightsExportService = void 0;
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:fs/promises");
const node_path_1 = require("node:path");
const cache_service_1 = require("../cache/cache.service");
const app_exception_1 = require("../common/errors/app.exception");
const pdf_document_service_1 = require("../export/pdf-document.service");
const lift_1 = require("../reports/lift");
const insights_service_1 = require("./insights.service");
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
let InsightsExportService = class InsightsExportService {
    static { InsightsExportService_1 = this; }
    insights;
    pdf;
    cache;
    logger = new common_1.Logger(InsightsExportService_1.name);
    static NS = 'insexp';
    static TTL_SEC = 1800;
    dir = (0, node_path_1.join)(process.cwd(), 'storage', 'exports');
    local = new Map();
    constructor(insights, pdf, cache) {
        this.insights = insights;
        this.pdf = pdf;
        this.cache = cache;
    }
    key(id) {
        return `${InsightsExportService_1.NS}:job:${id}`;
    }
    async putState(state) {
        this.local.set(state.id, { state, at: Date.now() });
        await this.cache.set(this.key(state.id), state, InsightsExportService_1.TTL_SEC);
    }
    async getState(id) {
        const hit = await this.cache.get(this.key(id));
        if (hit)
            return hit;
        const local = this.local.get(id);
        if (!local)
            return null;
        if (Date.now() - local.at > InsightsExportService_1.TTL_SEC * 1000) {
            this.local.delete(id);
            return null;
        }
        return local.state;
    }
    async start(ownerId, filter, viewNames = false) {
        const id = (0, node_crypto_1.randomUUID)();
        const scope = filter.countryIds && filter.countryIds.length
            ? filter.countryIds.slice(0, 4).join('-')
            : 'all';
        const filename = `Insights_${filter.from}_${filter.to}_${scope}.pdf`;
        const windowLabel = `${filter.from} -> ${filter.to}`;
        try {
            const payload = await this.insights.insights(filter, viewNames);
            const buf = await this.pdf.render({
                title: 'YallahSell — Insights & performance',
                meta: this.metaLines(filter, payload),
                sections: this.sections(payload),
            });
            await (0, promises_1.mkdir)(this.dir, { recursive: true });
            await (0, promises_1.writeFile)((0, node_path_1.join)(this.dir, `${id}.pdf`), buf);
            const state = {
                id,
                ownerId: String(ownerId),
                status: 'ready',
                filename,
                windowLabel,
            };
            await this.putState(state);
            return this.toModel(state);
        }
        catch (e) {
            this.logger.error(`insights export ${id} failed: ${e instanceof Error ? e.stack : String(e)}`);
            const state = {
                id,
                ownerId: String(ownerId),
                status: 'failed',
                filename,
                windowLabel,
                error: 'The insights PDF could not be generated. Please try again.',
            };
            await this.putState(state);
            return this.toModel(state);
        }
    }
    async job(id, ownerId) {
        const state = await this.getState(id);
        if (!state)
            throw app_exception_1.AppException.notFound('Export job not found or expired.');
        if (state.ownerId !== String(ownerId))
            throw app_exception_1.AppException.forbidden();
        return this.toModel(state);
    }
    async take(id, ownerId) {
        const state = await this.getState(id);
        if (!state)
            throw app_exception_1.AppException.notFound('Export job not found or expired.');
        if (state.ownerId !== String(ownerId))
            throw app_exception_1.AppException.forbidden();
        if (state.status !== 'ready') {
            throw app_exception_1.AppException.validation('Export is not ready.');
        }
        const buf = await (0, promises_1.readFile)((0, node_path_1.join)(this.dir, `${id}.pdf`));
        void (0, promises_1.unlink)((0, node_path_1.join)(this.dir, `${id}.pdf`)).catch(() => undefined);
        return { buf, filename: state.filename };
    }
    metaLines(filter, p) {
        return [
            `Window: ${filter.from} to ${filter.to}  ·  date type: ${filter.dateField}  ·  grain: ${p.grain}`,
            `Markets: ${filter.countryIds && filter.countryIds.length ? filter.countryIds.join(', ') : 'All'}` +
                `${filter.merchantId ? `  ·  merchant #${filter.merchantId}` : ''}` +
                `${filter.productId ? `  ·  product #${filter.productId}` : ''}` +
                `${filter.agentId ? `  ·  agent #${filter.agentId}` : ''}`,
            `Currency: ${p.displayCurrencySymbol} (${p.displayCurrency})${p.converted ? ' (converted from mixed local currencies)' : ''}`,
            'Delivery/return rate: orders that reached wfd/dip/delivered/returned. Confirmation rate: orders except duplicated/pending, excluding logistic-type. Times are UTC.',
            `Generated: ${new Date().toISOString().replace('T', ' ').slice(0, 19)} UTC`,
        ];
    }
    sections(p) {
        const cur = p.displayCurrency;
        const rate = (n) => `${(n * 100).toFixed(1)}%`;
        const s = p.summary;
        const chg = (c, pv) => pv === 0 ? '—' : `${c >= pv ? '+' : ''}${(((c - pv) / Math.abs(pv)) * 100).toFixed(1)}%`;
        return [
            {
                heading: 'Headline',
                columns: [
                    { header: 'Metric', width: '*' },
                    { header: 'Value', align: 'right', width: 90 },
                    { header: 'Previous', align: 'right', width: 80 },
                    { header: 'Change', align: 'right', width: 60 },
                    { header: 'Basis', width: 180 },
                ],
                rows: [
                    s.myProductsCount != null
                        ? ['Products (your product list)', s.myProductsCount, '', '', 'distinct products from your own list']
                        : ['Marketplace products', s.marketplaceProducts, '', '', `of ${s.productsTotal} products on file`],
                    [
                        'Delivery rate',
                        rate(s.deliveryRate),
                        rate(s.deliveryRatePrev),
                        chg(s.deliveryRate, s.deliveryRatePrev),
                        `${s.delivered} delivered of ${s.deliveryDenom} shipped (wfd/dip/delivered/returned)`,
                    ],
                    [
                        'Return rate',
                        rate(s.returnRate),
                        rate(s.returnRatePrev),
                        chg(s.returnRate, s.returnRatePrev),
                        `${s.returned} returned of ${s.deliveryDenom} shipped (wfd/dip/delivered/returned)`,
                    ],
                    [
                        'Contacts logged',
                        s.calls,
                        s.callsPrev,
                        chg(s.calls, s.callsPrev),
                        `phone ${s.callsPhone} · WhatsApp ${s.callsWhatsapp} · email ${s.callsEmail}`,
                    ],
                    [
                        'Confirmation rate',
                        rate(s.confirmationRate),
                        '',
                        '',
                        `reached confirmation ÷ ${s.confirmDenom} eligible (excl. duplicated/pending/logistic)`,
                    ],
                    [
                        'Answer rate',
                        rate(s.answerRate),
                        '',
                        '',
                        `${s.answered} answered / ${s.noAnswer} no answer (sent excluded)`,
                    ],
                    ['Untouched orders', s.pending, '', '', 'still pending — nobody has started'],
                ],
            },
            {
                heading: 'Status breakdown',
                note: 'Every order in the window, folded into the seven groups the operation is steered by.',
                columns: [
                    { header: 'Group', width: '*' },
                    { header: 'Statuses', width: 160 },
                    { header: 'Orders', align: 'right' },
                    { header: 'Share', align: 'right' },
                ],
                rows: p.statusGroups.flatMap((g) => [
                    [g.label, g.statuses.join(', '), g.count, rate(g.share)],
                    ...g.children.map((c) => [
                        `   • ${c.label} (of ${g.label})`,
                        c.statuses.join(', '),
                        c.count,
                        rate(c.share),
                    ]),
                ]),
            },
            {
                heading: 'Outcomes over time',
                columns: [
                    { header: 'Bucket', width: 'auto' },
                    { header: 'Orders', align: 'right' },
                    { header: 'Non-pending', align: 'right' },
                    { header: 'Confirmed', align: 'right' },
                    { header: 'In transit', align: 'right' },
                    { header: 'Delivered', align: 'right' },
                    { header: 'Returned', align: 'right' },
                    { header: 'Deliv. rate', align: 'right' },
                    { header: 'Return rate', align: 'right' },
                ],
                rows: p.trend.map((b) => [
                    b.label,
                    b.orders,
                    b.handled,
                    b.confirmed,
                    b.inTransit,
                    b.delivered,
                    b.returned,
                    rate(b.deliveryDenom > 0 ? b.delivered / b.deliveryDenom : 0),
                    rate(b.deliveryDenom > 0 ? b.returned / b.deliveryDenom : 0),
                ]),
            },
            {
                heading: 'Call-center leaderboard',
                note: 'Leads = orders assigned to the agent; Lift orders = orders with at least one up-sell or cross-sell line (yes/no per order), Up/Cross pcs = pieces sold. Calls exclude `sent` (a one-way message is not a call that went unanswered). Expected revenue is the grand total of confirmed orders (incl. wfd/dip/delivered/returned); Sales is the grand total of delivered orders.',
                columns: [
                    { header: 'Agent', width: '*' },
                    { header: 'Username', width: 90 },
                    { header: 'Leads', align: 'right' },
                    { header: 'Hold', align: 'right' },
                    { header: 'Delayed', align: 'right' },
                    { header: 'Lift orders', align: 'right' },
                    { header: 'Up pcs', align: 'right' },
                    { header: 'Cross pcs', align: 'right' },
                    { header: 'Answered', align: 'right' },
                    { header: 'Calls', align: 'right' },
                    { header: 'Answer rate', align: 'right' },
                    { header: 'Confirmed', align: 'right' },
                    { header: 'Conf. denom', align: 'right' },
                    { header: 'Conf. rate', align: 'right' },
                    { header: 'Delivered', align: 'right' },
                    { header: 'Shipped', align: 'right' },
                    { header: 'Deliv. rate', align: 'right' },
                    { header: `Expected revenue (${cur})`, align: 'right' },
                    { header: 'Exp. lift', align: 'right' },
                    { header: `Sales (${cur})`, align: 'right' },
                ],
                rows: p.agents.map((a) => [
                    a.name,
                    a.username,
                    a.orders,
                    a.hold,
                    a.delayed,
                    `${a.liftOrders} / ${a.orders}`,
                    a.upPcs,
                    a.crossPcs,
                    a.answered,
                    a.calls,
                    rate(a.answerRate),
                    a.confirmed,
                    a.confirmDenom,
                    rate(a.confirmRate),
                    a.delivered,
                    a.deliveryDenom,
                    rate(a.deliveryRate),
                    a.expectedRevenue,
                    (0, lift_1.liftLabel)(a.expectedLift, a.expectedRevenue),
                    a.sales,
                ]),
            },
            {
                heading: 'Merchants leaderboard',
                note: 'Leads = orders created in the window; Hold = pending/processing/no answer. Cancellation and return rates are over leads and shipped orders respectively. Merchant names are masked without the users.viewPii grant.',
                columns: [
                    { header: 'Merchant', width: '*' },
                    { header: 'ID', width: 50 },
                    { header: 'Leads', align: 'right' },
                    { header: 'Hold', align: 'right' },
                    { header: 'Delayed', align: 'right' },
                    { header: 'Lift orders', align: 'right' },
                    { header: 'Up pcs', align: 'right' },
                    { header: 'Cross pcs', align: 'right' },
                    { header: 'Confirmed', align: 'right' },
                    { header: 'Conf. denom', align: 'right' },
                    { header: 'Conf. rate', align: 'right' },
                    { header: 'Cancelled', align: 'right' },
                    { header: 'Canc. rate', align: 'right' },
                    { header: 'Delivered', align: 'right' },
                    { header: 'Shipped', align: 'right' },
                    { header: 'Deliv. rate', align: 'right' },
                    { header: 'Returned', align: 'right' },
                    { header: 'Ret. rate', align: 'right' },
                    { header: `Expected revenue (${cur})`, align: 'right' },
                    { header: 'Exp. lift', align: 'right' },
                    { header: `Sales (${cur})`, align: 'right' },
                ],
                rows: p.merchants.map((m) => [
                    m.name,
                    `#${m.merchantId}`,
                    m.leads,
                    m.hold,
                    m.delayed,
                    `${m.liftOrders} / ${m.leads}`,
                    m.upPcs,
                    m.crossPcs,
                    m.confirmed,
                    m.confirmDenom,
                    rate(m.confirmRate),
                    m.cancelled,
                    rate(m.cancelRate),
                    m.delivered,
                    m.deliveryDenom,
                    rate(m.deliveryRate),
                    m.returned,
                    rate(m.returnRate),
                    m.expectedRevenue,
                    (0, lift_1.liftLabel)(m.expectedLift, m.expectedRevenue),
                    m.sales,
                ]),
            },
            {
                heading: 'Call load by hour and weekday (UTC)',
                note: 'One row per weekday, one column per hour. Blank = no contact logged in that hour.',
                columns: [
                    { header: 'Day', width: 'auto' },
                    ...Array.from({ length: 24 }, (_, h) => ({
                        header: String(h).padStart(2, '0'),
                        align: 'right',
                    })),
                ],
                rows: WEEKDAYS.map((day, wd) => [
                    day,
                    ...Array.from({ length: 24 }, (_, h) => {
                        const cell = p.callLoad.find((c) => c.weekday === wd && c.hour === h);
                        return cell ? cell.calls : '';
                    }),
                ]),
            },
            {
                heading: 'Call load detail (UTC)',
                note: 'The split behind each heat-map cell: answered, no answer and contacted (a one-way message that went through). Only hours that saw a contact.',
                columns: [
                    { header: 'Day', width: 'auto' },
                    { header: 'Hour', width: 'auto' },
                    { header: 'Contacts', align: 'right' },
                    { header: 'Answered', align: 'right' },
                    { header: 'No answer', align: 'right' },
                    { header: 'Contacted', align: 'right' },
                ],
                rows: [...p.callLoad]
                    .sort((a, b) => a.weekday - b.weekday || a.hour - b.hour)
                    .map((c) => [
                    WEEKDAYS[c.weekday] ?? String(c.weekday),
                    `${String(c.hour).padStart(2, '0')}:00`,
                    c.calls,
                    c.answered,
                    c.noAnswer,
                    c.sent,
                ]),
            },
        ];
    }
    toModel(s) {
        return {
            id: s.id,
            status: s.status,
            percent: s.status === 'ready' ? 100 : 0,
            rowsDone: 0,
            rowsTotal: 0,
            filename: s.filename,
            downloadUrl: s.status === 'ready' ? `/insights/exports/${s.id}` : undefined,
            error: s.error,
            windowLabel: s.windowLabel,
        };
    }
};
exports.InsightsExportService = InsightsExportService;
exports.InsightsExportService = InsightsExportService = InsightsExportService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [insights_service_1.InsightsService,
        pdf_document_service_1.PdfDocumentService,
        cache_service_1.CacheService])
], InsightsExportService);
//# sourceMappingURL=insights-export.service.js.map