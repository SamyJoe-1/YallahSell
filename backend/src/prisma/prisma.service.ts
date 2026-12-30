import {
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { Prisma, PrismaClient } from '@prisma/client';
import { perfContext } from '../perf/perf-log';

/**
 * Prisma 7 requires a driver adapter. We build a MariaDB/MySQL adapter from the
 * DATABASE_URL and pass it to PrismaClient. Connection pooling is handled by the
 * adapter (connectionLimit) — the app stays stateless and horizontally scalable.
 */
@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private static readonly logger = new Logger(PrismaService.name);

  constructor(config: ConfigService) {
    const raw = config.getOrThrow<string>('databaseUrl');
    const url = new URL(raw);
    // Force IPv4: on Windows `localhost` often resolves to ::1, where XAMPP
    // MySQL isn't listening (it binds 127.0.0.1 / 0.0.0.0 only).
    const host = url.hostname === 'localhost' ? '127.0.0.1' : url.hostname;
    super({
      adapter: new PrismaMariaDb({
        host,
        port: url.port ? Number(url.port) : 3306,
        user: decodeURIComponent(url.username),
        password: decodeURIComponent(url.password),
        database: decodeURIComponent(url.pathname.replace(/^\//, '')),
        // MySQL 8 defaults to caching_sha2_password; without TLS the driver
        // needs this to fetch the server's RSA key, otherwise every connect
        // fails and surfaces only as a "pool timeout".
        allowPublicKeyRetrieval: true,
        connectionLimit: 10,
        prepareCacheLength: config.get<number>('dbPrepareCache') ?? 0,
        acquireTimeout: 30000,
      }),
      // Emit query events for the perf log (SQL text + duration). Parameter
      // values are available on the event but deliberately never read (§7).
      log: [{ emit: 'event', level: 'query' }],
    });
  }

  async onModuleInit(): Promise<void> {
    // Feed the perf log: runs in the caller's async context, so queries land
    // in the AsyncLocalStorage store of the GraphQL request that issued them.
    // perfContext.recordQuery is a no-op outside a request (background polls).
    (this as PrismaClient<Prisma.PrismaClientOptions, 'query'>).$on(
      'query',
      (e: Prisma.QueryEvent) => {
        perfContext.recordQuery(e.query, e.duration);
      },
    );
    await this.$connect();
    PrismaService.logger.log('Prisma connected (MySQL via MariaDB adapter)');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
