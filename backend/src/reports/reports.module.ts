import { Module } from '@nestjs/common';
import { CacheModule } from '../cache/cache.module';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { ExportModule } from '../export/export.module';
import { ReportsResolver } from './reports.resolver';
import { ReportsService } from './reports.service';
import { ReportsExportService } from './report-export.service';
import { ReportsExportController } from './reports.export.controller';

/**
 * Reports section — the money view, wired to real order data.
 *
 * Its own module: it owns no tables, only read-only aggregate SQL over
 * `orders` / `order_items` / `order_fees`, behind its own cache namespace and
 * its own grant (`reports.view`). The only coupling into the rest of the app is
 * the order write paths calling `bumpVersion('reports')` beside their existing
 * counts-cache bump (see orders.cache.ts REPORTS_CACHE_NS) — no import needed.
 *
 * ExportModule → `PdfDocumentService` for the server-side PDF. PrismaModule is
 * @Global (CatalogPrismaService); CacheModule → CacheService; AuthModule → the
 * guards' TokenService; AuthzModule → PermissionsGuard.
 */
@Module({
  imports: [CacheModule, AuthModule, AuthzModule, ExportModule],
  controllers: [ReportsExportController],
  providers: [ReportsResolver, ReportsService, ReportsExportService],
  exports: [ReportsService],
})
export class ReportsModule {}
