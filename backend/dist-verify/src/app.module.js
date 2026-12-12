"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppModule = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const graphql_1 = require("@nestjs/graphql");
const apollo_1 = require("@nestjs/apollo");
const node_path_1 = require("node:path");
const configuration_1 = __importDefault(require("./config/configuration"));
const format_error_1 = require("./common/graphql/format-error");
const diagnostics_plugin_1 = require("./common/graphql/diagnostics.plugin");
const perf_plugin_1 = require("./common/graphql/perf.plugin");
const logging_plugin_1 = require("./common/graphql/logging.plugin");
const query_guards_1 = require("./common/graphql/query-guards");
const perf_module_1 = require("./perf/perf.module");
const logging_module_1 = require("./logging/logging.module");
const settings_module_1 = require("./settings/settings.module");
const prisma_module_1 = require("./prisma/prisma.module");
const cache_module_1 = require("./cache/cache.module");
const mail_module_1 = require("./mail/mail.module");
const notifications_module_1 = require("./notifications/notifications.module");
const signals_module_1 = require("./signals/signals.module");
const authz_module_1 = require("./authz/authz.module");
const scope_module_1 = require("./scope/scope.module");
const otp_module_1 = require("./otp/otp.module");
const auth_module_1 = require("./auth/auth.module");
const catalog_module_1 = require("./catalog/catalog.module");
const media_module_1 = require("./media/media.module");
const activity_module_1 = require("./activity/activity.module");
const soft_delete_module_1 = require("./soft-delete/soft-delete.module");
const admin_module_1 = require("./admin/admin.module");
const profile_module_1 = require("./profile/profile.module");
const finance_module_1 = require("./finance/finance.module");
const integrations_module_1 = require("./integrations/integrations.module");
const qs_integration_module_1 = require("./qs-integration/qs-integration.module");
const custom_platform_module_1 = require("./custom-platform/custom-platform.module");
const api_access_module_1 = require("./api-access/api-access.module");
const api_manager_module_1 = require("./api-manager/api-manager.module");
const landing_module_1 = require("./landing/landing.module");
const store_billing_module_1 = require("./store-billing/store-billing.module");
const blog_module_1 = require("./blog/blog.module");
const orders_module_1 = require("./orders/orders.module");
const pricing_module_1 = require("./pricing/pricing.module");
const bulk_actions_module_1 = require("./bulk-actions/bulk-actions.module");
const wallet_module_1 = require("./wallet/wallet.module");
const affiliate_module_1 = require("./affiliate/affiliate.module");
const agency_module_1 = require("./agency/agency.module");
const subscriptions_module_1 = require("./subscriptions/subscriptions.module");
const invoices_module_1 = require("./invoices/invoices.module");
const reports_module_1 = require("./reports/reports.module");
const insights_module_1 = require("./insights/insights.module");
const operation_performance_module_1 = require("./operation-performance/operation-performance.module");
const clients_module_1 = require("./clients/clients.module");
const agents_performance_module_1 = require("./agents-performance/agents-performance.module");
const stock_report_module_1 = require("./stock-report/stock-report.module");
const geo_module_1 = require("./geo/geo.module");
const cache_admin_module_1 = require("./cache-admin/cache-admin.module");
const health_module_1 = require("./health/health.module");
const date_time_scalar_1 = require("./common/graphql/date-time.scalar");
let AppModule = class AppModule {
};
exports.AppModule = AppModule;
exports.AppModule = AppModule = __decorate([
    (0, common_1.Module)({
        imports: [
            config_1.ConfigModule.forRoot({
                isGlobal: true,
                load: [configuration_1.default],
            }),
            graphql_1.GraphQLModule.forRoot({
                driver: apollo_1.ApolloDriver,
                autoSchemaFile: process.env.NODE_ENV === 'production'
                    ? true
                    : (0, node_path_1.join)(process.cwd(), 'src/schema.gql'),
                sortSchema: true,
                playground: false,
                introspection: process.env.NODE_ENV !== 'production',
                validationRules: [(0, query_guards_1.depthLimitRule)(), (0, query_guards_1.nodeLimitRule)()],
                context: ({ req, res }) => ({ req, res }),
                formatError: format_error_1.formatGraphqlError,
                plugins: [logging_plugin_1.loggingPlugin, diagnostics_plugin_1.diagnosticsPlugin, perf_plugin_1.perfPlugin],
            }),
            prisma_module_1.PrismaModule,
            cache_module_1.CacheModule,
            mail_module_1.MailModule,
            notifications_module_1.NotificationsModule,
            signals_module_1.SignalsModule,
            authz_module_1.AuthzModule,
            scope_module_1.ScopeModule,
            otp_module_1.OtpModule,
            auth_module_1.AuthModule,
            settings_module_1.SettingsModule,
            catalog_module_1.CatalogModule,
            activity_module_1.ActivityModule,
            media_module_1.MediaModule,
            soft_delete_module_1.SoftDeleteModule,
            admin_module_1.AdminModule,
            profile_module_1.ProfileModule,
            finance_module_1.FinanceModule,
            integrations_module_1.IntegrationsModule,
            qs_integration_module_1.QsIntegrationModule,
            custom_platform_module_1.CustomPlatformModule,
            api_access_module_1.ApiAccessModule,
            api_manager_module_1.ApiManagerModule,
            landing_module_1.LandingModule,
            store_billing_module_1.StoreBillingModule,
            blog_module_1.BlogModule,
            orders_module_1.OrdersModule,
            pricing_module_1.PricingModule,
            bulk_actions_module_1.BulkActionsModule,
            wallet_module_1.WalletModule,
            affiliate_module_1.AffiliateModule,
            agency_module_1.AgencyModule,
            subscriptions_module_1.SubscriptionsModule,
            invoices_module_1.InvoicesModule,
            reports_module_1.ReportsModule,
            insights_module_1.InsightsModule,
            operation_performance_module_1.OperationPerformanceModule,
            clients_module_1.ClientsModule,
            agents_performance_module_1.AgentsPerformanceModule,
            stock_report_module_1.StockReportModule,
            geo_module_1.GeoModule,
            cache_admin_module_1.CacheAdminModule,
            perf_module_1.PerfModule,
            logging_module_1.LoggingModule,
            health_module_1.HealthModule,
        ],
        providers: [date_time_scalar_1.DateTimeScalar],
    })
], AppModule);
//# sourceMappingURL=app.module.js.map