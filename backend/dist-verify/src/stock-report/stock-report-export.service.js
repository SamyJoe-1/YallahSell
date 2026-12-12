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
var StockReportExportService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.StockReportExportService = void 0;
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:fs/promises");
const node_path_1 = require("node:path");
const cache_service_1 = require("../cache/cache.service");
const app_exception_1 = require("../common/errors/app.exception");
const pdf_document_service_1 = require("../export/pdf-document.service");
const stock_report_service_1 = require("./stock-report.service");
const stock_report_models_1 = require("./stock-report.models");
const PDF_ROW_CAP = 5000;
const PAGE = 200;
let StockReportExportService = class StockReportExportService {
    static { StockReportExportService_1 = this; }
    stock;
    pdf;
    cache;
    logger = new common_1.Logger(StockReportExportService_1.name);
    static NS = 'stkexp';
    static TTL_SEC = 1800;
    dir = (0, node_path_1.join)(process.cwd(), 'storage', 'exports');
    local = new Map();
    constructor(stock, pdf, cache) {
        this.stock = stock;
        this.pdf = pdf;
        this.cache = cache;
    }
    key(id) {
        return `${StockReportExportService_1.NS}:job:${id}`;
    }
    async putState(state) {
        this.local.set(state.id, { state, at: Date.now() });
        await this.cache.set(this.key(state.id), state, StockReportExportService_1.TTL_SEC);
    }
    async getState(id) {
        const hit = await this.cache.get(this.key(id));
        if (hit)
            return hit;
        const local = this.local.get(id);
        if (!local)
            return null;
        if (Date.now() - local.at > StockReportExportService_1.TTL_SEC * 1000) {
            this.local.delete(id);
            return null;
        }
        return local.state;
    }
    async start(ownerId, filter, table, format, staff = false) {
        const id = (0, node_crypto_1.randomUUID)();
        const tbl = table === stock_report_models_1.StockExportTable.MOVEMENTS
            ? 'movements'
            : table === stock_report_models_1.StockExportTable.SKUS
                ? 'skus'
                : 'full';
        const scope = filter.countryIds && filter.countryIds.length
            ? filter.countryIds.slice(0, 4).join('-')
            : 'all';
        const filename = `Stock_${tbl}_${filter.from}_${filter.to}_${scope}.pdf`;
        const windowLabel = `${filter.from} → ${filter.to}`;
        if (format !== stock_report_models_1.StockExportFormat.PDF) {
            throw app_exception_1.AppException.validation('Only PDF is generated server-side.');
        }
        try {
            const sections = table === stock_report_models_1.StockExportTable.MOVEMENTS
                ? await this.movementSections(filter)
                : table === stock_report_models_1.StockExportTable.SKUS
                    ? await this.skuSections(filter, staff)
                    : [
                        ...(await this.movementSections(filter)),
                        ...(await this.skuSections(filter, staff)).map((s) => ({
                            ...s,
                            pageBreakBefore: true,
                        })),
                    ];
            const buf = await this.pdf.render({
                title: `YallahSell — Stock Management (${tbl})`,
                meta: this.metaLines(filter, table),
                sections,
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
            this.logger.error(`stock export ${id} failed: ${e instanceof Error ? e.stack : String(e)}`);
            const state = {
                id,
                ownerId: String(ownerId),
                status: 'failed',
                filename,
                windowLabel,
                error: 'The PDF could not be generated. Please try again.',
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
    metaLines(filter, table) {
        return [
            `Table: ${table === stock_report_models_1.StockExportTable.MOVEMENTS
                ? 'Stock movements'
                : table === stock_report_models_1.StockExportTable.SKUS
                    ? 'SKU roster'
                    : 'Stock movements + SKU roster'}  ·  window: ${filter.from} to ${filter.to}`,
            `Filters: ${[
                filter.countryIds?.length
                    ? `countries ${filter.countryIds.join(', ')}`
                    : null,
                filter.merchantId ? `merchant #${filter.merchantId}` : null,
                filter.productId ? `product #${filter.productId}` : null,
                filter.skuIds?.length ? `${filter.skuIds.length} SKUs` : null,
                filter.orderIds?.length
                    ? `orders ${filter.orderIds.join(', ')}`
                    : null,
                filter.saleType ? `type ${filter.saleType}` : null,
                `stock level ${filter.stockLevel}`,
            ]
                .filter(Boolean)
                .join('  ·  ') || 'none'}`,
            `Generated: ${new Date().toISOString().replace('T', ' ').slice(0, 19)} UTC`,
        ];
    }
    async movementSections(filter) {
        const rows = [];
        let page = 1;
        let capped = false;
        let unitsIn = 0;
        let unitsOut = 0;
        let withBy = false;
        for (; (page - 1) * PAGE < PDF_ROW_CAP; page++) {
            const q = new stock_report_models_1.StockMovementQueryArgs();
            q.page = page;
            q.pageSize = PAGE;
            q.sortField = stock_report_models_1.StockMoveSortField.AT;
            q.sortDir = stock_report_models_1.StockSortDir.DESC;
            const res = await this.stock.movements(filter, q);
            capped = res.capped;
            unitsIn = res.unitsIn;
            unitsOut = res.unitsOut;
            for (const r of res.rows) {
                rows.push([
                    fmtDate(r.at),
                    r.skuCode + (r.variety ? ` (${r.variety})` : ''),
                    r.productTitle,
                    r.ownership === stock_report_models_1.StockOwnership.MERCHANT
                        ? `Merchant${r.ownerName ? ` — ${r.ownerName}` : ''}`
                        : 'Marketplace',
                    r.byName ?? '—',
                    r.orderId ? `#${r.orderId}` : '—',
                    r.statusAtMove,
                    r.qty > 0 ? `+${r.qty}` : String(r.qty),
                    r.stockAfter,
                ]);
                if (r.byName)
                    withBy = true;
            }
            if (res.rows.length < PAGE || page * PAGE >= res.total)
                break;
        }
        const columns = [
            { header: 'Date', width: 'auto' },
            { header: 'SKU', width: '*' },
            { header: 'Product', width: '*' },
            { header: 'Ownership', width: 'auto' },
            { header: 'By', width: 'auto' },
            { header: 'Order', width: 'auto' },
            { header: 'Status at move', width: 'auto' },
            { header: 'Qty', align: 'right' },
            { header: 'Stock after', align: 'right' },
        ];
        if (!withBy) {
            columns.splice(4, 1);
            for (const r of rows)
                r.splice(4, 1);
        }
        return [
            {
                heading: 'Stock movements',
                note: `Units in: ${unitsIn}  ·  units out: ${unitsOut}  ·  ${rows.length} rows` +
                    (capped
                        ? '  ·  SKU set was capped — narrow the filter for the full set'
                        : ''),
                columns,
                rows,
            },
        ];
    }
    async skuSections(filter, staff) {
        const rows = [];
        let page = 1;
        let tiles = { totalSkus: 0, outOfStock: 0, lowStock: 0 };
        for (; (page - 1) * PAGE < PDF_ROW_CAP; page++) {
            const q = new stock_report_models_1.StockSkuQueryArgs();
            q.page = page;
            q.pageSize = PAGE;
            q.sortField = stock_report_models_1.StockSkuSortField.STOCK;
            q.sortDir = stock_report_models_1.StockSortDir.ASC;
            const res = await this.stock.skus(filter, q, staff);
            tiles = {
                totalSkus: res.totalSkus,
                outOfStock: res.outOfStock,
                lowStock: res.lowStock,
            };
            for (const r of res.rows) {
                rows.push([
                    r.skuCode + (r.variety ? ` (${r.variety})` : ''),
                    r.productTitle,
                    r.countryCode,
                    r.ownership === stock_report_models_1.StockOwnership.MERCHANT
                        ? `Merchant${r.ownerName ? ` — ${r.ownerName}` : ''}`
                        : 'Marketplace',
                    ...(staff ? [r.accountLabel ?? '—'] : []),
                    r.stock,
                    r.virtualStock,
                    r.band,
                ]);
            }
            if (res.rows.length < PAGE || page * PAGE >= res.total)
                break;
        }
        return [
            {
                heading: 'SKU roster',
                note: `SKUs: ${tiles.totalSkus}  ·  out of stock: ${tiles.outOfStock}  ·  low (1–20): ${tiles.lowStock}  ·  ${rows.length} rows`,
                columns: [
                    { header: 'SKU', width: '*' },
                    { header: 'Product', width: '*' },
                    { header: 'Country', width: 'auto' },
                    { header: 'Ownership', width: 'auto' },
                    ...(staff ? [{ header: 'Account', width: 'auto' }] : []),
                    { header: 'Stock', align: 'right' },
                    { header: 'Displayed', align: 'right' },
                    { header: 'Band', width: 'auto' },
                ],
                rows,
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
            downloadUrl: s.status === 'ready' ? `/stock-report/exports/${s.id}` : undefined,
            error: s.error,
            windowLabel: s.windowLabel,
        };
    }
};
exports.StockReportExportService = StockReportExportService;
exports.StockReportExportService = StockReportExportService = StockReportExportService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [stock_report_service_1.StockReportService,
        pdf_document_service_1.PdfDocumentService,
        cache_service_1.CacheService])
], StockReportExportService);
function fmtDate(d) {
    return new Date(d).toISOString().replace('T', ' ').slice(0, 16);
}
//# sourceMappingURL=stock-report-export.service.js.map