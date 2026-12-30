import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { Prisma, PrismaClient } from './blog/generated';
import { perfContext } from '../perf/perf-log';

/**
 * Third Prisma client — the BLOG database (`yallahsell_blog`).
 *
 * Unlike CatalogPrismaService this IS a second database (see
 * prisma/blog/migrations/001 for why that is safe here and was not for the
 * catalog: zero shared rows, zero cross-DB joins). Connection string:
 * BLOG_DATABASE_URL, else DATABASE_URL's server + `/yallahsell_blog` — so a
 * deployment that runs both on one MySQL needs no new secret.
 *
 * Own pool (12): the blog's public reads are mostly absorbed by ISR + Redis,
 * and its analytics writes are batched, so a crawler storm on the blog can
 * never take connections from login or orders.
 *
 * Fails SOFT on connect, like the catalog: a missing blog DB degrades the blog,
 * never the commerce platform's boot.
 */
@Injectable()
export class BlogPrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private static readonly logger = new Logger(BlogPrismaService.name);

  static resolveUrl(blogUrl: string | undefined, mainUrl: string): URL {
    if (blogUrl) return new URL(blogUrl);
    const u = new URL(mainUrl || 'mysql://invalid@127.0.0.1:3306/_unset');
    u.pathname = '/yallahsell_blog';
    return u;
  }

  constructor(config: ConfigService) {
    const url = BlogPrismaService.resolveUrl(
      process.env.BLOG_DATABASE_URL,
      config.get<string>('databaseUrl') ?? '',
    );
    const host = url.hostname === 'localhost' ? '127.0.0.1' : url.hostname;
    super({
      adapter: new PrismaMariaDb({
        host,
        port: url.port ? Number(url.port) : 3306,
        user: decodeURIComponent(url.username),
        password: decodeURIComponent(url.password),
        database: decodeURIComponent(url.pathname.replace(/^\//, '')),
        allowPublicKeyRetrieval: true,
        connectionLimit: 12,
        prepareCacheLength: config.get<number>('dbPrepareCache') ?? 0,
        // UTC session — see CatalogPrismaService for the +3h bug this prevents.
        timezone: 'Etc/UTC',
      }),
      log: [{ emit: 'event', level: 'query' }],
    });
  }

  async onModuleInit(): Promise<void> {
    (this as PrismaClient<Prisma.PrismaClientOptions, 'query'>).$on(
      'query',
      (e: Prisma.QueryEvent) => {
        perfContext.recordQuery(`[blog] ${e.query}`, e.duration);
      },
    );
    try {
      await this.$connect();
      BlogPrismaService.logger.log('Blog Prisma connected');
    } catch (e) {
      BlogPrismaService.logger.error(
        `Blog database unavailable — blog queries will fail: ${(e as Error).message}`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
