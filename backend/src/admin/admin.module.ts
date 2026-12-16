import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { CacheModule } from '../cache/cache.module';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { AdminResolver } from './admin.resolver';
import { AdminUsersService } from './admin.users.service';
import { AdminMerchantStatsService } from './admin.merchant-stats';
import { SettingsModule } from '../settings/settings.module';
import { AdminProductStatsService } from './admin.product-stats';
import { AdminAgentsService } from './admin.agents.service';
import { AgencyMerchantsService } from '../agency/agency-merchants.service';
import { AgencyMerchantsResolver } from '../agency/agency-merchants.resolver';
import { AdminAgentsResolver } from './admin.agents.resolver';
import { AdminCatalogService } from './admin.catalog.service';
import { AdminAccessService } from './admin.access.service';
import { AdminCountService } from './admin.count.service';
import { AdminReadCacheModule } from './admin.read-cache.module';
import { StorefrontModule } from '../cache-admin/storefront.module';
import { PerishableModule } from '../perishable/perishable.module';
import { CatalogModule } from '../catalog/catalog.module';
import { SoftDeleteModule } from '../soft-delete/soft-delete.module';
import { AdminContentService } from './admin.content.service';
import { AdminCrudService } from './admin.crud.service';
import { AdminProductService } from './admin.product.service';
import { AdminActivityService } from './admin.activity.service';
import { FeeWaiverModule } from '../orders/fee-waiver.module';
import { AdminMutationsService } from './admin.mutations.service';
import { AdminRateSyncService } from './admin.rate-sync.service';
import { ExportModule } from '../export/export.module';
import { WalletModule } from '../wallet/wallet.module';
import { TraderWalletModule } from '../trader-wallet/trader-wallet.module';
import { InvoicesModule } from '../invoices/invoices.module';
import { GeoModule } from '../geo/geo.module';
import { PricingModule } from '../pricing/pricing.module';
import { ProductBulkResolver } from './admin.product-bulk.resolver';
import { MerchantProductsResolver } from './admin.merchant-products.resolver';
import { SkuListResolver } from '../sku-list/sku-list.resolver';

/**
 * Admin read surface: every list screen in the dashboard, plus their exports.
 *
 * Reads live in AdminUsers/Catalog/Access services; writes live in
 * AdminCrudService and AdminMutationsService; archiving lives in
 * SoftDeleteService. They share this resolver because they share the
 * permission checks — a second entry point for writes would mean a second
 * place for a `@Permissions` guard to be forgotten.
 */
@Module({
  imports: [
    // Provides InHouseMerchantsService (which orders are "cold").
    SettingsModule,
    FeeWaiverModule,
    SoftDeleteModule,
    CatalogModule,
    PrismaModule,
    CacheModule,
    AdminReadCacheModule,
    StorefrontModule,
    PerishableModule,
    AuthModule,
    AuthzModule,
    // Provides WalletService for the `wallet-txn` export fetcher.
    WalletModule,
    // Provides TraderWalletService for the `trader-wallet-txn` export fetcher.
    TraderWalletModule,
    // Provides InvoicesService for the `invoices` / `bank-accounts` export
    // fetchers (046).
    InvoicesModule,
    // Provides GeoService so a country write invalidates the dial-code / flag
    // list the phone pickers read (its own flat `geo:dialcodes` key, outside
    // the catalog/admin version namespaces this service already bumps).
    GeoModule,
    // The export job engine + its download route. AdminResolver still owns the
    // per-kind column sets and fetchers for the admin lists.
    ExportModule,
    // SellRulesService — a country-fees write must invalidate the primary
    // pricing document (043), which lives outside the catalog version namespace.
    PricingModule,
  ],
  providers: [
    AdminResolver,
    AdminUsersService,
    AdminMerchantStatsService,
    // The supervisor-facing Agents page (own grants, scoped to the agent team).
    AdminAgentsService,
    AdminAgentsResolver,
    AgencyMerchantsService,
    AgencyMerchantsResolver,
    AdminCatalogService,
    AdminProductStatsService,
    AdminAccessService,
    AdminCountService,
    AdminMutationsService,
    // Twice-daily + on-demand exchange-rate sync, and the rate history read.
    AdminRateSyncService,
    AdminCrudService,
    AdminContentService,
    AdminProductService,
    AdminActivityService,
    // 073 — physical SKUs (sku_list): read, edit total, allocate.
    SkuListResolver,
    // Products list bulk delete / bulk move / duplicate-title check.
    ProductBulkResolver,
    // Merchant My Products: pick Dropshipping products, delete own.
    MerchantProductsResolver,
  ],
  // QsStockSyncService writes stock through adjustStock.
  exports: [AdminProductService],
})
export class AdminModule {}
