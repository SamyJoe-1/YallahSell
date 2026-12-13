import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '../prisma/catalog/generated';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';

const SKU_HAS = Prisma.raw(
  `EXISTS (SELECT 1 FROM order_items oi JOIN orders o ON o.id = oi.order_id
            WHERE oi.sku_id = s.id AND o.deleted_at IS NULL)`,
);
const PRODUCT_HAS = Prisma.raw(
  'EXISTS (SELECT 1 FROM product_skus s WHERE s.product_id = p.id AND s.has_orders = 1)',
);

/**
 * Keeps `has_orders` (139) on `product_skus` and `products` true. One
 * reconcile instead of a hook per writer: order lines are written by create,
 * ingest, import, edit and CLI paths, and orders are deleted and restored.
 *
 * Each pass READS the rows whose flag is wrong (a non-locking read, so order
 * writes are never blocked) and writes only those. Nothing changed = no write,
 * no cache bump. `updated_at` is pinned: a flag is not a product edit.
 */
@Injectable()
export class HasOrdersSyncService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(HasOrdersSyncService.name);
  static readonly TICK_MS = 60_000;
  static readonly LOCK_KEY = 'has-orders:tick:lock';
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.tick(), HasOrdersSyncService.TICK_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(): Promise<void> {
    try {
      // One replica per pass.
      if (!(await this.cache.setNx(HasOrdersSyncService.LOCK_KEY, '1', 55))) return;
      const skus = await this.db.$queryRaw<{ id: bigint }[]>`
        SELECT s.id FROM product_skus s WHERE s.has_orders <> ${SKU_HAS}`;
      if (skus.length) {
        await this.db.$executeRaw`
          UPDATE product_skus s SET s.has_orders = 1 - s.has_orders, s.updated_at = s.updated_at
           WHERE s.id IN (${Prisma.join(skus.map((r) => r.id))})`;
      }
      const products = await this.db.$queryRaw<{ id: number }[]>`
        SELECT p.id FROM products p WHERE p.has_orders <> ${PRODUCT_HAS}`;
      if (products.length) {
        await this.db.$executeRaw`
          UPDATE products p SET p.has_orders = 1 - p.has_orders, p.updated_at = p.updated_at
           WHERE p.id IN (${Prisma.join(products.map((r) => r.id))})`;
      }
      if (skus.length || products.length) {
        await Promise.all(['reports', 'admincount', 'export'].map((ns) => this.cache.bumpVersion(ns)));
      }
    } catch (e) {
      this.logger.error(`has_orders sync FAILED: ${(e as Error).message}`);
    }
  }
}
