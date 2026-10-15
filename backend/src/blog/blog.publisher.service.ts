import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';

/**
 * Second cache tier for the blog (§5.1 "Both cache tiers, always").
 *
 * The public blog app (Next, ISR) caches API responses by tag. A write that
 * bumps the Redis namespace and stops there would leave yallahsell.com/blog
 * serving the pre-edit page until its window elapses — so every blog write
 * also calls `publish()`. Fire-and-forget, debounced: a burst of saves becomes
 * one POST carrying the union of tags.
 *
 *   BLOG_REVALIDATE_URL     default http://127.0.0.1:3004/blog/api/revalidate
 *   BLOG_REVALIDATE_SECRET  shared bearer; unset ⇒ publishing is disabled
 *                           (logged once) and the blog relies on its windows.
 */
@Injectable()
export class BlogPublisherService implements OnModuleDestroy {
  private readonly logger = new Logger(BlogPublisherService.name);
  private static readonly DEBOUNCE_MS = 1500;
  private readonly pending = new Set<string>();
  private timer?: NodeJS.Timeout;
  private warned = false;

  private get url(): string {
    return (
      process.env.BLOG_REVALIDATE_URL ??
      'http://127.0.0.1:3004/blog/api/revalidate'
    );
  }

  publish(tags: readonly string[]): void {
    const secret = process.env.BLOG_REVALIDATE_SECRET;
    if (!secret) {
      if (!this.warned) {
        this.warned = true;
        this.logger.warn(
          'BLOG_REVALIDATE_SECRET unset — blog pages refresh on their ISR window only.',
        );
      }
      return;
    }
    for (const t of tags) this.pending.add(t);
    if (this.timer) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      const batch = [...this.pending];
      this.pending.clear();
      void fetch(this.url, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${secret}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ tags: batch }),
        signal: AbortSignal.timeout(5000),
      })
        .then((r) => {
          if (!r.ok) this.logger.warn(`Blog revalidate HTTP ${r.status} for [${batch.join(', ')}]`);
        })
        .catch((e: unknown) => {
          this.logger.warn(`Blog revalidate failed: ${(e as Error).message}`);
        });
    }, BlogPublisherService.DEBOUNCE_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearTimeout(this.timer);
  }
}
