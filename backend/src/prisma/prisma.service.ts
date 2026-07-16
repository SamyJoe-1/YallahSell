import {
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '@prisma/client';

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
        connectionLimit: 10,
      }),
    });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
    PrismaService.logger.log('Prisma connected (MySQL via MariaDB adapter)');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
