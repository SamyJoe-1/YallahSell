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
exports.BulkActionsController = void 0;
const common_1 = require("@nestjs/common");
const http_auth_guard_1 = require("../auth/guards/http-auth.guard");
const authz_service_1 = require("../authz/authz.service");
const app_exception_1 = require("../common/errors/app.exception");
const order_sheet_service_1 = require("../orders/order-sheet.service");
const bulk_actions_constants_1 = require("./bulk-actions.constants");
let BulkActionsController = class BulkActionsController {
    sheets;
    authz;
    constructor(sheets, authz) {
        this.sheets = sheets;
        this.authz = authz;
    }
    async parse(req, name, action) {
        if (!action || !bulk_actions_constants_1.BULK_ACTIONS.includes(action)) {
            throw app_exception_1.AppException.validation('Unknown bulk action.');
        }
        if (!(await this.authz.hasAll(req.user.id, [bulk_actions_constants_1.BULK_GATE_PERMISSION, bulk_actions_constants_1.BULK_PERMISSION[action]]))) {
            throw app_exception_1.AppException.forbidden('You do not have permission for this bulk action.');
        }
        const body = req.body;
        if (!Buffer.isBuffer(body) || body.length === 0) {
            throw app_exception_1.AppException.validation('No file was received.');
        }
        const lower = (name ?? '').toLowerCase();
        if (!/\.(xlsx|xlsm|csv)$/.test(lower)) {
            throw app_exception_1.AppException.validation('Upload an .xlsx or .csv file.');
        }
        return this.sheets.parse(body, lower.endsWith('.csv') ? 'csv' : 'xlsx');
    }
};
exports.BulkActionsController = BulkActionsController;
__decorate([
    (0, common_1.Post)('parse'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Query)('name')),
    __param(2, (0, common_1.Query)('action')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", Promise)
], BulkActionsController.prototype, "parse", null);
exports.BulkActionsController = BulkActionsController = __decorate([
    (0, common_1.Controller)('products/bulk'),
    (0, common_1.UseGuards)(http_auth_guard_1.HttpAuthGuard),
    __metadata("design:paramtypes", [order_sheet_service_1.OrderSheetService,
        authz_service_1.AuthzService])
], BulkActionsController);
//# sourceMappingURL=bulk-actions.controller.js.map