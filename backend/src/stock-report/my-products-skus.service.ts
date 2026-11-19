import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';

/**
 * `my_products_skus` (059) sync — Stock Management, merchant "Product List".
 *
 * WHAT: keeps a durable (merchant_id, sku, product_id) roster of every SKU a
 * merchant has EVER moved stock on, marketplace or his own. The SKU roster
 * query (`StockReportService.buildSkus`) reads this table for a merchant so
 * his "Product List" is his own SKUs plus only the marketplace SKUs he has
 * touched — never the whole catalog — as a plain indexed lookup instead of a
 * per-page join across the whole `order_stock_moves` ledger.
 *
 * WHEN: no cron/job runner exists in this codebase yet (checked: no
 * `@nestjs/schedule`, no queue consumer for a periodic task), and adding one
 * is a dependency decision outside this fix's scope. This runs as a
 * self-contained daily timer, owned entirely by this module — once at boot
 * (so a merchant is never staring at an empty roster right after a deploy)
 * and every 24h after.
 *
 * CONCURRENCY: this process may run in more than one replica. Two safeguards,
 * neither of which the other depends on:
 *   1. `uq_mps_merchant_sku_product` — the row is idempotent by construction.
 *      `INSERT ... ON DUPLICATE KEY UPDATE` can never double-insert, even if
 *      run twice over the exact same window at the exact same time.
 *   2. A short Redis lock (`setNx`) so two replicas don't both scan the same
 *      window pointlessly. Losing the lock is a no-op, never a correctness
 *      issue — (1) is what actually holds the invariant.
 *
 * CURSOR: `mps:cursor` in Redis is a pure optimisation (avoids rescanning the
 * whole ledger every run), not a source of truth. If Redis is flushed or the
 * key expires, the next run just rescans further back — still safe, still
 * idempotent, only slower. Snapshotting `maxId` BEFORE the INSERT and using
 * it as both the upper bound and the new cursor means a stock move written
 * mid-run is picked up on the NEXT run rather than silently skipped.
 */
@Injectable()
export class MyProductsSkusService implements OnModuleInit, OnModuleDestroy {
  private static readonly CURSOR_KEY = 'mps:cursor';
  private static readonly LOCK_KEY = 'mps:sync:lock';
  private static readonly LOCK_TTL_SEC = 10 * 60;
  private static readonly CURSOR_TTL_SEC = 400 * 24 * 60 * 60;
  private static readonly DAY_MS = 24 * 60 * 60 * 1000;

  private readonly logger = new Logger(MyProductsSkusService.name);
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
  ) {}

  onModuleInit(): void {
    // Fire-and-forget: module bootstrap must never block on a catch-up scan.
    void this.runSync();
    this.timer = setInterval(() => {
      void this.runSync();
    }, MyProductsSkusService.DAY_MS);
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /**
   * One catch-up pass. Safe to call concurrently (see class doc) and safe to
   * call with a stale or missing cursor.
   */
  async runSync(): Promise<{ inserted: number; upperBound: string } | null> {
    let gotLock: boolean;
    try {
      gotLock = await this.cache.setNx(
        MyProductsSkusService.LOCK_KEY,
        '1',
        MyProductsSkusService.LOCK_TTL_SEC,
      );
    } catch {
      // Redis down: fail fast, skip this run, log loudly (doctrine §5.1
      // degradation rule) — never crash the timer, never hang it either.
      this.logger.warn(
        'my_products_skus sync: Redis unavailable, skipping this run.',
      );
      return null;
    }
    if (!gotLock) {
      this.logger.debug(
        'my_products_skus sync: another replica holds the lock, skipping.',
      );
      return null;
    }

    try {
      const cursorRaw = await this.cache.get<string>(
        MyProductsSkusService.CURSOR_KEY,
      );
      const cursor = cursorRaw ? BigInt(cursorRaw) : 0n;

      const [{ maxId }] = await this.db.$queryRaw<{ maxId: bigint | null }[]>`
        SELECT MAX(id) AS maxId FROM order_stock_moves
      `;
      if (maxId == null || maxId <= cursor) {
        return { inserted: 0, upperBound: cursor.toString() };
      }

      // One statement: group NEW moves down to distinct (merchant, sku,
      // product) triples and upsert them. `ON DUPLICATE KEY UPDATE` on a
      // column already equal to itself is the whole no-op-but-safe idiom —
      // MySQL requires an UPDATE clause on this path, and this one changes
      // nothing while still resolving the key collision atomically.
      const result = await this.db.$executeRaw`
        INSERT INTO my_products_skus (merchant_id, sku, product_id, created_at)
        SELECT o.merchant_id, l.code, s.product_id, NOW(3)
          FROM order_stock_moves m
          JOIN orders o ON o.id = m.order_id
          JOIN product_skus s ON s.id = m.sku_id
          JOIN sku_list l ON l.id = s.sku_list_id
         WHERE m.id > ${cursor} AND m.id <= ${maxId}
         GROUP BY o.merchant_id, l.code, s.product_id
        ON DUPLICATE KEY UPDATE my_products_skus.merchant_id = my_products_skus.merchant_id
      `;

      await this.cache.set(
        MyProductsSkusService.CURSOR_KEY,
        maxId.toString(),
        MyProductsSkusService.CURSOR_TTL_SEC,
      );

      // New rows change which products a merchant sees in Stock Management
      // (`stk:*:v{reports}`, 6h) — refresh it, or they appear hours late.
      if (Number(result) > 0) await this.cache.bumpVersion('reports');

      this.logger.log(
        `my_products_skus sync: cursor ${cursor} -> ${maxId}, ${result} row(s) touched.`,
      );
      return { inserted: Number(result), upperBound: maxId.toString() };
    } catch (e) {
      this.logger.error(
        `my_products_skus sync failed: ${e instanceof Error ? e.stack : String(e)}`,
      );
      return null;
    } finally {
      await this.cache.del(MyProductsSkusService.LOCK_KEY);
    }
  }
}
