import { Module } from '@nestjs/common';
import { CacheModule } from '../cache/cache.module';
import { StorefrontModule } from '../cache-admin/storefront.module';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { ActivityModule } from '../activity/activity.module';
import { PricingResolver } from './pricing.resolver';
import { PricingService } from './pricing.service';
import { SellPriceService } from './sell-price.service';
import { SellRulesService } from './sell-rules.service';
import { MarginProfileService } from './margin-profile.service';
import { MarginProfileResolver } from './margin-profile.resolver';

/**
 * Sell pricing (035) — what an up-sell or a cross-sell costs.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHY THIS IS ITS OWN MODULE AND NOT PART OF `orders/`
 * ═════════════════════════════════════════════════════════════════════════════
 * `SellPriceService` lived in `orders/` while the only thing that read it was an
 * order. 035 gave the same rules a second consumer with a different lifetime —
 * the admin Pricing dialog, which WRITES the configuration the order path
 * READS. Leaving it in `orders/` would have meant `AdminModule` importing
 * `OrdersModule` to price a product, which is backwards, and the moment orders
 * needed anything from admin it would have been a cycle.
 *
 * Both directions now point HERE and neither points at the other:
 *
 *   OrdersModule  → PricingModule    (picker, addItem, order document)
 *   this module   → nothing of theirs
 *
 *   SellRulesService  the per-country floor and auto-fill amounts. One cached
 *                     document, six rows, the reference tier.
 *   SellPriceService  the ONE owner of "what does this line cost, and is it
 *                     offered at all". Picker, validator, button and dialog all
 *                     ask it, so they cannot drift apart.
 *   PricingService    the dialog's cold read/write path, including the
 *                     cross-sell board and its all-or-nothing save.
 *
 * PrismaModule is @Global, so CatalogPrismaService is injectable without being
 * listed here.
 */
@Module({
  imports: [CacheModule, StorefrontModule, AuthModule, AuthzModule, ActivityModule],
  providers: [
    PricingResolver,
    PricingService,
    SellPriceService,
    SellRulesService,
    MarginProfileService,
    MarginProfileResolver,
  ],
  exports: [SellPriceService, SellRulesService],
})
export class PricingModule {}
