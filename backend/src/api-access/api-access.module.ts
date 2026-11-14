import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { CacheModule } from '../cache/cache.module';
import { OrdersModule } from '../orders/orders.module';
import { ApiAccessBulkOrdersService } from './api-access.bulk-orders.service';
import { ApiAccessDataService } from './api-access.data.service';
import { ApiAccessInternalController, InternalSecretGuard } from './api-access.internal.controller';
import { ApiAccessResolver } from './api-access.resolver';
import { ApiAccessService } from './api-access.service';

/**
 * Website Integration → API Access. Staff-side key management (GraphQL) plus the
 * private bridge the standalone `api/` gateway calls. Owns two tables
 * (api_access_keys, api_access_logs); reads orders/catalog through the existing
 * services so the public API can never drift from the dashboard's rules.
 */
@Module({
  imports: [AuthModule, AuthzModule, CacheModule, OrdersModule],
  controllers: [ApiAccessInternalController],
  providers: [
    ApiAccessService,
    ApiAccessDataService,
    ApiAccessBulkOrdersService,
    ApiAccessResolver,
    InternalSecretGuard,
  ],
  exports: [ApiAccessService],
})
export class ApiAccessModule {}
