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
exports.AdminExportController = exports.ExportLinkController = void 0;
const common_1 = require("@nestjs/common");
const http_auth_guard_1 = require("../auth/guards/http-auth.guard");
const admin_export_service_1 = require("./admin.export.service");
let ExportLinkController = class ExportLinkController {
    exports;
    constructor(exports) {
        this.exports = exports;
    }
    async open(token, res) {
        const { buf, filename, contentType } = await this.exports.openLink(token);
        res.setHeader('Content-Type', contentType);
        res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Robots-Tag', 'noindex');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.end(buf);
    }
};
exports.ExportLinkController = ExportLinkController;
__decorate([
    (0, common_1.Get)(':token'),
    __param(0, (0, common_1.Param)('token')),
    __param(1, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], ExportLinkController.prototype, "open", null);
exports.ExportLinkController = ExportLinkController = __decorate([
    (0, common_1.Controller)('exports/link'),
    __metadata("design:paramtypes", [admin_export_service_1.AdminExportService])
], ExportLinkController);
let AdminExportController = class AdminExportController {
    exports;
    constructor(exports) {
        this.exports = exports;
    }
    async download(id, req, res) {
        const { buf, filename, contentType } = await this.exports.take(id, req.user.id);
        res.setHeader('Content-Type', contentType);
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.setHeader('Content-Length', String(buf.length));
        res.setHeader('Cache-Control', 'no-store');
        res.end(buf);
    }
};
exports.AdminExportController = AdminExportController;
__decorate([
    (0, common_1.Get)(':id'),
    __param(0, (0, common_1.Param)('id')),
    __param(1, (0, common_1.Req)()),
    __param(2, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object, Object]),
    __metadata("design:returntype", Promise)
], AdminExportController.prototype, "download", null);
exports.AdminExportController = AdminExportController = __decorate([
    (0, common_1.Controller)('admin/exports'),
    (0, common_1.UseGuards)(http_auth_guard_1.HttpAuthGuard),
    __metadata("design:paramtypes", [admin_export_service_1.AdminExportService])
], AdminExportController);
//# sourceMappingURL=admin.export.controller.js.map