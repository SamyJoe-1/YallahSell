import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { CacheModule } from '../cache/cache.module';
import { OrderMoneyRollupService } from './order-money-rollup.service';

/**
 * The money rollup behind the /orders cards (migration 074), on its own so any
 * module that writes orders — OrdersModule, SoftDeleteModule — can `touch()` it
 * without importing the other (OrdersModule already pulls in half the app).
 * Depends only on the two @Global infrastructure modules.
 */
@Module({
  imports: [PrismaModule, CacheModule],
  providers: [OrderMoneyRollupService],
  exports: [OrderMoneyRollupService],
})
export class OrderMoneyModule {}
