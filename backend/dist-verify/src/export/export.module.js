"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ExportModule = void 0;
const common_1 = require("@nestjs/common");
const cache_module_1 = require("../cache/cache.module");
const auth_module_1 = require("../auth/auth.module");
const admin_export_service_1 = require("../admin/admin.export.service");
const admin_export_controller_1 = require("../admin/admin.export.controller");
const pdf_document_service_1 = require("./pdf-document.service");
let ExportModule = class ExportModule {
};
exports.ExportModule = ExportModule;
exports.ExportModule = ExportModule = __decorate([
    (0, common_1.Module)({
        imports: [cache_module_1.CacheModule, auth_module_1.AuthModule],
        controllers: [admin_export_controller_1.AdminExportController, admin_export_controller_1.ExportLinkController],
        providers: [admin_export_service_1.AdminExportService, pdf_document_service_1.PdfDocumentService],
        exports: [admin_export_service_1.AdminExportService, pdf_document_service_1.PdfDocumentService],
    })
], ExportModule);
//# sourceMappingURL=export.module.js.map