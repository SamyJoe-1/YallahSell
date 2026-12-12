"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.StockReportModule = void 0;
const common_1 = require("@nestjs/common");
const cache_module_1 = require("../cache/cache.module");
const auth_module_1 = require("../auth/auth.module");
const authz_module_1 = require("../authz/authz.module");
const export_module_1 = require("../export/export.module");
const stock_report_resolver_1 = require("./stock-report.resolver");
const stock_report_service_1 = require("./stock-report.service");
const stock_report_export_service_1 = require("./stock-report-export.service");
const stock_report_export_controller_1 = require("./stock-report.export.controller");
const my_products_skus_service_1 = require("./my-products-skus.service");
let StockReportModule = class StockReportModule {
};
exports.StockReportModule = StockReportModule;
exports.StockReportModule = StockReportModule = __decorate([
    (0, common_1.Module)({
        imports: [cache_module_1.CacheModule, auth_module_1.AuthModule, authz_module_1.AuthzModule, export_module_1.ExportModule],
        controllers: [stock_report_export_controller_1.StockReportExportController],
        providers: [
            stock_report_resolver_1.StockReportResolver,
            stock_report_service_1.StockReportService,
            stock_report_export_service_1.StockReportExportService,
            my_products_skus_service_1.MyProductsSkusService,
        ],
        exports: [stock_report_service_1.StockReportService],
    })
], StockReportModule);
//# sourceMappingURL=stock-report.module.js.map