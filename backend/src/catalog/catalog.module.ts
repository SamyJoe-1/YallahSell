import { Module, OnModuleInit } from '@nestjs/common';
import { CatalogService } from './catalog.service';
import { CatalogSearchService } from './catalog.search.service';
import { CatalogProductService } from './catalog.product.service';
import { CatalogServiceRequestService } from './catalog.service-request.service';
import { CatalogSectionsService } from './catalog.sections.service';
import { CatalogCountsService } from './catalog.counts.service';
import { ProductStatusService } from './product-status.service';
import { CatalogResolver } from './catalog.resolver';
import { StorefrontModule } from '../cache-admin/storefront.module';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { CatalogShuffleService } from './catalog.shuffle.service';
import { CatalogShuffleResolver } from './catalog.shuffle.resolver';

/**
 * Public product catalog.
 *
 * Depends on no auth module: this surface is anonymous by design. PrismaModule
 * is @Global, so both CatalogPrismaService and PrismaService are injectable
 * here. Both address the SAME database — the two clients differ only in their
 * connection pool (see CatalogPrismaService).
 */
@Module({
  imports: [StorefrontModule, AuthModule, AuthzModule],
  providers: [
    CatalogService,
    CatalogSearchService,
    CatalogProductService,
    CatalogServiceRequestService,
    CatalogSectionsService,
    CatalogCountsService,
    CatalogResolver,
    CatalogShuffleService,
    CatalogShuffleResolver,
    ProductStatusService,
  ],
  exports: [ProductStatusService, CatalogService, CatalogSearchService],
})
export class CatalogModule implements OnModuleInit {
  constructor(private readonly sections: CatalogSectionsService) {}

  async onModuleInit(): Promise<void> {
    // Idempotent: seeds the default rail configuration so a fresh install
    // renders a homepage instead of an empty one, without ever overwriting a
    // value an admin has already set.
    await this.sections.ensureSeeded();
  }
}
