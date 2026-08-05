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
 * Cadence: once at startup (so a fresh install / fresh migration is correct
 * immediately) and every 10 minutes after. This is a COLD path by the doctrine
 * — three GROUP BY aggregates over an indexed FK, run 144×/day, on a table
 * whose row count is in the tens of thousands. It never touches a request.
 *
 * The counts are deliberately allowed to lag: the public UI rounds them to the
 * nearest 100, so a 10-minute-old figure is indistinguishable from a live one.
 * Exact-count consumers (the listing header) read COUNT(*) directly.
 */
@Injectable()
export class CatalogCountsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CatalogCountsService.name);
  private static readonly REFRESH_MS = 600_000;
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
      await this.db.$executeRaw`
        UPDATE categories c
           SET c.products_count = (
                 SELECT COUNT(*) FROM products p
                  WHERE p.category_id = c.id
                    AND ${VISIBLE_SQL_P}
                    AND p.availability = 1
               )
      `;
      await this.db.$executeRaw`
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
      await this.db.$executeRaw`
        UPDATE collections cl
           SET cl.products_count = (
                 SELECT COUNT(*) FROM collection_products cp
                   JOIN products p ON p.id = cp.product_id
                  WHERE cp.collection_id = cl.id
                    AND ${VISIBLE_SQL_P}
                    AND p.availability = 1
               )
      `;
      // Counts changed ⇒ every cached document embedding them is stale.
      await this.cache.bumpVersion('catalog');
      this.logger.log(`Catalog counts refreshed (${reason})`);
    } catch (e) {
      // Non-fatal: stale counts are a cosmetic defect, not an outage. Loud so
      // a permanently-broken job cannot hide behind plausible-looking numbers.
      this.logger.error(
        `Catalog counts refresh (${reason}) failed: ${(e as Error).message}`,
      );
    }
  }
}
