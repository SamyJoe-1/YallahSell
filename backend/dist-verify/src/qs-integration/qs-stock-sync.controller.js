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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.QsStockSyncController = void 0;
const common_1 = require("@nestjs/common");
const http_auth_guard_1 = require("../auth/guards/http-auth.guard");
const authz_service_1 = require("../authz/authz.service");
const app_exception_1 = require("../common/errors/app.exception");
const TAB_ORDER = [
    { name: 'Will update', statuses: ['will_update'] },
    { name: 'Updated', statuses: ['updated'] },
    { name: 'To allocate', statuses: ['will_allocate', 'unallocated'] },
    { name: 'Unchanged', statuses: ['unchanged'] },
    { name: 'Not found on QS', statuses: ['not_found'] },
    { name: 'Failed', statuses: ['qs_error', 'conflict'] },
    { name: 'Skipped', statuses: ['skipped', 'no_account'] },
];
const COLS = [
    { key: 'skuCode', label: 'SKU', type: 'text', width: 24 },
    { key: 'productTitle', label: 'Product', type: 'text', width: 36 },
    { key: 'countryCode', label: 'Country', type: 'text', width: 10 },
    { key: 'accountId', label: 'QS account', type: 'text', width: 12 },
    { key: 'before', label: 'Stock before', type: 'number', width: 14 },
    { key: 'qsQuantity', label: 'QS quantity', type: 'number', width: 14 },
    { key: 'after', label: 'Stock after', type: 'number', width: 14 },
    { key: 'owners', label: 'Owners', type: 'number', width: 10 },
    { key: 'unallocated', label: 'Unallocated', type: 'number', width: 14 },
    { key: 'status', label: 'Result', type: 'text', width: 14 },
    { key: 'message', label: 'Detail', type: 'text', width: 54 },
];
const text = (v, max) => typeof v === 'string' ? v.slice(0, max) : v == null ? '' : String(v).slice(0, max);
const num = (v) => v === null || v === undefined || v === '' || !Number.isFinite(Number(v))
    ? null
    : Number(v);
let QsStockSyncController = class QsStockSyncController {
    authz;
    url = process.env.EXPORT_SERVICE_URL ?? 'http://localhost:4010';
    constructor(authz) {
        this.authz = authz;
    }
    async report(req, res, body) {
        if (!(await this.authz.hasAll(req.user.id, ['stock.sync']))) {
            throw app_exception_1.AppException.forbidden('You do not have permission to sync stock.');
        }
        const raw = Array.isArray(body?.rows) ? body.rows : [];
        if (raw.length === 0)
            throw app_exception_1.AppException.validation('There is nothing to report.');
        if (raw.length > 100_000)
            throw app_exception_1.AppException.validation('That report is too large to build.');
        const rows = raw.map((r) => ({
            skuCode: text(r.skuCode, 120),
            productTitle: text(r.productTitle, 200),
            countryCode: text(r.countryCode, 8),
            accountId: r.accountId == null ? '' : text(r.accountId, 12),
            before: num(r.before),
            qsQuantity: num(r.qsQuantity),
            after: num(r.after),
            owners: num(r.owners),
            unallocated: num(r.unallocated),
            status: text(r.status, 20),
            message: text(r.message, 500),
        }));
        const tabs = TAB_ORDER.map((t) => ({
            name: t.name,
            columns: COLS,
            rows: rows.filter((r) => t.statuses.includes(r.status)),
        }));
        const summary = {
            name: 'Summary',
            columns: [
                { key: 'what', label: 'Result', type: 'text', width: 30 },
                { key: 'count', label: 'SKUs', type: 'number', width: 12 },
            ],
            rows: [
                ...tabs.map((t) => ({ what: t.name, count: t.rows.length })),
                { what: 'Total', count: rows.length },
            ],
        };
        const [first, ...rest] = [summary, ...tabs.filter((t) => t.rows.length > 0)];
        const filename = `qs-stock-sync-${new Date().toISOString().slice(0, 10)}.xlsx`;
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 60_000);
        try {
            const r = await fetch(`${this.url}/export`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    filename,
                    sheetName: first.name,
                    columns: first.columns,
                    rows: first.rows,
                    extraSheets: rest,
                }),
                signal: ctl.signal,
            });
            if (!r.ok)
                throw new Error(`exporter ${r.status}`);
            const buf = Buffer.from(await r.arrayBuffer());
            res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
            res.setHeader('Content-Length', String(buf.length));
            res.setHeader('Cache-Control', 'no-store');
            res.end(buf);
        }
        catch {
            throw app_exception_1.AppException.validation('The spreadsheet service is unavailable. Try again in a moment.');
        }
        finally {
            clearTimeout(timer);
        }
    }
};
exports.QsStockSyncController = QsStockSyncController;
__decorate([
    (0, common_1.Post)('report'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Res)()),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object, Object]),
    __metadata("design:returntype", Promise)
], QsStockSyncController.prototype, "report", null);
exports.QsStockSyncController = QsStockSyncController = __decorate([
    (0, common_1.Controller)('qs-stock-sync'),
    (0, common_1.UseGuards)(http_auth_guard_1.HttpAuthGuard),
    __metadata("design:paramtypes", [authz_service_1.AuthzService])
], QsStockSyncController);
//# sourceMappingURL=qs-stock-sync.controller.js.map