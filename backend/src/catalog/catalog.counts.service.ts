import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { publicProductSql } from './product-status';

/**
 * These counts are printed on public tiles ("Phones · 42 products"), so they
 * must count exactly what the listing behind the tile will show. Counting on
 * `availability` alone made every draft and rejected product visible as a
 * number — a tile promising 42 products that opens onto 37, and a leak of how
 * many unapproved products exist. Same gate as every other storefront read.
 */
const VISIBLE_SQL_P = publicProductSql('p');

/**
 * Keeps the denormalized `products_count` columns truthful.
 *
 * These columns exist so the homepage never runs COUNT(*) per tile (N queries
 * per render). A denormalized column without a job that maintains it is worse
 * than no column at all — it reads as data while being permanently 0, which is
 * exactly the failure this service was written to fix.
 *
 * CADENCE: once at startup (so a fresh install / fresh migration is correct
 * immediately) and NIGHTLY thereafter.
 *
 * It used to run every 10 minutes, and that was the single most expensive
 * mistake in the cache layer. Not because of the three aggregates — those are
 * cheap — but because it ended with an UNCONDITIONAL `bumpVersion('catalog')`.
 * A version bump orphans EVERY key in the catalog namespace: homepage
 * documents, every filter combination's list page and count, facets, search id
 * sets. So regardless of what the TTLs said, nothing in the public catalog
 * ever survived ten minutes, and the whole storefront was re-derived from
 * MySQL 144 times a day whether or not one product had changed.
 *
 * Two things fix it, and both are here:
 *
 *  1. NIGHTLY, not 10-minutely. This job is a RECONCILER, not the freshness
 *     mechanism. Freshness comes from the write path — every product, category
 *     and status mutation already bumps `catalog` in its own flow, and that
 *     bump is what makes an edit visible. This job exists only to repair drift
 *     the write path could have missed (a direct SQL edit, a crashed request,
 *     a restore from Archive). Drift like that is rare and cosmetic, so
 *     catching it once a night is the correct trade.
 *
 *  2. BUMP ONLY WHEN A NUMBER ACTUALLY MOVED. MySQL reports *changed* rows for
 *     an UPDATE, so a pass where every count already matched returns 0 and we
 *     skip the bump entirely. On a stable catalog the nightly run is now free:
 *     three aggregates, no invalidation, cache untouched.
 *
 * The counts are deliberately allowed to lag: the public UI rounds them to the
 * nearest 100, so a day-old figure is indistinguishable from a live one on a
 * catalog that gains tens of products a week. Exact-count consumers (the
 * listing header) read COUNT(*) directly and never come here.
 */
@Injectable()
export class CatalogCountsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CatalogCountsService.name);
  /**
   * 24h. Deliberately an interval and not a cron expression: a cron needs a
   * scheduler and a timezone policy, and the only property this job actually
   * needs is "roughly once a day, off the request path". An interval delivers
   * that with no new dependency and no clock-change edge cases.
   */
  private static readonly REFRESH_MS = 86_400_000;
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
  ) {}

  onModuleInit(): void {
    void this.refresh('startup');
    this.timer = setInterval(
      () => void this.refresh('interval'),
      CatalogCountsService.REFRESH_MS,
    );
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /**
   * Recompute all three count columns.
   *
   * Written as three UPDATE…(SELECT) statements rather than a read-then-write
   * loop: the database does the join, so there is no N+1 and no window where
   * the app holds stale numbers it is about to write back. Categories/countries
   * with zero products are reset to 0 by the LEFT-JOIN form — otherwise a
   * category that loses its last product would keep its old count forever.
   */
  async refresh(reason: string): Promise<void> {
    try {
      const changedCategories = await this.db.$executeRaw`
        UPDATE categories c
           SET c.products_count = (
                 SELECT COUNT(*) FROM products p
                  WHERE p.category_id = c.id
                    AND ${VISIBLE_SQL_P}
                    AND p.availability = 1
               )
      `;
      const changedCountries = await this.db.$executeRaw`
        UPDATE countries co
           SET co.products_count = (
                 SELECT COUNT(*)
                   FROM product_country_offers o
                   JOIN products p ON p.id = o.product_id
                  WHERE o.country_id = co.id
                    AND o.active = 1
                    AND ${VISIBLE_SQL_P}
                    AND p.availability = 1
               )
      `;
      const changedCollections = await this.db.$executeRaw`
        UPDATE collections cl
           SET cl.products_count = (
                 SELECT COUNT(*) FROM collection_products cp
                   JOIN products p ON p.id = cp.product_id
                  WHERE cp.collection_id = cl.id
                    AND ${VISIBLE_SQL_P}
                    AND p.availability = 1
               )
      `;
      // ONLY bump when a number actually moved.
      //
      // MySQL's affected-rows for an UPDATE is the *changed* row count, not the
      // matched one, so a pass over an unchanged catalog returns 0/0/0 here.
      // Bumping on that would orphan the entire catalog namespace — every
      // homepage document, every list page, every facet set — to publish
      // nothing. That is precisely the bug this guard exists to prevent, and it
      // is the reason the storefront cache used to have a hard 10-minute
      // ceiling no TTL could raise.
      const changed =
        Number(changedCategories) +
        Number(changedCountries) +
        Number(changedCollections);

      if (changed === 0) {
        this.logger.log(
          `Catalog counts reconciled (${reason}) — no drift, cache untouched`,
        );
        return;
      }

      // Real drift: the write path missed something (direct SQL, a crashed
      // request, an Archive restore). Every cached document embedding these
      // numbers is stale, so orphan the namespace and let the warmer republish.
      await this.cache.bumpVersion('catalog');
      this.logger.warn(
        `Catalog counts refreshed (${reason}) — ${changed} row(s) drifted, catalog cache invalidated`,
      );
    } catch (e) {
      // Non-fatal: stale counts are a cosmetic defect, not an outage. Loud so
      // a permanently-broken job cannot hide behind plausible-looking numbers.
      this.logger.error(
        `Catalog counts refresh (${reason}) failed: ${(e as Error).message}`,
      );
    }
  }
}
