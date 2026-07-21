import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { GraphQLModule } from '@nestjs/graphql';
import { ApolloDriver, ApolloDriverConfig } from '@nestjs/apollo';
import { join } from 'node:path';
import configuration from './config/configuration';
import { formatGraphqlError } from './common/graphql/format-error';
import { diagnosticsPlugin } from './common/graphql/diagnostics.plugin';
import { perfPlugin } from './common/graphql/perf.plugin';
import { PerfModule } from './perf/perf.module';
import { SettingsModule } from './settings/settings.module';
import { PrismaModule } from './prisma/prisma.module';
import { CacheModule } from './cache/cache.module';
import { MailModule } from './mail/mail.module';
import { NotificationsModule } from './notifications/notifications.module';
import { AuthzModule } from './authz/authz.module';
import { OtpModule } from './otp/otp.module';
import { AuthModule } from './auth/auth.module';
import { CatalogModule } from './catalog/catalog.module';
import { CacheAdminModule } from './cache-admin/cache-admin.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
    }),
    GraphQLModule.forRoot<ApolloDriverConfig>({
      driver: ApolloDriver,
      autoSchemaFile: join(process.cwd(), 'src/schema.gql'),
      sortSchema: true,
      playground: false,
      introspection: true,
      context: ({ req, res }: { req: unknown; res: unknown }) => ({ req, res }),
      formatError: formatGraphqlError,
      plugins: [diagnosticsPlugin, perfPlugin],
    }),
    PrismaModule,
    CacheModule,
    MailModule,
    NotificationsModule,
    AuthzModule,
    OtpModule,
    AuthModule,
    SettingsModule,
    CatalogModule,
    CacheAdminModule,
    PerfModule,
  ],
})
export class AppModule {}
