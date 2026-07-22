import {
  Controller,
  Get,
  Header,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';

/**
 * Container health endpoints.
 *
 * TWO endpoints, deliberately, because they answer two different questions and
 * conflating them is how a fleet restart-loops itself into an outage:
 *
 *  - GET /health  — LIVENESS. "Is this process still able to serve?" It touches
 *    nothing external. This is what Docker's HEALTHCHECK and any restart policy
 *    must use. A liveness probe that pings MySQL will kill every container in
 *    the fleet the moment the database has a two-second hiccup — the one time
 *    you least want N cold starts hammering a struggling database.
 *
 *  - GET /ready   — READINESS. "Should traffic be routed here right now?" This
 *    one does check the dependencies, so a deploy can wait for the API to be
 *    genuinely usable before the proxy sends the first request. Never wire this
 *    to a restart policy.
 *
 * Both are unauthenticated (a probe cannot hold a token) and therefore leak
 * nothing: no versions, no hostnames, no connection strings — only up/down per
 * dependency, which an attacker can determine anyway by sending a query.
 */
export interface ReadinessReport {
  status: 'ready' | 'degraded';
  db: boolean;
  catalogDb: boolean;
  redis: boolean;
}

@Controller()
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogPrismaService,
    private readonly cache: CacheService,
  ) {}

  @Get('health')
  @Header('cache-control', 'no-store')
  liveness(): { status: 'ok' } {
    return { status: 'ok' };
  }

  @Get('ready')
  @Header('cache-control', 'no-store')
  async readiness(): Promise<ReadinessReport> {
    const [db, catalogDb] = await Promise.all([
      this.ping(() => this.prisma.$queryRaw`SELECT 1`),
      this.ping(() => this.catalog.$queryRaw`SELECT 1`),
    ]);

    // Redis being down is a capacity problem, not a correctness one: reads fall
    // through to MySQL (§5.1 degradation). It is reported, but it does not make
    // the instance unfit to serve — pulling every container out of the pool
    // because the cache blinked would turn a slow site into a dead one.
    const redis = this.cache.isUp;
    const report: ReadinessReport = {
      status: db && catalogDb ? 'ready' : 'degraded',
      db,
      catalogDb,
      redis,
    };

    // 503, not 200-with-a-sad-body: a proxy reads the status line, not the JSON.
    // Returning 200 while MySQL is unreachable is how a broken instance keeps
    // receiving traffic through a deploy.
    if (report.status !== 'ready') throw new ServiceUnavailableException(report);
    return report;
  }

  /**
   * A probe that can hang is not a probe. Without the ceiling, a database that
   * accepts the TCP connection and then stops answering leaves the readiness
   * request pending until the orchestrator's own timeout — by which point the
   * deploy has already stalled with no signal as to why.
   */
  private async ping(run: () => Promise<unknown>): Promise<boolean> {
    try {
      await Promise.race([
        run(),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('probe timeout')), 2000).unref(),
        ),
      ]);
      return true;
    } catch {
      return false;
    }
  }
}
