import { Module } from '@nestjs/common';
import { CacheModule } from '../cache/cache.module';
import { AuthModule } from '../auth/auth.module';
import { AdminExportService } from '../admin/admin.export.service';
import {
  AdminExportController,
  ExportLinkController,
} from '../admin/admin.export.controller';
import { PdfDocumentService } from './pdf-document.service';

/**
 * The export job engine, factored out of AdminModule so any section can drive
 * it — Orders is the second consumer (see OrdersResolver.ordersStartExport).
 *
 * `AdminExportService` is a Redis-backed async job runner (register → poll →
 * download-once); it carries NO section-specific logic. The per-kind column
 * sets and page fetchers live in each resolver, which is what keeps a sheet the
 * same projection as its screen and behind the same permission.
 *
 * The service/controller files stay under `admin/` deliberately: renaming the
 * class would ripple through AdminResolver and the download route for no
 * behavioural gain. The module boundary is the thing that had to move.
 */
@Module({
  // AuthModule: the download route's `HttpAuthGuard` needs `TokenService`.
  imports: [CacheModule, AuthModule],
  controllers: [AdminExportController, ExportLinkController],
  providers: [AdminExportService, PdfDocumentService],
  exports: [AdminExportService, PdfDocumentService],
})
export class ExportModule {}
