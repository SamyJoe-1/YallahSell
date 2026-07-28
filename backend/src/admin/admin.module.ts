import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { CacheModule } from '../cache/cache.module';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { AdminResolver } from './admin.resolver';
import { AdminUsersService } from './admin.users.service';
import { AdminCatalogService } from './admin.catalog.service';
import { AdminAccessService } from './admin.access.service';
import { AdminExportService } from './admin.export.service';
import { AdminCountService } from './admin.count.service';
import { AdminMutationsService } from './admin.mutations.service';
import { AdminExportController } from './admin.export.controller';

/**
 * Admin read surface: every list screen in the dashboard, plus their exports.
 *
 * Read-only by design at this stage. Create/edit land as a separate module so
 * that a mutation bug can never take the lists down with it — the screens
 * people use to diagnose a problem must not share a failure domain with the
 * screens that cause one.
 */
@Module({
  imports: [PrismaModule, CacheModule, AuthModule, AuthzModule],
  controllers: [AdminExportController],
  providers: [
    AdminResolver,
    AdminUsersService,
    AdminCatalogService,
    AdminAccessService,
    AdminExportService,
    AdminCountService,
    AdminMutationsService,
  ],
})
export class AdminModule {}
