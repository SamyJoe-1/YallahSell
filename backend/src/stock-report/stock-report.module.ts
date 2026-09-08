import { Module } from '@nestjs/common';
import { CacheModule } from '../cache/cache.module';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { ExportModule } from '../export/export.module';
import { StockReportResolver } from './stock-report.resolver';
import { StockReportService } from './stock-report.service';
import { StockReportExportService } from './stock-report-export.service';
import { StockReportExportController } from './stock-report.export.controller';

/**
 * Stock Management (Reports section) — two paginated table views over one shared
 * filter.
 *
 * Owns no tables: read-only SQL over `product_skus` / `order_stock_moves` /
 * `activity_log`, behind the SHARED `reports` cache namespace (already bumped by
 * every order write; `AdminProductService.adjustStock` bumps it too) and the
 * `reports.view` / `reports.viewOwn` grants — no new permission.
 *
 * ExportModule → `PdfDocumentService`; PrismaModule is @Global
 * (CatalogPrismaService); CacheModule → CacheService; AuthModule → the guards'
 * TokenService; AuthzModule → PermissionsGuard.
 */
@Module({
  imports: [CacheModule, AuthModule, AuthzModule, ExportModule],
  controllers: [StockReportExportController],
  providers: [
    StockReportResolver,
    StockReportService,
    StockReportExportService,
  ],
  exports: [StockReportService],
})
export class StockReportModule {}
