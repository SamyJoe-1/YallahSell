import { Module } from '@nestjs/common';
import { NextRevalidateService } from './next-revalidate.service';
import { StorefrontPublisherService } from './storefront-publisher.service';

/**
 * The storefront-invalidation pair, split out of `CacheAdminModule`.
 *
 * `CacheAdminModule` imports CatalogModule (for the re-warm hook) and
 * AuthModule/AuthzModule (for its resolver's guards). The mutation services
 * that now need to publish to the storefront live inside those very modules,
 * so importing CacheAdminModule from them would close a dependency cycle.
 *
 * This module depends on nothing but ConfigService (@Global), which is what
 * makes it safe to import from anywhere that writes.
 */
@Module({
  providers: [NextRevalidateService, StorefrontPublisherService],
  exports: [NextRevalidateService, StorefrontPublisherService],
})
export class StorefrontModule {}
