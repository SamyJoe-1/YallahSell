import { Module } from '@nestjs/common';
import { CacheModule } from '../cache/cache.module';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { ExportModule } from '../export/export.module';
import { StockReportResolver } from './stock-report.resolver';
import { StockReportService } from './stock-report.service';
import { StockReportExportService } from './stock-report-export.service';
import { StockReportExportController } from './stock-report.export.controller';
import { HasOrdersSyncService } from './has-orders-sync.service';
import { MyProductsSkusService } from './my-products-skus.service';

/**
 * Stock Management (Reports section) — two paginated table views over one shared
 * filter.
 *
 * Read-only SQL over `product_skus` / `order_stock_moves` / `activity_log`,
 * behind the SHARED `reports` cache namespace (already bumped by every order
 * write; `AdminProductService.adjustStock` bumps it too) and the
 * `reports.view` / `reports.viewOwn` grants — no new permission.
 *
 * Owns exactly ONE table of its own: `my_products_skus` (059), a merchant's
 * "have I touched this SKU" roster — see `MyProductsSkusService`, which also
 * runs the daily catch-up sync for it (no cron infra exists yet in this
 * codebase; a self-contained timer, scoped entirely to this module).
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
    MyProductsSkusService,
    HasOrdersSyncService,
  ],
  exports: [StockReportService],
})
export class StockReportModule {}
