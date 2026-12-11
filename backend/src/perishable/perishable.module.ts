import { Module } from '@nestjs/common';
import { StorefrontModule } from '../cache-admin/storefront.module';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { PerishableResolver } from './perishable.resolver';
import { PerishableService } from './perishable.service';
import { PerishableTickService } from './perishable.tick';

/** CatalogPrismaService and CacheService come from their @Global modules. */
@Module({
  imports: [StorefrontModule, AuthModule, AuthzModule],
  providers: [PerishableService, PerishableTickService, PerishableResolver],
  exports: [PerishableService],
})
export class PerishableModule {}
