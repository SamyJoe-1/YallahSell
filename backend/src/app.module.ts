import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { GraphQLModule } from '@nestjs/graphql';
import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import { join } from 'node:path';
import configuration from './config/configuration';
import { formatGraphqlError } from './common/graphql/format-error';
import { diagnosticsPlugin } from './common/graphql/diagnostics.plugin';
import { perfPlugin } from './common/graphql/perf.plugin';
import { loggingPlugin } from './common/graphql/logging.plugin';
import { depthLimitRule, nodeLimitRule } from './common/graphql/query-guards';
import { PerfModule } from './perf/perf.module';
import { LoggingModule } from './logging/logging.module';
import { SettingsModule } from './settings/settings.module';
import { PrismaModule } from './prisma/prisma.module';
import { CacheModule } from './cache/cache.module';
import { MailModule } from './mail/mail.module';
import { NotificationsModule } from './notifications/notifications.module';
import { SignalsModule } from './signals/signals.module';
import { AuthzModule } from './authz/authz.module';
import { ScopeModule } from './scope/scope.module';
import { OtpModule } from './otp/otp.module';
import { AuthModule } from './auth/auth.module';
import { CatalogModule } from './catalog/catalog.module';
import { MediaModule } from './media/media.module';
import { ActivityModule } from './activity/activity.module';
import { SoftDeleteModule } from './soft-delete/soft-delete.module';
import { AdminModule } from './admin/admin.module';
import { ProfileModule } from './profile/profile.module';
import { FinanceModule } from './finance/finance.module';
import { IntegrationsModule } from './integrations/integrations.module';
import { QsIntegrationModule } from './qs-integration/qs-integration.module';
import { CustomPlatformModule } from './custom-platform/custom-platform.module';
import { ApiAccessModule } from './api-access/api-access.module';
import { ApiManagerModule } from './api-manager/api-manager.module';
import { LandingModule } from './landing/landing.module';
import { StoreBillingModule } from './store-billing/store-billing.module';
import { BlogModule } from './blog/blog.module';
import { OrdersModule } from './orders/orders.module';
import { PricingModule } from './pricing/pricing.module';
import { BulkActionsModule } from './bulk-actions/bulk-actions.module';
import { WalletModule } from './wallet/wallet.module';
import { CompanyWalletModule } from './company-wallet/company-wallet.module';
import { TraderWalletModule } from './trader-wallet/trader-wallet.module';
import { PurchasesModule } from './purchases/purchases.module';
import { AffiliateModule } from './affiliate/affiliate.module';
import { AgencyModule } from './agency/agency.module';
import { SubscriptionsModule } from './subscriptions/subscriptions.module';
import { InvoicesModule } from './invoices/invoices.module';
import { ReportsModule } from './reports/reports.module';
import { InsightsModule } from './insights/insights.module';
import { OperationPerformanceModule } from './operation-performance/operation-performance.module';
import { ClientsModule } from './clients/clients.module';
import { AgentsPerformanceModule } from './agents-performance/agents-performance.module';
import { StockReportModule } from './stock-report/stock-report.module';
import { GeoModule } from './geo/geo.module';
import { CacheAdminModule } from './cache-admin/cache-admin.module';
import { HealthModule } from './health/health.module';
import { DateTimeScalar } from './common/graphql/date-time.scalar';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
    }),
    GraphQLModule.forRoot<ApolloDriverConfig>({
      driver: ApolloDriver,
      // Dev: emit src/schema.gql so the SDL is diffable in review and the
      // frontend can be checked against it.
      // Production: generate in memory. The container image ships `dist/`, not
      // `src/`, and its filesystem should be read-only — writing an artefact at
      // boot into a directory that may not exist is a boot failure waiting for
      // the first deploy, and a schema file written inside a container is read
      // by nobody anyway.
      autoSchemaFile:
        process.env.NODE_ENV === 'production'
          ? true
          : join(process.cwd(), 'src/schema.gql'),
      sortSchema: true,
      playground: false,
      // Introspection off in production: the storefront and dashboard use
      // build-time codegen, not a runtime schema dump, so nothing legitimate
      // needs it live — and leaving it on hands an attacker the full internal
      // schema (every admin mutation, every field) for free. Kept on in dev,
      // where codegen/tooling reads it.
      introspection: process.env.NODE_ENV !== 'production',
      // Shape guards against unauthenticated amplification/DoS — see
      // query-guards.ts. Run before execution, so an abusive document is
      // rejected at parse cost, not resolver cost.
      validationRules: [depthLimitRule(), nodeLimitRule()],
      context: ({ req, res }: { req: unknown; res: unknown }) => ({ req, res }),
      formatError: formatGraphqlError,
      // loggingPlugin first: it fills the correlation context (operation,
      // section) that the others and the error formatter read.
      plugins: [loggingPlugin, diagnosticsPlugin, perfPlugin],
    }),
    PrismaModule,
    CacheModule,
    MailModule,
    NotificationsModule,
    SignalsModule,
    AuthzModule,
    ScopeModule,
    OtpModule,
    AuthModule,
    SettingsModule,
    CatalogModule,
    ActivityModule,
    MediaModule,
    SoftDeleteModule,
    AdminModule,
    ProfileModule,
    FinanceModule,
    IntegrationsModule,
    QsIntegrationModule,
    CustomPlatformModule,
    ApiAccessModule,
    ApiManagerModule,
    LandingModule,
    StoreBillingModule,
    BlogModule,
    OrdersModule,
    PricingModule,
    BulkActionsModule,
    WalletModule,
    CompanyWalletModule,
    TraderWalletModule,
    PurchasesModule,
    AffiliateModule,
    AgencyModule,
    SubscriptionsModule,
    InvoicesModule,
    ReportsModule,
    InsightsModule,
    OperationPerformanceModule,
    ClientsModule,
    AgentsPerformanceModule,
    StockReportModule,
    GeoModule,
    CacheAdminModule,
    PerfModule,
    LoggingModule,
    HealthModule,
  ],
  providers: [DateTimeScalar],
})
export class AppModule {}
