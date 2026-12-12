"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ClientsModule = void 0;
const common_1 = require("@nestjs/common");
const cache_module_1 = require("../cache/cache.module");
const auth_module_1 = require("../auth/auth.module");
const authz_module_1 = require("../authz/authz.module");
const geo_module_1 = require("../geo/geo.module");
const activity_module_1 = require("../activity/activity.module");
const orders_module_1 = require("../orders/orders.module");
const order_money_module_1 = require("../orders/order-money.module");
const clients_resolver_1 = require("./clients.resolver");
const clients_service_1 = require("./clients.service");
const clients_import_controller_1 = require("./clients-import.controller");
const client_groups_resolver_1 = require("./client-groups.resolver");
const client_groups_service_1 = require("./client-groups.service");
const export_module_1 = require("../export/export.module");
let ClientsModule = class ClientsModule {
};
exports.ClientsModule = ClientsModule;
exports.ClientsModule = ClientsModule = __decorate([
    (0, common_1.Module)({
        imports: [
            cache_module_1.CacheModule,
            auth_module_1.AuthModule,
            authz_module_1.AuthzModule,
            geo_module_1.GeoModule,
            activity_module_1.ActivityModule,
            orders_module_1.OrdersModule,
            order_money_module_1.OrderMoneyModule,
            export_module_1.ExportModule,
        ],
        controllers: [clients_import_controller_1.ClientsImportController],
        providers: [clients_resolver_1.ClientsResolver, clients_service_1.ClientsService, client_groups_resolver_1.ClientGroupsResolver, client_groups_service_1.ClientGroupsService],
    })
], ClientsModule);
//# sourceMappingURL=clients.module.js.map