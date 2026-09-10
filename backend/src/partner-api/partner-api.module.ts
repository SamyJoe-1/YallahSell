import { Module } from '@nestjs/common';
import { CacheModule } from '../cache/cache.module';
import { OrdersModule } from '../orders/orders.module';
import { PartnerApiController } from './partner-api.controller';
import { PartnerApiGuard } from './partner-api.guard';
import { PartnerApiService } from './partner-api.service';

/**
 * Partner-facing public REST API.
 *
 * Isolated from the admin GraphQL surface on purpose — a partner's token cannot
 * reach resolvers, admin services, or any internal mutation path. This module
 * imports CacheModule (for rate-limiting) and OrdersModule (for OrderIngestService,
 * used by the bulk-insert endpoint). PrismaModule is global so CatalogPrismaService
 * is injectable here without being listed.
 */
@Module({
  imports: [CacheModule, OrdersModule],
  controllers: [PartnerApiController],
  providers: [PartnerApiGuard, PartnerApiService],
})
export class PartnerApiModule {}
