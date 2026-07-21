import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface RevalidateOutcome {
  attempted: boolean;
  ok: boolean;
  tags: string[];
  detail: string;
}

/**
 * Second cache tier: the Next.js storefront's own data cache.
 *
 * WHY THIS EXISTS
 * ---------------
 * Redis is not the only thing between MySQL and a visitor. `products-frontend`
 * caches its GraphQL responses with `next: { revalidate }` and renders the
 * homepage with `export const revalidate = 60`. Flush Redis after a manual SQL
 * edit and the storefront still serves its own copy for the rest of that
 * window — the operator sees "cache flushed ✓" and stale data on the site, and
 * concludes the flush is broken. So a flush that stops at Redis is a flush
 * that lies.
 *
 * WHY THIS IS SAFE UNDER PRODUCTION TRAFFIC
 * ------------------------------------------
 * `revalidateTag` does not evict — it marks entries stale. Next keeps serving
 * the existing render while it regenerates in the background, and dedupes
 * concurrent regeneration per route. No visitor waits, and there is no
 * stampede. The one real hazard is regenerating against a COLD Redis, which
 * would push that rebuild onto MySQL — which is exactly why the admin service
 * calls this only AFTER the Redis flush and the re-warm have completed. Order
 * is the whole safety argument; see CacheAdminService.flush.
 *
 * DEGRADATION
 * -----------
 * The storefront being unreachable must never fail the Redis flush that
 * already succeeded. Every failure here is caught, logged loudly, and reported
 * in the result as a partial outcome — the operator is told the Redis tier is
 * clear and the Next tier needs attention, rather than being shown one
 * misleading red error for a job that was 90% done.
 */
@Injectable()
export class NextRevalidateService {
  private readonly logger = new Logger(NextRevalidateService.name);
  private static readonly TIMEOUT_MS = 5_000;

  constructor(private readonly config: ConfigService) {}

  get configured(): boolean {
    const cfg = this.config.get<{ url: string; secret: string }>(
      'nextRevalidate',
    );
    return Boolean(cfg?.url && cfg?.secret);
  }

  async revalidate(tags: string[]): Promise<RevalidateOutcome> {
    if (tags.length === 0) {
      return {
        attempted: false,
        ok: true,
        tags,
        detail: 'No storefront tags affected by this flush.',
      };
    }
    const cfg = this.config.get<{ url: string; secret: string }>(
      'nextRevalidate',
    );
    if (!cfg?.url || !cfg?.secret) {
      return {
        attempted: false,
        ok: true,
        tags,
        detail:
          'Storefront revalidation not configured (NEXT_REVALIDATE_URL / NEXT_REVALIDATE_SECRET unset) — Redis was flushed, but the storefront will serve its cached copy until its own revalidate window elapses.',
      };
    }

    // Explicit timeout: a hanging storefront must not hold the admin request
    // open. 5s is generous for a local tag invalidation.
    const abort = AbortSignal.timeout(NextRevalidateService.TIMEOUT_MS);
    try {
      const res = await fetch(cfg.url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${cfg.secret}`,
        },
        body: JSON.stringify({ tags }),
        signal: abort,
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        this.logger.error(
          `Storefront revalidation failed (${res.status}): ${body.slice(0, 200)}`,
        );
        return {
          attempted: true,
          ok: false,
          tags,
          detail: `Storefront returned ${res.status}. Redis is flushed; the storefront will still self-refresh on its own revalidate window.`,
        };
      }
      return {
        attempted: true,
        ok: true,
        tags,
        detail: `Storefront cache tags revalidated: ${tags.join(', ')}.`,
      };
    } catch (e) {
      const msg = (e as Error).message;
      this.logger.error(`Storefront revalidation unreachable: ${msg}`);
      return {
        attempted: true,
        ok: false,
        tags,
        detail: `Storefront unreachable (${msg}). Redis is flushed; the storefront will self-refresh on its own revalidate window.`,
      };
    }
  }
}
