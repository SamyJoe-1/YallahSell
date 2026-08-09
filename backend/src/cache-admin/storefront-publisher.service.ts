import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { NextRevalidateService } from './next-revalidate.service';

/**
 * Tells the public storefront that something it caches has changed.
 *
 * THE GAP THIS CLOSES
 * -------------------
 * There are two cache tiers between MySQL and a visitor: Redis (ours) and the
 * Next.js data cache inside `products-frontend`. Until now, only the FIRST one
 * was wired to writes. An admin saving a product title bumped `ver:catalog`
 * and the API served the new title instantly — while the storefront kept
 * serving its own cached copy until its `next: { revalidate }` window elapsed.
 *
 * That is the whole of the "I edited it and the marketplace took a minute"
 * complaint. It was never Redis; Redis was already instant. The storefront
 * simply had not been told. `NextRevalidateService` existed and did exactly
 * the right thing — it was just reachable only from the manual flush button on
 * the cache dashboard, so the automatic path did not exist.
 *
 * WHY A PUBLISHER AND NOT A DIRECT CALL FROM EACH MUTATION
 * --------------------------------------------------------
 * Two properties that a direct `await this.next.revalidate(...)` in a mutation
 * cannot provide:
 *
 *  1. IT MUST NEVER SLOW DOWN OR FAIL THE WRITE. The save has already
 *     committed. A storefront that is down, slow or simply not configured in
 *     development must not turn a successful save into a spinner or an error.
 *     So this is fire-and-forget with its own timeout, in the same spirit as
 *     the activity trail.
 *
 *  2. IT MUST COALESCE. A bulk import writing 50 products fires 50 bumps. Sent
 *     naively that is 50 HTTP round trips telling the storefront the same
 *     thing, and 50 background regenerations of the same routes. A short
 *     debounce window collapses a burst into ONE publish carrying the union of
 *     the tags — which is also why the window is measured in seconds and not
 *     minutes: it must be short enough to be invisible to the operator who
 *     just clicked Save and is already alt-tabbing to the storefront to look.
 */
@Injectable()
export class StorefrontPublisherService implements OnModuleDestroy {
  private readonly logger = new Logger(StorefrontPublisherService.name);

  /**
   * 1s. Long enough to absorb the burst of bumps a single multi-table save
   * produces (a product write touches products, offers and SKUs), short enough
   * that a human clicking Save and switching tabs never perceives it.
   */
  private static readonly DEBOUNCE_MS = 1_000;

  private pending = new Set<string>();
  private timer?: NodeJS.Timeout;

  constructor(private readonly next: NextRevalidateService) {}

  onModuleDestroy(): void {
    if (this.timer) clearTimeout(this.timer);
  }

  /**
   * Queue storefront cache tags for invalidation. Returns immediately.
   *
   * Callers pass the tags their write can affect. Over-tagging is cheap
   * (Next marks entries stale and regenerates in the background, deduped per
   * route); under-tagging is a stale storefront, so when in doubt a caller
   * should send the broad `catalog` tag.
   */
  publish(tags: readonly string[]): void {
    if (tags.length === 0 || !this.next.configured) return;
    for (const t of tags) this.pending.add(t);
    if (this.timer) return;

    this.timer = setTimeout(() => {
      this.timer = undefined;
      const batch = [...this.pending];
      this.pending.clear();
      // `void` + `catch`: nothing awaits this, and an unhandled rejection in a
      // detached promise takes the process down under Node's default policy.
      void this.next
        .revalidate(batch)
        .then((outcome) => {
          if (!outcome.ok) {
            // NextRevalidateService already logged the cause. This line says
            // what it means: the API is correct and the storefront is behind
            // until its own window elapses.
            this.logger.warn(
              `Storefront is stale for [${batch.join(', ')}] — ${outcome.detail}`,
            );
          }
        })
        .catch((e: unknown) => {
          this.logger.error(
            `Storefront publish threw: ${(e as Error).message}`,
          );
        });
    }, StorefrontPublisherService.DEBOUNCE_MS);
    // Never hold the process open for a pending publish on shutdown.
    this.timer.unref();
  }
}
