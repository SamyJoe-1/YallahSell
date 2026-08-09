import { Module } from '@nestjs/common';
import { CacheModule } from '../cache/cache.module';
import { AdminReadCacheService } from './admin.read-cache.service';

/**
 * `AdminReadCacheService` on its own, so more than one module can hold it.
 *
 * It is used by `AdminModule` (the lists it was written for) and by
 * `SoftDeleteModule` (the Archive list, which is an admin screen whose queries
 * live with the delete engine rather than with the admin resolver). Declaring
 * it as a provider in both would create two instances — harmless today because
 * the service is stateless, and a real bug the first time it grows in-process
 * state such as a negative-lookup memo. One module, one instance, shared.
 */
@Module({
  imports: [CacheModule],
  providers: [AdminReadCacheService],
  exports: [AdminReadCacheService],
})
export class AdminReadCacheModule {}
