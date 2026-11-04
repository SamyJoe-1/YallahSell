import { Module } from '@nestjs/common';
import { CacheModule } from '../cache/cache.module';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { GeoModule } from '../geo/geo.module';
import { OrdersModule } from '../orders/orders.module';
import { PricingModule } from '../pricing/pricing.module';
import { StorefrontModule } from '../cache-admin/storefront.module';
import { LandingResolver } from './landing.resolver';
import { LandingPublicResolver } from './landing.public.resolver';
import { LandingService } from './landing.service';
import { LandingPublicService } from './landing.public.service';
import { LandingGuardService } from './landing.guard.service';
import { LandingSafetyService } from './landing.safety.service';
import { LandingFunnelService } from './landing.funnel.service';
import { LandingLeadsService } from './landing.leads.service';
import { LandingStoreService } from './landing.store.service';
import { LandingStoreCheckoutService } from './landing.store-checkout.service';
import { LandingStoreDomainService } from './landing.store-domain.service';
import { StoreDomainCloudflare } from './store-domain.cloudflare';
import { StoreDomainProvisioner } from './store-domain.provisioner';

/**
 * Stores → Landing Pages (041).
 *
 * TWO RESOLVERS, ONE MODULE, and the split is the whole design:
 *
 *   LandingResolver        guarded, permissioned, seller/staff-facing.
 *   LandingPublicResolver  unguarded, customer-facing, on the open internet.
 *
 * They share a module because they share a table, and they share NOTHING else —
 * separate services, separate model classes, no inheritance between the two
 * payload shapes. The one thing that must never happen here is a "common"
 * mapper growing a field, so the boundary is drawn in types rather than in
 * discipline. See `landing.models.ts`.
 *
 * WHY IT DEPENDS ON `OrdersModule`
 * ---------------------------------
 * The public form creates a real order, through `OrderCreateService` and
 * `OrderItemsService` — the same two the single-order form and the 2,000-row
 * importer use. Phone normalisation, the client upsert, the order shape, the
 * pricing rules and the rollups are hard, already written, and already correct;
 * a second implementation on the one door nobody is signed in to is exactly
 * where a drift would go unnoticed longest.
 *
 * `PricingModule` supplies the 035 floors (a seller may not price below cost),
 * `GeoModule` the cities and dial codes the public payload derives rather than
 * stores, and `StorefrontModule` the publisher that keeps the SECOND cache tier
 * — `products-frontend`'s own — in step with a write (§5.1).
 *
 * PrismaModule is @Global, so both CatalogPrismaService (the landing tables sit
 * beside the products and SKUs they reference) and PrismaService (the merchant
 * lookup, which crosses into the auth tables) are injectable here.
 */
import { StoreBillingModule } from '../store-billing/store-billing.module';

@Module({
  imports: [
    CacheModule,
    AuthModule,
    AuthzModule,
    GeoModule,
    OrdersModule,
    PricingModule,
    StorefrontModule,
    StoreBillingModule,
  ],
  providers: [
    LandingResolver,
    LandingPublicResolver,
    LandingService,
    LandingPublicService,
    LandingGuardService,
    LandingSafetyService,
    LandingFunnelService,
    LandingLeadsService,
    LandingStoreService,
    LandingStoreCheckoutService,
    LandingStoreDomainService,
    StoreDomainCloudflare,
    StoreDomainProvisioner,
  ],
  exports: [LandingService],
})
export class LandingModule {}
