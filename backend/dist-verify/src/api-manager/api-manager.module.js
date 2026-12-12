"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ApiManagerModule = void 0;
const common_1 = require("@nestjs/common");
const api_access_module_1 = require("../api-access/api-access.module");
const auth_module_1 = require("../auth/auth.module");
const authz_module_1 = require("../authz/authz.module");
const cache_module_1 = require("../cache/cache.module");
const custom_platform_module_1 = require("../custom-platform/custom-platform.module");
const integrations_module_1 = require("../integrations/integrations.module");
const api_manager_resolver_1 = require("./api-manager.resolver");
const api_manager_service_1 = require("./api-manager.service");
let ApiManagerModule = class ApiManagerModule {
};
exports.ApiManagerModule = ApiManagerModule;
exports.ApiManagerModule = ApiManagerModule = __decorate([
    (0, common_1.Module)({
        imports: [auth_module_1.AuthModule, authz_module_1.AuthzModule, cache_module_1.CacheModule, api_access_module_1.ApiAccessModule, custom_platform_module_1.CustomPlatformModule, integrations_module_1.IntegrationsModule],
        providers: [api_manager_service_1.ApiManagerService, api_manager_resolver_1.ApiManagerResolver],
    })
], ApiManagerModule);
//# sourceMappingURL=api-manager.module.js.map