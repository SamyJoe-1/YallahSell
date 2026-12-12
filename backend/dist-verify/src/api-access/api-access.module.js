"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ApiAccessModule = void 0;
const common_1 = require("@nestjs/common");
const auth_module_1 = require("../auth/auth.module");
const authz_module_1 = require("../authz/authz.module");
const cache_module_1 = require("../cache/cache.module");
const orders_module_1 = require("../orders/orders.module");
const api_access_bulk_orders_service_1 = require("./api-access.bulk-orders.service");
const api_access_data_service_1 = require("./api-access.data.service");
const api_access_internal_controller_1 = require("./api-access.internal.controller");
const api_access_resolver_1 = require("./api-access.resolver");
const api_access_service_1 = require("./api-access.service");
let ApiAccessModule = class ApiAccessModule {
};
exports.ApiAccessModule = ApiAccessModule;
exports.ApiAccessModule = ApiAccessModule = __decorate([
    (0, common_1.Module)({
        imports: [auth_module_1.AuthModule, authz_module_1.AuthzModule, cache_module_1.CacheModule, orders_module_1.OrdersModule],
        controllers: [api_access_internal_controller_1.ApiAccessInternalController],
        providers: [
            api_access_service_1.ApiAccessService,
            api_access_data_service_1.ApiAccessDataService,
            api_access_bulk_orders_service_1.ApiAccessBulkOrdersService,
            api_access_resolver_1.ApiAccessResolver,
            api_access_internal_controller_1.InternalSecretGuard,
        ],
        exports: [api_access_service_1.ApiAccessService],
    })
], ApiAccessModule);
//# sourceMappingURL=api-access.module.js.map