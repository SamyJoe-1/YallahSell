import { Module } from '@nestjs/common';
import { CacheModule } from '../cache/cache.module';
import { AuthModule } from '../auth/auth.module';
import { GeoService } from './geo.service';
import { GeoResolver } from './geo.resolver';

/**
 * Geography (018) — cities, areas, dial codes.
 *
 * Its own module rather than three more providers inside Orders, because the
 * address is not an order concept: warehouses, delivery companies, merchant
 * profiles and the future customer directory all need the same two pickers.
 * Exported so those sections consume this service instead of each growing a
 * private copy of the city query — which is how two screens end up disagreeing
 * about which cities are active.
 */
@Module({
  imports: [CacheModule, AuthModule],
  providers: [GeoService, GeoResolver],
  exports: [GeoService],
})
export class GeoModule {}
