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
var OrderImportController_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrderImportController = void 0;
const common_1 = require("@nestjs/common");
const http_auth_guard_1 = require("../auth/guards/http-auth.guard");
const authz_service_1 = require("../authz/authz.service");
const app_exception_1 = require("../common/errors/app.exception");
const order_sheet_service_1 = require("./order-sheet.service");
let OrderImportController = OrderImportController_1 = class OrderImportController {
    sheets;
    authz;
    constructor(sheets, authz) {
        this.sheets = sheets;
        this.authz = authz;
    }
    async gate(req, key) {
        if (!(await this.authz.hasAll(req.user.id, [key]))) {
            throw app_exception_1.AppException.forbidden('You do not have permission to import orders');
        }
        return req.user.id;
    }
    async template(req, res) {
        await this.gate(req, 'orders.import');
        const { buf, filename } = await this.sheets.template();
        OrderImportController_1.sendWorkbook(res, buf, filename);
    }
    async parse(req, name) {
        await this.gate(req, 'orders.import');
        const body = req.body;
        if (!Buffer.isBuffer(body) || body.length === 0) {
            throw app_exception_1.AppException.validation('No file was received.');
        }
        const lower = (name ?? '').toLowerCase();
        if (!/\.(xlsx|xlsm|csv)$/.test(lower)) {
            throw app_exception_1.AppException.validation('Upload an .xlsx or .csv file — that is what the template is.');
        }
        return this.sheets.parse(body, lower.endsWith('.csv') ? 'csv' : 'xlsx');
    }
    async report(req, res, body) {
        await this.gate(req, 'orders.import');
        const raw = Array.isArray(body?.rows) ? body.rows : [];
        if (raw.length === 0) {
            throw app_exception_1.AppException.validation('There is nothing to report.');
        }
        if (raw.length > 50_000) {
            throw app_exception_1.AppException.validation('That report is too large to build.');
        }
        const text = (v, max) => typeof v === 'string' ? v.slice(0, max) : v == null ? '' : String(v).slice(0, max);
        const rows = raw.map((r) => ({
            row: Number.isFinite(Number(r.row)) ? Number(r.row) : 0,
            status: text(r.status, 20),
            orderId: text(r.orderId, 40),
            clientName: text(r.clientName, 120),
            phone: text(r.phone, 40),
            products: text(r.products, 300),
            reason: text(r.reason, 40),
            detail: text(r.detail, 500),
        }));
        const built = await this.sheets.report(rows);
        OrderImportController_1.sendWorkbook(res, built.buf, built.filename);
    }
    static sendWorkbook(res, buf, filename) {
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.setHeader('Content-Length', String(buf.length));
        res.setHeader('Cache-Control', 'no-store');
        res.end(buf);
    }
};
exports.OrderImportController = OrderImportController;
__decorate([
    (0, common_1.Get)('template'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], OrderImportController.prototype, "template", null);
__decorate([
    (0, common_1.Post)('parse'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Query)('name')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], OrderImportController.prototype, "parse", null);
__decorate([
    (0, common_1.Post)('report'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Res)()),
    __param(2, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object, Object]),
    __metadata("design:returntype", Promise)
], OrderImportController.prototype, "report", null);
exports.OrderImportController = OrderImportController = OrderImportController_1 = __decorate([
    (0, common_1.Controller)('orders/import'),
    (0, common_1.UseGuards)(http_auth_guard_1.HttpAuthGuard),
    __metadata("design:paramtypes", [order_sheet_service_1.OrderSheetService,
        authz_service_1.AuthzService])
], OrderImportController);
//# sourceMappingURL=order-import.controller.js.map