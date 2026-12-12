"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.QsIntegrationModule = void 0;
const common_1 = require("@nestjs/common");
const auth_module_1 = require("../auth/auth.module");
const orders_module_1 = require("../orders/orders.module");
const activity_module_1 = require("../activity/activity.module");
const authz_module_1 = require("../authz/authz.module");
const cache_module_1 = require("../cache/cache.module");
const qs_admin_service_1 = require("./qs-admin.service");
const qs_cron_service_1 = require("./qs-cron.service");
const qs_gateway_service_1 = require("./qs-gateway.service");
const qs_integration_resolver_1 = require("./qs-integration.resolver");
const qs_order_mover_1 = require("./qs-order-mover");
const qs_orders_mover_1 = require("./qs-orders-mover");
const qs_attempt_service_1 = require("./qs-attempt.service");
const qs_account_service_1 = require("./qs-account.service");
const qs_tracking_service_1 = require("./qs-tracking.service");
const qs_account_router_service_1 = require("./qs-account-router.service");
const qs_webhook_service_1 = require("./qs-webhook.service");
const qs_webhook_controller_1 = require("./qs-webhook.controller");
const qs_public_track_controller_1 = require("./qs-public-track.controller");
const qs_tracking_resolver_1 = require("./qs-tracking.resolver");
const qs_dispatch_service_1 = require("./qs-dispatch.service");
const qs_settings_service_1 = require("./qs-settings.service");
const qs_shipment_service_1 = require("./qs-shipment.service");
const admin_module_1 = require("../admin/admin.module");
const qs_stock_sync_service_1 = require("./qs-stock-sync.service");
const qs_stock_sync_resolver_1 = require("./qs-stock-sync.resolver");
const qs_stock_sync_controller_1 = require("./qs-stock-sync.controller");
let QsIntegrationModule = class QsIntegrationModule {
};
exports.QsIntegrationModule = QsIntegrationModule;
exports.QsIntegrationModule = QsIntegrationModule = __decorate([
    (0, common_1.Module)({
        imports: [
            auth_module_1.AuthModule,
            authz_module_1.AuthzModule,
            cache_module_1.CacheModule,
            orders_module_1.OrdersModule,
            activity_module_1.ActivityModule,
            admin_module_1.AdminModule,
        ],
        controllers: [
            qs_webhook_controller_1.QsWebhookController,
            qs_stock_sync_controller_1.QsStockSyncController,
            qs_public_track_controller_1.QsPublicTrackController,
        ],
        providers: [
            { provide: qs_order_mover_1.QS_ORDER_MOVER, useClass: qs_orders_mover_1.QsOrdersMover },
            qs_account_service_1.QsAccountService,
            qs_account_router_service_1.QsAccountRouter,
            qs_webhook_service_1.QsWebhookService,
            qs_tracking_service_1.QsTrackingService,
            qs_tracking_resolver_1.ShipmentTrackingResolver,
            qs_attempt_service_1.QsAttemptService,
            qs_dispatch_service_1.QsDispatchService,
            qs_settings_service_1.QsSettingsService,
            qs_gateway_service_1.QsGateway,
            qs_shipment_service_1.QsShipmentService,
            qs_admin_service_1.QsAdminService,
            qs_cron_service_1.QsCronService,
            qs_integration_resolver_1.QsIntegrationResolver,
            qs_stock_sync_service_1.QsStockSyncService,
            qs_stock_sync_resolver_1.QsStockSyncResolver,
        ],
        exports: [qs_shipment_service_1.QsShipmentService],
    })
], QsIntegrationModule);
//# sourceMappingURL=qs-integration.module.js.map