"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.IntegrationsModule = void 0;
const common_1 = require("@nestjs/common");
const integration_block_service_1 = require("./integration-block.service");
const cache_module_1 = require("../cache/cache.module");
const auth_module_1 = require("../auth/auth.module");
const authz_module_1 = require("../authz/authz.module");
const orders_module_1 = require("../orders/orders.module");
const auto_dispatch_service_1 = require("./auto-dispatch.service");
const integrations_resolver_1 = require("./integrations.resolver");
const integrations_service_1 = require("./integrations.service");
const integration_verify_service_1 = require("./integration-verify.service");
const intake_queue_service_1 = require("./intake-queue.service");
const intake_queue_consumer_1 = require("./intake-queue.consumer");
const intake_queue_resolver_1 = require("./intake-queue.resolver");
const intake_purge_service_1 = require("./intake-purge.service");
const google_oauth_service_1 = require("./google-oauth.service");
const google_oauth_resolver_1 = require("./google-oauth.resolver");
const google_oauth_controller_1 = require("./google-oauth.controller");
const google_sheet_poller_service_1 = require("./google-sheet-poller.service");
const google_sheets_writer_service_1 = require("./google-sheets-writer.service");
const lightfunnels_service_1 = require("./lightfunnels.service");
const lightfunnels_controller_1 = require("./lightfunnels.controller");
const lightfunnels_resolver_1 = require("./lightfunnels.resolver");
const shopify_app_service_1 = require("./shopify-app.service");
const shopify_app_controller_1 = require("./shopify-app.controller");
const shopify_app_resolver_1 = require("./shopify-app.resolver");
const webhook_controller_1 = require("./webhook.controller");
const webhook_shield_1 = require("./webhook.shield");
let IntegrationsModule = class IntegrationsModule {
};
exports.IntegrationsModule = IntegrationsModule;
exports.IntegrationsModule = IntegrationsModule = __decorate([
    (0, common_1.Module)({
        imports: [cache_module_1.CacheModule, auth_module_1.AuthModule, authz_module_1.AuthzModule, orders_module_1.OrdersModule],
        controllers: [webhook_controller_1.WebhookController, google_oauth_controller_1.GoogleOAuthController, lightfunnels_controller_1.LightfunnelsController, shopify_app_controller_1.ShopifyAppController],
        providers: [
            integrations_resolver_1.IntegrationsResolver,
            integrations_service_1.IntegrationsService,
            integration_verify_service_1.IntegrationVerifyService,
            intake_queue_service_1.IntakeQueueService,
            intake_queue_consumer_1.IntakeQueueConsumer,
            intake_queue_resolver_1.IntakeQueueResolver,
            intake_purge_service_1.IntakePurgeService,
            google_oauth_service_1.GoogleOAuthService,
            google_oauth_resolver_1.GoogleOAuthResolver,
            lightfunnels_service_1.LightfunnelsService,
            lightfunnels_resolver_1.LightfunnelsResolver,
            shopify_app_service_1.ShopifyAppService,
            shopify_app_resolver_1.ShopifyAppResolver,
            google_sheets_writer_service_1.GoogleSheetsWriterService,
            google_sheet_poller_service_1.GoogleSheetPollerService,
            auto_dispatch_service_1.AutoDispatchService,
            webhook_shield_1.WebhookShield,
            integration_block_service_1.IntegrationBlockService,
        ],
        exports: [integrations_service_1.IntegrationsService, intake_queue_service_1.IntakeQueueService, webhook_shield_1.WebhookShield, integration_block_service_1.IntegrationBlockService],
    })
], IntegrationsModule);
//# sourceMappingURL=integrations.module.js.map