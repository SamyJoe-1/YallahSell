import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { CacheModule } from '../cache/cache.module';
import { AdminReadCacheModule } from '../admin/admin.read-cache.module';
import { StorefrontModule } from '../cache-admin/storefront.module';
import { OrderMoneyModule } from '../orders/order-money.module';
import { SoftDeleteService } from './soft-delete.service';

/**
 * Archive / restore, exported for any module that owns a deletable entity.
 *
 * No resolver of its own: "archive this country" belongs to the admin surface
 * that already guards `countries.manage`, and giving deletion a second entry
 * point would mean a second place for the permission check to be forgotten.
 * The Archive SCREEN's queries live in the admin resolver for the same reason.
 */
@Module({
  imports: [PrismaModule, CacheModule, AdminReadCacheModule, StorefrontModule, OrderMoneyModule],
  providers: [SoftDeleteService],
  exports: [SoftDeleteService],
})
export class SoftDeleteModule {}
