import { Module } from '@nestjs/common';
import { CacheModule } from '../cache/cache.module';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { OperationPerformanceResolver } from './operation-performance.resolver';
import { OperationPerformanceService } from './operation-performance.service';

/**
 * Operation Performance section — how long each order leg takes.
 *
 * Owns no tables: read-only aggregates over the 095 stage clocks on `orders`,
 * reusing the Reports scope helpers so the window and filters mean exactly
 * what they mean on /reports and /insights. Cache keys ride `ver:reports` +
 * `ver:opperf` (see the service) — the order write paths need no import.
 */
@Module({
  imports: [CacheModule, AuthModule, AuthzModule],
  providers: [OperationPerformanceResolver, OperationPerformanceService],
})
export class OperationPerformanceModule {}
