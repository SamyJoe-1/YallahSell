import { timingSafeEqual } from 'node:crypto';
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { GqlExecutionContext } from '@nestjs/graphql';
import { CacheService } from '../cache/cache.service';
import { AppException } from '../common/errors/app.exception';
import { ErrorCode } from '../common/errors/error-codes';
import { requestMeta } from '../auth/decorators/current-user.decorator';

/**
 * Per-IP fixed-window limits for the blog's PUBLIC surface.
 *
 * LAYERING — this is the app layer only. Volumetric DDoS and the WAF belong at
 * the edge (Cloudflare, see blog/docs/SECURITY.md): by the time a flood reaches
 * Node the bandwidth is already spent. What this layer stops is the cheap
 * application abuse an edge rule can't see: scraping the GraphQL feed, search
 * hammering (FULLTEXT is the most expensive public query), beacon stuffing to
 * inflate analytics.
 *
 * The blog's own Next server calls the API on EVERY render from one IP; it
 * proves itself with `x-blog-internal` (shared secret, constant-time compare)
 * and is exempt. Without that exemption the first crawler burst against the
 * blog would rate-limit the blog's own server and 500 every page.
 *
 * Redis down ⇒ incrWindow returns 0 ⇒ FAILS OPEN (reads stay up; edge limits
 * still apply). Never used for anything where failing open is unsafe.
 */
export const BLOG_LIMIT_KEY = 'blog_rate_limit';
/** @BlogLimit(bucket, maxPerMinute) on a public blog resolver. */
export const BlogLimit = (bucket: string, perMinute: number) =>
  SetMetadata(BLOG_LIMIT_KEY, { bucket, perMinute });

export function isInternalCaller(headers: Record<string, unknown>): boolean {
  const secret = process.env.BLOG_INTERNAL_TOKEN;
  const got = headers['x-blog-internal'];
  if (!secret || typeof got !== 'string' || got.length !== secret.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(secret));
}

@Injectable()
export class BlogThrottleService {
  private readonly logger = new Logger(BlogThrottleService.name);
  constructor(private readonly cache: CacheService) {}

  /** true = allowed. */
  async allow(bucket: string, ip: string | undefined, perMinute: number): Promise<boolean> {
    if (!ip) return true;
    const minute = Math.floor(Date.now() / 60_000);
    const n = await this.cache.incrWindow(`rl:blog:${bucket}:${ip}:${minute}`, 61);
    if (n > perMinute) {
      // Log once per window, not once per rejected request (a flood would
      // otherwise become a log flood).
      if (n === perMinute + 1) this.logger.warn(`Blog rate limit: bucket=${bucket} ip=${ip}`);
      return false;
    }
    return true;
  }
}

@Injectable()
export class BlogPublicGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly throttle: BlogThrottleService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const cfg = this.reflector.get<{ bucket: string; perMinute: number } | undefined>(
      BLOG_LIMIT_KEY,
      context.getHandler(),
    );
    if (!cfg) return true;
    const req = GqlExecutionContext.create(context).getContext<{
      req: Parameters<typeof requestMeta>[0];
    }>().req;
    if (!req || isInternalCaller(req.headers)) return true;
    const { ip } = requestMeta(req);
    if (!(await this.throttle.allow(cfg.bucket, ip, cfg.perMinute))) {
      throw new AppException(
        // RATE_LIMITED maps to HTTP 429 in AppExceptionFilter.
        ErrorCode.RATE_LIMITED,
        'Too many requests — slow down and try again in a minute.',
      );
    }
    return true;
  }
}
