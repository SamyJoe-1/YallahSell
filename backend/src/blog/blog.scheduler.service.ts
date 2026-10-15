import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { CacheService } from '../cache/cache.service';
import { BlogAdminService } from './blog.admin.service';

/**
 * Publishes scheduled posts when their time comes.
 *
 * Why a promotion job and not `published_at <= NOW()` in every read: that
 * predicate is clock-derived, and a cached feed would keep hiding a post that
 * became due after the cache was filled (§5.1 "clock-derived fields are
 * computed outside the cache"). Promoting the row turns time into a WRITE,
 * which bumps the cache like every other write.
 *
 * Not a blind timer (§5.1): each tick is one indexed query
 * (ix_blog_posts_schedule) and does nothing — no bump — when nothing is due.
 * A 50s Redis lock keeps N instances from all running it; the UPDATE is
 * itself conditional on `status='scheduled'`, so even a lock failure cannot
 * double-apply.
 */
@Injectable()
export class BlogSchedulerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BlogSchedulerService.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly cache: CacheService,
    private readonly admin: BlogAdminService,
  ) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.tick(), 60_000);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(): Promise<void> {
    try {
      const minute = Math.floor(Date.now() / 60_000);
      if (!(await this.cache.setNx(`blog:sched:${minute}`, '1', 50))) return;
      const n = await this.admin.publishDue();
      if (n) this.logger.log(`Published ${n} scheduled blog post(s)`);
    } catch (e) {
      this.logger.error(`Blog scheduler tick failed: ${(e as Error).message}`);
    }
  }
}
