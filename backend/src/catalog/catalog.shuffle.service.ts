import {
  ConflictException,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Prisma as MainPrisma } from '@prisma/client';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { PrismaService } from '../prisma/prisma.service';
import { StorefrontPublisherService } from '../cache-admin/storefront-publisher.service';
import { CatalogService } from './catalog.service';
import { CatalogSectionsService } from './catalog.sections.service';
import { PUBLIC_STATUS } from './product-status';

export const CATALOG_SHUFFLE_KEY = 'catalog.shuffle';

export interface ShuffleStatus {
  lastShuffledAt: Date | null;
  trigger: 'manual' | 'monthly' | null;
  nextAutoAt: Date | null;
  topCount: number;
  intervalDays: number;
}

interface StoredShuffle {
  lastShuffledAt: string;
  trigger: 'manual' | 'monthly';
  updated: number;
}

/**
 * Re-deals `products.sort_order` for the WHOLE catalog.
 *
 * WHY THIS EXISTS
 * ---------------
 * Every storefront surface (homepage rails, All Products "Featured", search
 * tie-breaks) orders by `sort_order ASC, id ASC`, and nearly every product has
 * `sort_order = 0`. The effective order was therefore "oldest id first",
 * forever: new uploads landed at the bottom, and the same few products held the
 * top slots for months.
 *
 * WHAT A SHUFFLE DOES (one atomic transaction)
 *  1. every product gets a random `sort_order` >= TOP_COUNT;
 *  2. TOP_COUNT random, currently-public Top-Selling products are then pinned
 *     to 0..TOP_COUNT-1, so the first slots are always Top Selling — but a
 *     different five each time.
 *
 * The order is then STABLE (same URL, same order, for every visitor) until the
 * next shuffle — manual button, or automatically every INTERVAL_DAYS. Stable on
 * purpose: per-request randomness would break keyset pagination and every cache
 * tier, and would show a visitor a different grid on each page turn.
 *
 * Because the shuffle rewrites the column the indexes already cover
 * (`idx_products_status_*_sort`), reads stay index-ordered with no filesort.
 *
 * `updated_at = updated_at` is deliberate: the column is
 * `ON UPDATE CURRENT_TIMESTAMP`, so without it a shuffle would stamp every
 * product as "just edited" — polluting sitemap `<lastmod>` and flooding the
 * moderation queue ordering.
 */
@Injectable()
export class CatalogShuffleService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CatalogShuffleService.name);

  static readonly TOP_COUNT = 5;
  static readonly INTERVAL_DAYS = 30;
  /** The auto check is one cheap AppSetting read; the shuffle only runs when due. */
  private static readonly CHECK_MS = 6 * 60 * 60 * 1000;
  private static readonly FIRST_CHECK_MS = 60 * 1000;
  /** Guards double-clicks / scripted spam of the manual button. */
  private static readonly MANUAL_COOLDOWN_MS = 15 * 1000;
  private static readonly LOCK = 'catalog_shuffle';
  /** sort_order is a signed INT; stay far below 2^31. */
  private static readonly RANGE = 1_000_000_000;

  private timer?: NodeJS.Timeout;
  private firstTimer?: NodeJS.Timeout;

  constructor(
    private readonly catalogDb: CatalogPrismaService,
    private readonly prisma: PrismaService,
    private readonly sections: CatalogSectionsService,
    private readonly catalog: CatalogService,
    private readonly storefront: StorefrontPublisherService,
  ) {}

  onModuleInit(): void {
    this.firstTimer = setTimeout(
      () => void this.autoTick(),
      CatalogShuffleService.FIRST_CHECK_MS,
    );
    this.firstTimer.unref();
    this.timer = setInterval(
      () => void this.autoTick(),
      CatalogShuffleService.CHECK_MS,
    );
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    if (this.firstTimer) clearTimeout(this.firstTimer);
  }

  /**
   * Cache policy: none. Admin-only cold path (one read when the Settings page
   * opens); the answer must be exact right after a click.
   */
  async status(): Promise<ShuffleStatus> {
    const stored = await this.read();
    const last = stored ? new Date(stored.lastShuffledAt) : null;
    return {
      lastShuffledAt: last,
      trigger: stored?.trigger ?? null,
      nextAutoAt: last
        ? new Date(
            last.getTime() +
              CatalogShuffleService.INTERVAL_DAYS * 24 * 60 * 60 * 1000,
          )
        : null,
      topCount: CatalogShuffleService.TOP_COUNT,
      intervalDays: CatalogShuffleService.INTERVAL_DAYS,
    };
  }

  /** Manual button. Throws if one is already running or one just finished. */
  async shuffleManual(userId: bigint): Promise<ShuffleStatus> {
    const stored = await this.read();
    if (
      stored &&
      Date.now() - new Date(stored.lastShuffledAt).getTime() <
        CatalogShuffleService.MANUAL_COOLDOWN_MS
    ) {
      throw new ConflictException(
        'The order was just shuffled — wait a few seconds before shuffling again.',
      );
    }
    const done = await this.shuffle('manual', userId);
    if (!done) {
      throw new ConflictException('A shuffle is already running — try again shortly.');
    }
    return this.status();
  }

  private async autoTick(): Promise<void> {
    try {
      const stored = await this.read();
      const dueMs =
        CatalogShuffleService.INTERVAL_DAYS * 24 * 60 * 60 * 1000;
      if (
        stored &&
        Date.now() - new Date(stored.lastShuffledAt).getTime() < dueMs
      ) {
        return;
      }
      // Several API instances run this tick; the MySQL lock inside `shuffle`
      // makes exactly one of them do the work, and the loser returns false.
      await this.shuffle('monthly', null);
    } catch (e) {
      this.logger.error(`Monthly shuffle failed: ${(e as Error).message}`);
    }
  }

  /**
   * Returns false when another instance holds the lock (nothing was changed).
   * Atomic: the lock, both UPDATEs and the pinning share ONE transaction on ONE
   * connection (GET_LOCK is per-connection), so a crash mid-way leaves the old
   * order fully intact rather than half-shuffled.
   */
  private async shuffle(
    trigger: 'manual' | 'monthly',
    userId: bigint | null,
  ): Promise<boolean> {
    const topBadge =
      (await this.sections.list()).find((s) => s.key === 'top_selling')
        ?.badge ?? 'top_selling';
    const top = CatalogShuffleService.TOP_COUNT;

    const updated = await this.catalogDb.$transaction(
      async (tx) => {
        const rows = await tx.$queryRaw<{ got: number | bigint | null }[]>`
          SELECT GET_LOCK(${CatalogShuffleService.LOCK}, 0) AS got`;
        if (Number(rows[0]?.got) !== 1) return null;
        try {
          const count = await tx.$executeRaw`
            UPDATE products
               SET sort_order = ${top} + FLOOR(RAND() * ${CatalogShuffleService.RANGE}),
                   updated_at = updated_at`;

          const picked = await tx.$queryRaw<{ id: number }[]>`
            SELECT id FROM products
             WHERE status = ${PUBLIC_STATUS}
               AND availability = 1
               AND deleted_at IS NULL
               AND badge = ${topBadge}
             ORDER BY RAND()
             LIMIT ${top}`;
          for (let i = 0; i < picked.length; i++) {
            await tx.$executeRaw`
              UPDATE products
                 SET sort_order = ${i}, updated_at = updated_at
               WHERE id = ${picked[i].id}`;
          }
          return Number(count);
        } finally {
          await tx.$queryRaw`SELECT RELEASE_LOCK(${CatalogShuffleService.LOCK})`;
        }
      },
      { timeout: 120_000, maxWait: 10_000 },
    );
    if (updated === null) return false;

    const value: StoredShuffle = {
      lastShuffledAt: new Date().toISOString(),
      trigger,
      updated,
    };
    await this.prisma.appSetting.upsert({
      where: { key: CATALOG_SHUFFLE_KEY },
      update: { value: value as unknown as MainPrisma.InputJsonValue, updatedById: userId },
      create: {
        key: CATALOG_SHUFFLE_KEY,
        value: value as unknown as MainPrisma.InputJsonValue,
        updatedById: userId,
        description: 'Last catalog order shuffle (see CatalogShuffleService).',
      },
    });

    // Both cache tiers (doctrine §5.1): Redis namespace, then the storefront.
    await this.catalog.invalidateAll();
    this.storefront.publish(['catalog']);

    this.logger.log(
      `Catalog order shuffled (${trigger}${userId ? ` by user ${userId}` : ''}) — ${updated} products`,
    );
    return true;
  }

  private async read(): Promise<StoredShuffle | null> {
    const row = await this.prisma.appSetting.findUnique({
      where: { key: CATALOG_SHUFFLE_KEY },
      select: { value: true },
    });
    const v = row?.value as Partial<StoredShuffle> | null | undefined;
    if (!v || typeof v.lastShuffledAt !== 'string') return null;
    return {
      lastShuffledAt: v.lastShuffledAt,
      trigger: v.trigger === 'monthly' ? 'monthly' : 'manual',
      updated: typeof v.updated === 'number' ? v.updated : 0,
    };
  }
}
