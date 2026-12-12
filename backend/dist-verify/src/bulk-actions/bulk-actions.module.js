"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.BulkActionsModule = void 0;
const common_1 = require("@nestjs/common");
const cache_module_1 = require("../cache/cache.module");
const storefront_module_1 = require("../cache-admin/storefront.module");
const perishable_module_1 = require("../perishable/perishable.module");
const auth_module_1 = require("../auth/auth.module");
const authz_module_1 = require("../authz/authz.module");
const activity_module_1 = require("../activity/activity.module");
const pricing_module_1 = require("../pricing/pricing.module");
const notifications_module_1 = require("../notifications/notifications.module");
const orders_module_1 = require("../orders/orders.module");
const bulk_actions_controller_1 = require("./bulk-actions.controller");
const bulk_actions_resolver_1 = require("./bulk-actions.resolver");
const bulk_actions_service_1 = require("./bulk-actions.service");
let BulkActionsModule = class BulkActionsModule {
};
exports.BulkActionsModule = BulkActionsModule;
exports.BulkActionsModule = BulkActionsModule = __decorate([
    (0, common_1.Module)({
        imports: [
            cache_module_1.CacheModule,
            storefront_module_1.StorefrontModule,
            perishable_module_1.PerishableModule,
            auth_module_1.AuthModule,
            authz_module_1.AuthzModule,
            activity_module_1.ActivityModule,
            pricing_module_1.PricingModule,
            notifications_module_1.NotificationsModule,
            orders_module_1.OrdersModule,
        ],
        controllers: [bulk_actions_controller_1.BulkActionsController],
        providers: [bulk_actions_resolver_1.BulkActionsResolver, bulk_actions_service_1.BulkActionsService],
    })
], BulkActionsModule);
//# sourceMappingURL=bulk-actions.module.js.map