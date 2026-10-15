import { Module } from '@nestjs/common';
import { CacheModule } from '../cache/cache.module';
import { AuthModule } from '../auth/auth.module';
import { AuthzModule } from '../authz/authz.module';
import { BlogPublicResolver } from './blog.public.resolver';
import { BlogAdminResolver } from './blog.admin.resolver';
import { BlogPublicService } from './blog.public.service';
import { BlogAdminService } from './blog.admin.service';
import { BlogAnalyticsService } from './blog.analytics.service';
import { BlogPublisherService } from './blog.publisher.service';
import { BlogSchedulerService } from './blog.scheduler.service';
import { BlogBeaconController } from './blog.beacon.controller';
import { BlogPublicGuard, BlogThrottleService } from './blog.throttle';

/**
 * Blog — the public blog at yallahsell.com/blog + its separate admin dashboard.
 *
 * Data: `yallahsell_blog` via BlogPrismaService (global PrismaModule). The
 * only crossing into the main DB is reading the author's display name once,
 * at post creation (PrismaService).
 *
 * Surfaces:
 *   BlogPublicResolver   unauthenticated, rate-limited, cache-first
 *   BlogAdminResolver    GqlAuthGuard + `blog.*` permissions
 *   BlogBeaconController POST /blog-api/e — first-party analytics
 */
@Module({
  imports: [CacheModule, AuthModule, AuthzModule],
  controllers: [BlogBeaconController],
  providers: [
    BlogPublicResolver,
    BlogAdminResolver,
    BlogPublicService,
    BlogAdminService,
    BlogAnalyticsService,
    BlogPublisherService,
    BlogSchedulerService,
    BlogThrottleService,
    BlogPublicGuard,
  ],
})
export class BlogModule {}
