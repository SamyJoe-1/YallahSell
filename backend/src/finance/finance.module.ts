import { Module } from '@nestjs/common';
import { CacheModule } from '../cache/cache.module';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { FinanceResolver } from './finance.resolver';
import { FinanceService } from './finance.service';

/**
 * Finance — the money side of the platform. Today: fee profiles.
 *
 * Its own module rather than another service inside AdminModule: fees are read
 * by the ORDER pipeline, not just by a dashboard list, so they must be
 * injectable without dragging in the whole admin read surface. `FinanceService`
 * is exported for exactly that consumer.
 *
 * PrismaModule is @Global, so CatalogPrismaService is injectable here — fee
 * profiles live in the catalog database beside the countries they price.
 */
@Module({
  imports: [CacheModule, AuthModule, AuthzModule],
  providers: [FinanceResolver, FinanceService],
  exports: [FinanceService],
})
export class FinanceModule {}
