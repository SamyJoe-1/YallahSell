import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { OrdersModule } from '../orders/orders.module';
import { AuthzModule } from '../authz/authz.module';
import { CacheModule } from '../cache/cache.module';
import { QsAdminService } from './qs-admin.service';
import { QsCronService } from './qs-cron.service';
import { QsGateway } from './qs-gateway.service';
import { QsIntegrationResolver } from './qs-integration.resolver';
import { QS_ORDER_MOVER } from './qs-order-mover';
import { QsOrdersMover } from './qs-orders-mover';
import { QsAttemptService } from './qs-attempt.service';
import { QsAccountService } from './qs-account.service';
import { QsDispatchService } from './qs-dispatch.service';
import { QsSettingsService } from './qs-settings.service';
import { QsShipmentService } from './qs-shipment.service';

/**
 * Website Integration → QS Integration (066).
 *
 * BUILT DORMANT. It imports nothing from OrdersModule and nothing imports it:
 * its only contact with orders is READ-ONLY SQL (orders / order_items /
 * product_skus) and the `QS_ORDER_MOVER` port, bound here to the refusing
 * default. While `qs_settings.enabled = 0` — and it cannot be set to 1 until the
 * mover is wired — no order status ever changes and the cron is inert.
 *
 * TO INTEGRATE, see the header of qs-order-mover.ts (three small steps).
 */
@Module({
  imports: [AuthModule, AuthzModule, CacheModule, OrdersModule],
  providers: [
    { provide: QS_ORDER_MOVER, useClass: QsOrdersMover },
    QsAccountService,
    QsAttemptService,
    QsDispatchService,
    QsSettingsService,
    QsGateway,
    QsShipmentService,
    QsAdminService,
    QsCronService,
    QsIntegrationResolver,
  ],
  exports: [QsShipmentService],
})
export class QsIntegrationModule {}
