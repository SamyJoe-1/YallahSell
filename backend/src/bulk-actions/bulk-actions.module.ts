import { Module } from '@nestjs/common';
import { CacheModule } from '../cache/cache.module';
import { StorefrontModule } from '../cache-admin/storefront.module';
import { PerishableModule } from '../perishable/perishable.module';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { ActivityModule } from '../activity/activity.module';
import { PricingModule } from '../pricing/pricing.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { OrdersModule } from '../orders/orders.module';
import { BulkActionsController } from './bulk-actions.controller';
import { BulkActionsResolver } from './bulk-actions.resolver';
import { BulkActionsService } from './bulk-actions.service';

/** Products ▸ Bulk actions (price / stock from a sheet). Leaf module: nothing imports it. */
@Module({
  imports: [
    CacheModule,
    StorefrontModule,
    PerishableModule,
    AuthModule,
    AuthzModule,
    ActivityModule,
    PricingModule,
    NotificationsModule,
    // OrderSheetService — the workbook parser proxy; reused, not copied.
    OrdersModule,
  ],
  controllers: [BulkActionsController],
  providers: [BulkActionsResolver, BulkActionsService],
})
export class BulkActionsModule {}
