import { Module } from '@nestjs/common';
import { CacheModule } from '../cache/cache.module';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { ActivityModule } from '../activity/activity.module';
import { OrdersResolver } from './orders.resolver';
import { OrdersService } from './orders.service';
import { OrdersMapper } from './orders.mappers';
import { OrderApplyService } from './order-apply.service';
import { OrderMutationsService } from './order-mutations.service';
import { OrderItemsService } from './order-items.service';

/**
 * Orders (016).
 *
 * Five providers, split along the line between "reads that must be fast" and
 * "writes that must be atomic":
 *
 *   OrdersService         the queue and one order. Cache-first, no joins.
 *   OrderApplyService     stock, fees, money, Reset. THE transactional core —
 *                         every method demands a transaction client and none of
 *                         them opens its own, so a caller cannot accidentally
 *                         move stock outside the transaction that guards it.
 *   OrderMutationsService status transitions and the call flow. Owns the
 *                         transactions; delegates every side effect to Apply.
 *   OrderItemsService     the product lines and the eligibility rules.
 *   OrdersMapper          BigInt/Decimal → wire.
 *
 * `OrderApplyService` is exported because the inbound-lead pipeline
 * (IntegrationIngestService) will create orders directly from webhook payloads,
 * and a lead that arrives already confirmed must move stock through the SAME
 * guarded path a human click does. A second, private copy of that logic in the
 * ingest handler is exactly how the two drift.
 *
 * PrismaModule is @Global, so CatalogPrismaService is injectable without being
 * listed here.
 */
@Module({
  imports: [CacheModule, AuthModule, AuthzModule, ActivityModule],
  providers: [
    OrdersResolver,
    OrdersService,
    OrdersMapper,
    OrderApplyService,
    OrderMutationsService,
    OrderItemsService,
  ],
  exports: [OrdersService, OrderApplyService],
})
export class OrdersModule {}
