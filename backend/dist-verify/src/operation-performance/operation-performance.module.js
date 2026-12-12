"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.OperationPerformanceModule = void 0;
const common_1 = require("@nestjs/common");
const cache_module_1 = require("../cache/cache.module");
const auth_module_1 = require("../auth/auth.module");
const authz_module_1 = require("../authz/authz.module");
const operation_performance_resolver_1 = require("./operation-performance.resolver");
const operation_performance_service_1 = require("./operation-performance.service");
let OperationPerformanceModule = class OperationPerformanceModule {
};
exports.OperationPerformanceModule = OperationPerformanceModule;
exports.OperationPerformanceModule = OperationPerformanceModule = __decorate([
    (0, common_1.Module)({
        imports: [cache_module_1.CacheModule, auth_module_1.AuthModule, authz_module_1.AuthzModule],
        providers: [operation_performance_resolver_1.OperationPerformanceResolver, operation_performance_service_1.OperationPerformanceService],
    })
], OperationPerformanceModule);
//# sourceMappingURL=operation-performance.module.js.map