"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminModule = void 0;
const common_1 = require("@nestjs/common");
const prisma_module_1 = require("../prisma/prisma.module");
const cache_module_1 = require("../cache/cache.module");
const auth_module_1 = require("../auth/auth.module");
const authz_module_1 = require("../authz/authz.module");
const admin_resolver_1 = require("./admin.resolver");
const admin_users_service_1 = require("./admin.users.service");
const admin_merchant_stats_1 = require("./admin.merchant-stats");
const admin_agents_service_1 = require("./admin.agents.service");
const agency_merchants_service_1 = require("../agency/agency-merchants.service");
const agency_merchants_resolver_1 = require("../agency/agency-merchants.resolver");
const admin_agents_resolver_1 = require("./admin.agents.resolver");
const admin_catalog_service_1 = require("./admin.catalog.service");
const admin_access_service_1 = require("./admin.access.service");
const admin_count_service_1 = require("./admin.count.service");
const admin_read_cache_module_1 = require("./admin.read-cache.module");
const storefront_module_1 = require("../cache-admin/storefront.module");
const perishable_module_1 = require("../perishable/perishable.module");
const catalog_module_1 = require("../catalog/catalog.module");
const soft_delete_module_1 = require("../soft-delete/soft-delete.module");
const admin_content_service_1 = require("./admin.content.service");
const admin_crud_service_1 = require("./admin.crud.service");
const admin_product_service_1 = require("./admin.product.service");
const admin_activity_service_1 = require("./admin.activity.service");
const fee_waiver_module_1 = require("../orders/fee-waiver.module");
const admin_mutations_service_1 = require("./admin.mutations.service");
const admin_rate_sync_service_1 = require("./admin.rate-sync.service");
const export_module_1 = require("../export/export.module");
const wallet_module_1 = require("../wallet/wallet.module");
const invoices_module_1 = require("../invoices/invoices.module");
const geo_module_1 = require("../geo/geo.module");
const pricing_module_1 = require("../pricing/pricing.module");
const admin_product_bulk_resolver_1 = require("./admin.product-bulk.resolver");
const admin_merchant_products_resolver_1 = require("./admin.merchant-products.resolver");
const sku_list_resolver_1 = require("../sku-list/sku-list.resolver");
let AdminModule = class AdminModule {
};
exports.AdminModule = AdminModule;
exports.AdminModule = AdminModule = __decorate([
    (0, common_1.Module)({
        imports: [
            fee_waiver_module_1.FeeWaiverModule,
            soft_delete_module_1.SoftDeleteModule,
            catalog_module_1.CatalogModule,
            prisma_module_1.PrismaModule,
            cache_module_1.CacheModule,
            admin_read_cache_module_1.AdminReadCacheModule,
            storefront_module_1.StorefrontModule,
            perishable_module_1.PerishableModule,
            auth_module_1.AuthModule,
            authz_module_1.AuthzModule,
            wallet_module_1.WalletModule,
            invoices_module_1.InvoicesModule,
            geo_module_1.GeoModule,
            export_module_1.ExportModule,
            pricing_module_1.PricingModule,
        ],
        providers: [
            admin_resolver_1.AdminResolver,
            admin_users_service_1.AdminUsersService,
            admin_merchant_stats_1.AdminMerchantStatsService,
            admin_agents_service_1.AdminAgentsService,
            admin_agents_resolver_1.AdminAgentsResolver,
            agency_merchants_service_1.AgencyMerchantsService,
            agency_merchants_resolver_1.AgencyMerchantsResolver,
            admin_catalog_service_1.AdminCatalogService,
            admin_access_service_1.AdminAccessService,
            admin_count_service_1.AdminCountService,
            admin_mutations_service_1.AdminMutationsService,
            admin_rate_sync_service_1.AdminRateSyncService,
            admin_crud_service_1.AdminCrudService,
            admin_content_service_1.AdminContentService,
            admin_product_service_1.AdminProductService,
            admin_activity_service_1.AdminActivityService,
            sku_list_resolver_1.SkuListResolver,
            admin_product_bulk_resolver_1.ProductBulkResolver,
            admin_merchant_products_resolver_1.MerchantProductsResolver,
        ],
        exports: [admin_product_service_1.AdminProductService],
    })
], AdminModule);
//# sourceMappingURL=admin.module.js.map