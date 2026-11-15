import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { CONFIG, loadConfig } from './config';
import { AccessLogService } from './bridge/access-log.service';
import { BridgeClient } from './bridge/bridge.client';
import { FeesController } from './fees/fees.controller';
import { HealthController } from './health.controller';
import { OrdersBulkController } from './orders/orders-bulk.controller';
import { OrdersController } from './orders/orders.controller';
import { ProductsController } from './products/products.controller';
import { AbuseService } from './security/abuse.service';
import { ApiKeyGuard } from './security/api-key.guard';
import { ApiExceptionFilter } from './security/exception.filter';
import { RedisService } from './security/redis.service';

@Module({
  controllers: [OrdersController, OrdersBulkController, ProductsController, FeesController, HealthController],
  providers: [
    { provide: CONFIG, useFactory: loadConfig },
    RedisService,
    AbuseService,
    BridgeClient,
    AccessLogService,
    { provide: APP_GUARD, useClass: ApiKeyGuard },
    { provide: APP_FILTER, useClass: ApiExceptionFilter },
  ],
})
export class AppModule {}
