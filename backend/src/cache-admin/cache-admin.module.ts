import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { CatalogModule } from '../catalog/catalog.module';
import { CacheAdminService } from './cache-admin.service';
import { CacheAdminResolver } from './cache-admin.resolver';
import { NextRevalidateService } from './next-revalidate.service';

/**
 * Cache administration — inspect and flush every Redis slice the system owns.
 *
 * Depends on CatalogModule for the re-warm hook (the flush rebuilds the
 * homepage documents before anything downstream can ask for them), and on
 * AuthModule/AuthzModule for the resolver's guards (GqlAuthGuard needs
 * TokenService). CacheModule and PrismaModule are @Global, so CacheService is
 * injectable without an explicit import.
 *
 * Kept separate from `cache/` on purpose: `cache/` is the primitive every
 * service depends on, and importing an admin surface into that dependency
 * graph would put the catalog re-warm behind everything that merely wants to
 * read a key.
 */
@Module({
  imports: [AuthModule, AuthzModule, CatalogModule],
  providers: [CacheAdminService, CacheAdminResolver, NextRevalidateService],
  exports: [CacheAdminService],
})
export class CacheAdminModule {}
