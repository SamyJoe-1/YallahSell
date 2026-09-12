import { Module } from '@nestjs/common';
import { CacheModule } from '../cache/cache.module';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { ExportModule } from '../export/export.module';
import { AgentsPerformanceResolver } from './agents-performance.resolver';
import { AgentsPerformanceService } from './agents-performance.service';
import { AgentsPerformanceExportService } from './agents-performance-export.service';
import { AgentsPerformanceExportController } from './agents-performance.export.controller';

/**
 * Agent performance section — the roster view, beside Reports and Insights.
 *
 * Reuses the Reports scope helpers and shared `ReportFilterInput`/grants, and
 * owns no tables — read-only aggregate SQL over `orders` / `order_contacts`.
 * The order + contact write paths bump `AGENT_PERF_CACHE_NS` beside their
 * existing bumps (see orders.cache.ts) — no import needed.
 */
@Module({
  imports: [CacheModule, AuthModule, AuthzModule, ExportModule],
  controllers: [AgentsPerformanceExportController],
  providers: [
    AgentsPerformanceResolver,
    AgentsPerformanceService,
    AgentsPerformanceExportService,
  ],
  exports: [AgentsPerformanceService],
})
export class AgentsPerformanceModule {}
