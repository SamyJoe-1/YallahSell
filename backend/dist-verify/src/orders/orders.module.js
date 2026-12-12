"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrdersModule = void 0;
const common_1 = require("@nestjs/common");
const cache_module_1 = require("../cache/cache.module");
const pricing_module_1 = require("../pricing/pricing.module");
const geo_module_1 = require("../geo/geo.module");
const auth_module_1 = require("../auth/auth.module");
const authz_module_1 = require("../authz/authz.module");
const activity_module_1 = require("../activity/activity.module");
const wallet_module_1 = require("../wallet/wallet.module");
const export_module_1 = require("../export/export.module");
const settings_module_1 = require("../settings/settings.module");
const orders_resolver_1 = require("./orders.resolver");
const orders_service_1 = require("./orders.service");
const order_money_module_1 = require("./order-money.module");
const orders_mappers_1 = require("./orders.mappers");
const order_apply_service_1 = require("./order-apply.service");
const order_mutations_service_1 = require("./order-mutations.service");
const order_items_service_1 = require("./order-items.service");
const final_price_requests_service_1 = require("./final-price-requests.service");
const order_client_service_1 = require("./order-client.service");
const order_picker_service_1 = require("./order-picker.service");
const actor_label_service_1 = require("./actor-label.service");
const order_intake_resolver_1 = require("./order-intake.resolver");
const order_create_service_1 = require("./order-create.service");
const fee_waiver_module_1 = require("./fee-waiver.module");
const order_import_service_1 = require("./order-import.service");
const order_ingest_service_1 = require("./order-ingest.service");
const order_sheet_service_1 = require("./order-sheet.service");
const order_import_controller_1 = require("./order-import.controller");
const dispatch_gate_1 = require("./dispatch-gate");
let OrdersModule = class OrdersModule {
};
exports.OrdersModule = OrdersModule;
exports.OrdersModule = OrdersModule = __decorate([
    (0, common_1.Module)({
        imports: [
            cache_module_1.CacheModule,
            order_money_module_1.OrderMoneyModule,
            auth_module_1.AuthModule,
            authz_module_1.AuthzModule,
            activity_module_1.ActivityModule,
            fee_waiver_module_1.FeeWaiverModule,
            geo_module_1.GeoModule,
            wallet_module_1.WalletModule,
            export_module_1.ExportModule,
            pricing_module_1.PricingModule,
            settings_module_1.SettingsModule,
        ],
        controllers: [order_import_controller_1.OrderImportController],
        providers: [
            orders_resolver_1.OrdersResolver,
            order_intake_resolver_1.OrderIntakeResolver,
            order_create_service_1.OrderCreateService,
            order_import_service_1.OrderImportService,
            order_ingest_service_1.OrderIngestService,
            order_sheet_service_1.OrderSheetService,
            orders_service_1.OrdersService,
            orders_mappers_1.OrdersMapper,
            order_apply_service_1.OrderApplyService,
            order_mutations_service_1.OrderMutationsService,
            order_items_service_1.OrderItemsService,
            final_price_requests_service_1.FinalPriceRequestsService,
            order_client_service_1.OrderClientService,
            order_picker_service_1.OrderPickerService,
            actor_label_service_1.ActorLabelService,
            dispatch_gate_1.DispatchGateRegistry,
        ],
        exports: [
            orders_service_1.OrdersService,
            order_apply_service_1.OrderApplyService,
            order_create_service_1.OrderCreateService,
            order_items_service_1.OrderItemsService,
            order_ingest_service_1.OrderIngestService,
            order_mutations_service_1.OrderMutationsService,
            dispatch_gate_1.DispatchGateRegistry,
            order_sheet_service_1.OrderSheetService,
            order_import_service_1.OrderImportService,
        ],
    })
], OrdersModule);
//# sourceMappingURL=orders.module.js.map