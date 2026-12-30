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
 * Second Prisma client — the CATALOG tables. ONE DATABASE, TWO POOLS.
 *
 * There is no second database and no second connection string. This client
 * reads the same `DATABASE_URL` as PrismaService; the only thing that is
 * "separate" here is the connection pool.
 *
 * History, so nobody re-introduces the split: the catalog tables once lived in
 * `e_global_trading`, a database shared with the two e-global projects. They
 * were cloned into the main database, and for a while a `CATALOG_DATABASE_URL`
 * env var still pointed at the old copy. That copy then DRIFTED — it silently
 * accumulated migrations (011-015) the main database never received, and a
 * one-character typo in the env var (`ee_` for `e_`) pointed the whole catalog
 * at a database that did not exist, which no code path could detect because
 * this client is designed to fail soft. Both failure modes came from having a
 * second datasource at all. There is now exactly one.
 *
 * Why a separate CLIENT for one database (CLAUDE.md §5):
 *   Pool isolation. This is the public, unauthenticated catalog: it absorbs
 *   crawler traffic and anonymous browsing, so its read concurrency is
 *   expected to exceed auth's by a wide margin. A spike in catalog browsing
 *   must not be able to starve login of connections — hence `connectionLimit:
 *   20` here against the auth client's 10, on two independent pools.
 *   It also keeps the catalog schema on its own reviewed, hand-applied
 *   migration track (prisma/catalog/migrations), independent of the auth
 *   schema's `prisma migrate` history.
 *
 * Read-only by contract:
 *   Nothing in the public products app writes here. Content changes come from
 *   the admin dashboard.
 */
@Injectable()
export class CatalogPrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private static readonly logger = new Logger(CatalogPrismaService.name);

  constructor(config: ConfigService) {
    // The same one database as PrismaService. NOT getOrThrow: throwing here
    // happens during DI construction and would kill the entire application,
    // auth included. In practice PrismaService already throws on a missing
    // DATABASE_URL, so this branch is belt-and-braces.
    const raw = config.get<string>('databaseUrl') ?? '';
    if (!raw) {
      CatalogPrismaService.logger.error(
        'DATABASE_URL is not set — the product catalog will be unavailable.',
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
        allowPublicKeyRetrieval: true, // MySQL 8 caching_sha2_password w/o TLS
        connectionLimit: 20,
        prepareCacheLength: config.get<number>('dbPrepareCache') ?? 0,
        // Pin the connection session to UTC. Without this the mariadb driver
        // defaults to `timezone: 'local'`: it reads a `TIMESTAMP` column's
        // civil value in the SERVER's session zone (here SYSTEM = +03:00) and
        // hands it to Prisma tagged `Z` WITHOUT converting — so every
        // `createdAt` came back three hours in the future. `Date.now() - that`
        // was then negative for every row, and the notification panel rendered
        // "now" (previously "0s") for everything ever created.
        //
        // Safe with no data migration because every datetime column in the
        // catalog schema is `TIMESTAMP` (stored internally as UTC); only the
        // wire representation changes. `Etc/UTC`, not `UTC`, so the driver
        // issues `SET time_zone='+00:00'` rather than depending on the server
        // having the named-zone tables loaded.
        timezone: 'Etc/UTC',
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
