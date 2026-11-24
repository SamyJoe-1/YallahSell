import { Module } from '@nestjs/common';
import { CacheModule } from '../cache/cache.module';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { GeoModule } from '../geo/geo.module';
import { ActivityModule } from '../activity/activity.module';
import { OrdersModule } from '../orders/orders.module';
import { OrderMoneyModule } from '../orders/order-money.module';
import { ClientsResolver } from './clients.resolver';
import { ClientsService } from './clients.service';
import { ClientsImportController } from './clients-import.controller';
import { ClientGroupsResolver } from './client-groups.resolver';
import { ClientGroupsService } from './client-groups.service';
import { ExportModule } from '../export/export.module';

/**
 * Clients section (migration 123). Owns no write path into orders: the numbers
 * come from `ClientStatsService` (provided by OrderMoneyModule so every order
 * write can reach it), and Create Order goes through the same OrderCreate /
 * OrderMutations services a human's button uses.
 */
@Module({
  imports: [
    CacheModule,
    AuthModule,
    AuthzModule,
    GeoModule,
    ActivityModule,
    OrdersModule,
    OrderMoneyModule,
    ExportModule,
  ],
  controllers: [ClientsImportController],
  providers: [ClientsResolver, ClientsService, ClientGroupsResolver, ClientGroupsService],
})
export class ClientsModule {}
