import {
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { Prisma, PrismaClient } from './catalog/generated';
import { perfContext } from '../perf/perf-log';

/**
 * Second Prisma client — the CATALOG tables.
 *
 * These tables used to live in a separate database (`e_global_trading`) shared
 * with the two e-global projects. They were cloned into `clickshare-v2` so this
 * app owns its data outright: nothing here can be broken by a schema change on
 * the e-global side. The clone is a COPY, not a link — edits made in the
 * e-global dashboard do NOT appear here, and vice versa.
 *
 * Why a separate client even though it is now one database (CLAUDE.md §5):
 *   Two clients keep two pools. That isolation is the point — see below. It
 *   also keeps the catalog schema reviewed and migrated on its own track,
 *   independent of the auth schema, and leaves the door open to splitting the
 *   catalog back onto its own host without touching a single call site.
 *   Anything needing both slices joins in the resolver layer, batched — never
 *   row-by-row across two pools.
 *
 * Pool sizing (`connectionLimit: 20` vs the auth client's 10):
 *   This is the public, unauthenticated catalog. It absorbs crawler traffic and
 *   anonymous browsing, so its read concurrency is expected to exceed the auth
 *   database's by a wide margin. The two pools are separate on purpose: a spike
 *   in catalog browsing must not be able to starve login of connections. That
 *   isolation is the main operational reason to keep them apart, and it still
 *   holds now that both clients address the same database.
 *
 * Read-only by contract:
 *   Nothing in the public products app writes here. Content changes come from
 *   the existing admin dashboard. Give the credentials in CATALOG_DATABASE_URL
 *   SELECT-only grants in production — the cheapest possible guarantee that a
 *   bug in a public, unauthenticated surface cannot mutate the catalog.
 */
@Injectable()
export class CatalogPrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private static readonly logger = new Logger(CatalogPrismaService.name);

  constructor(config: ConfigService) {
    // NOT getOrThrow: throwing here happens during DI construction and kills
    // the entire application, auth included. The catalog is a read-only public
    // subsystem — if it cannot be configured it must fail loudly and locally,
    // never take the API down with it.
    const raw = config.get<string>('catalogDatabaseUrl') ?? '';
    if (!raw) {
      CatalogPrismaService.logger.error(
        'CATALOG_DATABASE_URL is not set and could not be derived from ' +
          'DATABASE_URL — the product catalog will be unavailable.',
      );
    }
    const url = new URL(raw || 'mysql://invalid@127.0.0.1:3306/_unset');
    // Same IPv4 pin as the auth client: on Windows `localhost` resolves to ::1,
    // where MySQL usually is not listening.
    const host = url.hostname === 'localhost' ? '127.0.0.1' : url.hostname;
    super({
      adapter: new PrismaMariaDb({
        host,
        port: url.port ? Number(url.port) : 3306,
        user: decodeURIComponent(url.username),
        password: decodeURIComponent(url.password),
        database: decodeURIComponent(url.pathname.replace(/^\//, '')),
        connectionLimit: 20,
      }),
      log: [{ emit: 'event', level: 'query' }],
    });
  }

  async onModuleInit(): Promise<void> {
    // Feed the same perf log as the auth client so a single GraphQL request
    // shows its queries against BOTH databases in one timeline — otherwise
    // cross-database N+1 is invisible in the very tool built to catch it.
    (this as PrismaClient<Prisma.PrismaClientOptions, 'query'>).$on(
      'query',
      (e: Prisma.QueryEvent) => {
        perfContext.recordQuery(`[catalog] ${e.query}`, e.duration);
      },
    );
    // Connect failure is logged, not thrown: MySQL being down or the catalog
    // schema being absent must degrade the catalog, not block startup.
    try {
      await this.$connect();
      CatalogPrismaService.logger.log('Catalog Prisma connected');
    } catch (e) {
      CatalogPrismaService.logger.error(
        `Catalog database unavailable — catalog queries will fail: ${(e as Error).message}`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
