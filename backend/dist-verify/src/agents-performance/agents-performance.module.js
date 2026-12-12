"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AgentsPerformanceModule = void 0;
const common_1 = require("@nestjs/common");
const cache_module_1 = require("../cache/cache.module");
const auth_module_1 = require("../auth/auth.module");
const authz_module_1 = require("../authz/authz.module");
const export_module_1 = require("../export/export.module");
const agents_performance_resolver_1 = require("./agents-performance.resolver");
const agents_performance_service_1 = require("./agents-performance.service");
const agents_performance_export_service_1 = require("./agents-performance-export.service");
const agents_performance_export_controller_1 = require("./agents-performance.export.controller");
let AgentsPerformanceModule = class AgentsPerformanceModule {
};
exports.AgentsPerformanceModule = AgentsPerformanceModule;
exports.AgentsPerformanceModule = AgentsPerformanceModule = __decorate([
    (0, common_1.Module)({
        imports: [cache_module_1.CacheModule, auth_module_1.AuthModule, authz_module_1.AuthzModule, export_module_1.ExportModule],
        controllers: [agents_performance_export_controller_1.AgentsPerformanceExportController],
        providers: [
            agents_performance_resolver_1.AgentsPerformanceResolver,
            agents_performance_service_1.AgentsPerformanceService,
            agents_performance_export_service_1.AgentsPerformanceExportService,
        ],
        exports: [agents_performance_service_1.AgentsPerformanceService],
    })
], AgentsPerformanceModule);
//# sourceMappingURL=agents-performance.module.js.map