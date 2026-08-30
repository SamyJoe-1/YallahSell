import { Global, Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { CacheModule } from '../cache/cache.module';
import { AuthzModule } from '../authz/authz.module';
import { AuthModule } from '../auth/auth.module';
import { NotificationsService } from './notifications.service';
import { NotificationsBus } from './notifications.bus';
import { NotificationsResolver } from './notifications.resolver';
import { NotificationsController } from './notifications.controller';
import { StockBandService } from './stock-band.service';

/**
 * @Global, for the same reason ActivityModule is.
 *
 * Orders, products, users, banners and collections all emit, so the alternative
 * is importing this into every feature module forever — and the one that
 * forgets is a section whose events silently never reach anybody. Unlike a
 * missing audit line, that failure is invisible until a user asks why they were
 * not told.
 */
@Global()
@Module({
  // AuthModule for TokenService — both guards on this module's surface
  // (GqlAuthGuard on the resolver, HttpAuthGuard on the SSE controller) verify
  // the access token with it. This is NOT a cycle: AuthModule does not import
  // this one, it reaches NotificationsService through the @Global registry.
  imports: [PrismaModule, CacheModule, AuthzModule, AuthModule],
  providers: [
    NotificationsService,
    NotificationsBus,
    StockBandService,
    NotificationsResolver,
  ],
  controllers: [NotificationsController],
  exports: [NotificationsService, NotificationsBus, StockBandService],
})
export class NotificationsModule {}
