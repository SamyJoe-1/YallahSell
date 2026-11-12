import { Module } from '@nestjs/common';
import { CacheModule } from '../cache/cache.module';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { ExportModule } from '../export/export.module';
import { InsightsResolver } from './insights.resolver';
import { InsightsService } from './insights.service';
import { InsightsExportService } from './insights-export.service';
import { InsightsExportController } from './insights.export.controller';

/**
 * Insights section — the operational view, wired to real order data.
 *
 * Its own module beside Reports, and deliberately NOT a second resolver inside
 * ReportsModule: the two answer different questions over the same rows, they
 * cache under different namespaces (a logged call invalidates one and not the
 * other), and folding them together would make every call-center write throw
 * away every cached money report.
 *
 * It owns no tables — read-only aggregate SQL over `orders` / `order_contacts`
 * / `products`, reusing the Reports scope helpers (`reports.sql.ts`,
 * `reports.range.ts`) so the two pages can never disagree about what a window
 * or a filter means. Grants are shared too (`reports.view` / `reports.viewOwn`).
 *
 * The order + contact write paths bump `INSIGHTS_CACHE_NS` beside their
 * existing counts bump (see orders.cache.ts) — no import needed.
 */
@Module({
  imports: [CacheModule, AuthModule, AuthzModule, ExportModule],
  controllers: [InsightsExportController],
  providers: [InsightsResolver, InsightsService, InsightsExportService],
  exports: [InsightsService],
})
export class InsightsModule {}
