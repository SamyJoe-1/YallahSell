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
var ReportsExportService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.ReportsExportService = void 0;
const lift_1 = require("./lift");
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:fs/promises");
const node_path_1 = require("node:path");
const cache_service_1 = require("../cache/cache.service");
const app_exception_1 = require("../common/errors/app.exception");
const pdf_document_service_1 = require("../export/pdf-document.service");
const reports_service_1 = require("./reports.service");
let ReportsExportService = class ReportsExportService {
    static { ReportsExportService_1 = this; }
    reports;
    pdf;
    cache;
    logger = new common_1.Logger(ReportsExportService_1.name);
    static NS = 'rptexp';
    static TTL_SEC = 1800;
    dir = (0, node_path_1.join)(process.cwd(), 'storage', 'exports');
    local = new Map();
    constructor(reports, pdf, cache) {
        this.reports = reports;
        this.pdf = pdf;
        this.cache = cache;
    }
    key(id) {
        return `${ReportsExportService_1.NS}:job:${id}`;
    }
    async putState(state) {
        this.local.set(state.id, { state, at: Date.now() });
        await this.cache.set(this.key(state.id), state, ReportsExportService_1.TTL_SEC);
    }
    async getState(id) {
        const hit = await this.cache.get(this.key(id));
        if (hit)
            return hit;
        const local = this.local.get(id);
        if (!local)
            return null;
        if (Date.now() - local.at > ReportsExportService_1.TTL_SEC * 1000) {
            this.local.delete(id);
            return null;
        }
        return local.state;
    }
    async start(ownerId, filter) {
        const id = (0, node_crypto_1.randomUUID)();
        const stamp = new Date().toISOString().slice(0, 10);
        const scope = filter.countryIds && filter.countryIds.length
            ? filter.countryIds.slice(0, 4).join('-')
            : 'all';
        const filename = `Analytics_${filter.from}_${filter.to}_${scope}.pdf`;
        const windowLabel = `${filter.from} → ${filter.to}`;
        try {
            const payload = await this.reports.report(filter);
            const buf = await this.pdf.render({
                title: 'YallahSell — Analytics',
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
            this.logger.error(`report export ${id} failed: ${e instanceof Error ? e.stack : String(e)}`);
            const state = {
                id,
                ownerId: String(ownerId),
                status: 'failed',
                filename,
                windowLabel,
                error: 'The report PDF could not be generated. Please try again.',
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
            `Generated: ${new Date().toISOString().replace('T', ' ').slice(0, 19)} UTC`,
        ];
    }
    sections(p) {
        const cur = p.displayCurrency;
        const rate = (n) => `${(n * 100).toFixed(1)}%`;
        return [
            {
                heading: 'Summary',
                columns: [
                    { header: 'Metric', width: '*' },
                    { header: 'This window', align: 'right', width: 90 },
                    { header: 'Previous window', align: 'right', width: 90 },
                ],
                rows: [
                    [`Revenue (${cur})`, p.summary.revenue, p.summary.revenuePrev],
                    ['Orders', p.summary.orders, p.summary.ordersPrev],
                    ['Delivered', p.summary.delivered, p.summary.deliveredPrev],
                    [
                        `Margin profit (${cur})`,
                        p.summary.marginProfit,
                        p.summary.marginProfitPrev,
                    ],
                ],
            },
            {
                heading: 'Trend by bucket',
                note: 'Every bucket in the window. Orders = all; Confirmed = reached confirmation; Delivered = currently delivered; Up-sell / Cross-sell = orders carrying at least one such line (yes/no per order) and their share of the bucket.',
                columns: [
                    { header: 'Bucket', width: 'auto' },
                    { header: 'Orders', align: 'right' },
                    { header: 'Confirmed', align: 'right' },
                    { header: 'Delivered', align: 'right' },
                    { header: `Revenue (${cur})`, align: 'right' },
                    { header: `Margin (${cur})`, align: 'right' },
                    { header: 'Processing', align: 'right' },
                    { header: 'In transit', align: 'right' },
                    { header: 'Returned', align: 'right' },
                    { header: 'Cancelled', align: 'right' },
                    { header: 'Up-sell', align: 'right' },
                    { header: 'Up %', align: 'right' },
                    { header: 'Cross-sell', align: 'right' },
                    { header: 'Cross %', align: 'right' },
                ],
                rows: p.trend.map((b) => [
                    b.label,
                    b.orders,
                    b.confirmed,
                    b.delivered,
                    b.revenue,
                    b.marginProfit,
                    b.mixProcessing,
                    b.mixInTransit,
                    b.mixReturned,
                    b.mixCancelled,
                    b.upsellOrders,
                    rate(b.orders > 0 ? b.upsellOrders / b.orders : 0),
                    b.crossSellOrders,
                    rate(b.orders > 0 ? b.crossSellOrders / b.orders : 0),
                ]),
            },
            {
                heading: 'Revenue by market',
                columns: [
                    { header: 'Market', width: '*' },
                    { header: 'Code', width: 'auto' },
                    { header: 'Currency', width: 'auto' },
                    { header: 'Revenue (local)', align: 'right' },
                    { header: 'Revenue (USD)', align: 'right' },
                ],
                rows: p.revenueByMarket.map((r) => [
                    r.name,
                    r.code,
                    `${r.currencySymbol} (${r.currency})`,
                    r.revenueLocal,
                    r.revenueBase,
                ]),
            },
            {
                heading: 'Market performance',
                note: 'Delivery rate = delivered ÷ (confirmed + WFD + DIP + delivered + returned); RTO rate = returned ÷ same. Ordered by revenue.',
                columns: [
                    { header: 'Market', width: '*' },
                    { header: 'Orders', align: 'right' },
                    { header: 'Delivered', align: 'right' },
                    { header: 'Deliv. rate', align: 'right' },
                    { header: 'RTO rate', align: 'right' },
                    { header: `Margin (${cur})`, align: 'right' },
                    { header: `Revenue (${cur})`, align: 'right' },
                    { header: 'Lift', align: 'right' },
                ],
                rows: p.marketPerformance.map((r) => [
                    `${r.name} (${r.code})`,
                    r.orders,
                    r.delivered,
                    rate(r.deliveryRate),
                    rate(r.rtoRate),
                    r.marginProfit,
                    r.revenue,
                    (0, lift_1.liftLabel)(r.revenueLift, r.revenue),
                ]),
            },
            {
                heading: 'Top products',
                note: 'Ordered by number of orders containing the product.',
                columns: [
                    { header: 'Product', width: '*' },
                    { header: 'Id', width: 'auto' },
                    { header: 'Orders', align: 'right' },
                    { header: 'Delivered', align: 'right' },
                    { header: 'Deliv. rate', align: 'right' },
                    { header: `Revenue (${cur})`, align: 'right' },
                    { header: 'Lift', align: 'right' },
                    { header: `Margin (${cur})`, align: 'right' },
                ],
                rows: p.topProducts.map((r) => [
                    r.name,
                    r.productId,
                    r.orders,
                    r.delivered,
                    rate(r.deliveryRate),
                    r.revenue,
                    (0, lift_1.liftLabel)(r.revenueLift, r.revenue),
                    r.marginProfit,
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
            downloadUrl: s.status === 'ready' ? `/reports/exports/${s.id}` : undefined,
            error: s.error,
            windowLabel: s.windowLabel,
        };
    }
};
exports.ReportsExportService = ReportsExportService;
exports.ReportsExportService = ReportsExportService = ReportsExportService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [reports_service_1.ReportsService,
        pdf_document_service_1.PdfDocumentService,
        cache_service_1.CacheService])
], ReportsExportService);
//# sourceMappingURL=report-export.service.js.map