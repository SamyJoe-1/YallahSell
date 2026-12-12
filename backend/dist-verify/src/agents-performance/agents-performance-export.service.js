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
var AgentsPerformanceExportService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AgentsPerformanceExportService = void 0;
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:fs/promises");
const node_path_1 = require("node:path");
const cache_service_1 = require("../cache/cache.service");
const app_exception_1 = require("../common/errors/app.exception");
const pdf_document_service_1 = require("../export/pdf-document.service");
const lift_1 = require("../reports/lift");
const agents_performance_service_1 = require("./agents-performance.service");
let AgentsPerformanceExportService = class AgentsPerformanceExportService {
    static { AgentsPerformanceExportService_1 = this; }
    service;
    pdf;
    cache;
    logger = new common_1.Logger(AgentsPerformanceExportService_1.name);
    static NS = 'agpexp';
    static TTL_SEC = 1800;
    dir = (0, node_path_1.join)(process.cwd(), 'storage', 'exports');
    local = new Map();
    constructor(service, pdf, cache) {
        this.service = service;
        this.pdf = pdf;
        this.cache = cache;
    }
    key(id) {
        return `${AgentsPerformanceExportService_1.NS}:job:${id}`;
    }
    async putState(state) {
        this.local.set(state.id, { state, at: Date.now() });
        await this.cache.set(this.key(state.id), state, AgentsPerformanceExportService_1.TTL_SEC);
    }
    async getState(id) {
        const hit = await this.cache.get(this.key(id));
        if (hit)
            return hit;
        const local = this.local.get(id);
        if (!local)
            return null;
        if (Date.now() - local.at > AgentsPerformanceExportService_1.TTL_SEC * 1000) {
            this.local.delete(id);
            return null;
        }
        return local.state;
    }
    async start(ownerId, filter) {
        const id = (0, node_crypto_1.randomUUID)();
        const scope = filter.countryIds && filter.countryIds.length
            ? filter.countryIds.slice(0, 4).join('-')
            : 'all';
        const filename = `Agent-performance_${filter.from}_${filter.to}_${scope}.pdf`;
        const windowLabel = `${filter.from} -> ${filter.to}`;
        try {
            const payload = await this.service.agentsPerformance(filter);
            const buf = await this.pdf.render({
                title: 'YallahSell — Agent performance',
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
            this.logger.error(`agent performance export ${id} failed: ${e instanceof Error ? e.stack : String(e)}`);
            const state = {
                id,
                ownerId: String(ownerId),
                status: 'failed',
                filename,
                windowLabel,
                error: 'The agent performance PDF could not be generated. Please try again.',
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
            'Delivery rate is taken over each agent’s shipped orders (wfd/dip/delivered/returned). Confirm rate excludes duplicated/pending orders and logistic-type orders. No target/quota column — none is recorded in the database.',
            `Generated: ${new Date().toISOString().replace('T', ' ').slice(0, 19)} UTC`,
        ];
    }
    sections(p) {
        const cur = p.displayCurrency;
        const rate = (n) => `${(n * 100).toFixed(1)}%`;
        const s = p.summary;
        return [
            {
                heading: 'Desk summary',
                columns: [
                    { header: 'Metric', width: '*' },
                    { header: 'This window', align: 'right', width: 100 },
                    { header: 'Previous window', align: 'right', width: 100 },
                ],
                rows: [
                    ['Active agents', s.activeAgents, s.activeAgentsPrev],
                    ['Confirm rate', rate(s.confirmRate), rate(s.confirmRatePrev)],
                    ['Delivery rate', rate(s.deliveryRate), rate(s.deliveryRatePrev)],
                    ['Answer rate', rate(s.answerRate), rate(s.answerRatePrev)],
                    [`Revenue (${cur})`, s.revenue, s.revenuePrev],
                ],
            },
            {
                heading: 'Agent scorecard',
                columns: [
                    { header: 'Agent', width: '*' },
                    { header: 'Username', width: 90 },
                    { header: 'Days active', align: 'right' },
                    { header: 'Answered', align: 'right' },
                    { header: 'Answer rate', align: 'right' },
                    { header: 'Confirmed', align: 'right' },
                    { header: 'Conf. denom', align: 'right' },
                    { header: 'Confirm rate', align: 'right' },
                    { header: 'Delivered', align: 'right' },
                    { header: 'Deliv. denom', align: 'right' },
                    { header: 'Deliv. rate', align: 'right' },
                    { header: `Expected Revenue (${cur})`, align: 'right' },
                    { header: 'Exp. lift', align: 'right' },
                    { header: `Sales (${cur})`, align: 'right' },
                ],
                rows: p.byAgent.map((a) => [
                    a.name,
                    a.username,
                    a.daysActive,
                    a.answered,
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
                heading: 'Daily desk performance',
                columns: [
                    { header: 'Date', width: 'auto' },
                    { header: 'Active agents', align: 'right' },
                    { header: 'Answered', align: 'right' },
                    { header: 'Reachable', align: 'right' },
                    { header: 'Answer rate', align: 'right' },
                    { header: 'Confirmed', align: 'right' },
                    { header: 'Conf. denom', align: 'right' },
                    { header: 'Confirm rate', align: 'right' },
                    { header: 'Delivered', align: 'right' },
                    { header: 'Deliv. denom', align: 'right' },
                    { header: 'Deliv. rate', align: 'right' },
                    { header: `Expected Revenue (${cur})`, align: 'right' },
                    { header: 'Exp. lift', align: 'right' },
                    { header: `Sales (${cur})`, align: 'right' },
                ],
                rows: p.byDate.map((d) => [
                    d.date,
                    d.activeAgents,
                    d.answered,
                    d.answered + d.noAnswer,
                    rate(d.answerRate),
                    d.confirmed,
                    d.confirmDenom,
                    rate(d.confirmRate),
                    d.delivered,
                    d.deliveryDenom,
                    rate(d.deliveryRate),
                    d.expectedRevenue,
                    (0, lift_1.liftLabel)(d.expectedLift, d.expectedRevenue),
                    d.sales,
                ]),
            },
            {
                heading: 'Agent by day',
                note: `${p.detail.length} rows.`,
                columns: [
                    { header: 'Date', width: 'auto' },
                    { header: 'Agent', width: '*' },
                    { header: 'Answered', align: 'right' },
                    { header: 'Reachable', align: 'right' },
                    { header: 'Answer rate', align: 'right' },
                    { header: 'Confirmed', align: 'right' },
                    { header: 'Conf. denom', align: 'right' },
                    { header: 'Confirm rate', align: 'right' },
                    { header: 'Delivered', align: 'right' },
                    { header: 'Deliv. denom', align: 'right' },
                    { header: 'Deliv. rate', align: 'right' },
                    { header: `Expected Revenue (${cur})`, align: 'right' },
                    { header: 'Exp. lift', align: 'right' },
                    { header: `Sales (${cur})`, align: 'right' },
                ],
                rows: p.detail.map((r) => [
                    r.date,
                    r.name,
                    r.answered,
                    r.answered + r.noAnswer,
                    rate(r.answerRate),
                    r.confirmed,
                    r.confirmDenom,
                    rate(r.confirmRate),
                    r.delivered,
                    r.deliveryDenom,
                    rate(r.deliveryRate),
                    r.expectedRevenue,
                    (0, lift_1.liftLabel)(r.expectedLift, r.expectedRevenue),
                    r.sales,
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
            downloadUrl: s.status === 'ready' ? `/agents-performance/exports/${s.id}` : undefined,
            error: s.error,
            windowLabel: s.windowLabel,
        };
    }
};
exports.AgentsPerformanceExportService = AgentsPerformanceExportService;
exports.AgentsPerformanceExportService = AgentsPerformanceExportService = AgentsPerformanceExportService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [agents_performance_service_1.AgentsPerformanceService,
        pdf_document_service_1.PdfDocumentService,
        cache_service_1.CacheService])
], AgentsPerformanceExportService);
//# sourceMappingURL=agents-performance-export.service.js.map