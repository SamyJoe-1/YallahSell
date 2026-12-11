import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../prisma/catalog/generated';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { StorefrontPublisherService } from '../cache-admin/storefront-publisher.service';
import { ActivityService } from '../activity/activity.service';
import { AppException } from '../common/errors/app.exception';

type Tx = Prisma.TransactionClient;

/** Machine-readable rule carried in `extensions.details.rule` of the refusal. */
export const PERISHABLE_EXPIRY_RULE = 'perishable.expiry_required';

export const PERISHABLE_DATE_REQUIRED =
  'This product is perishable — set the expiry date of the added units.';

/** JSON-safe (cached) view of one open batch. */
export interface BatchView {
  id: string;
  skuId: string;
  skuCode: string;
  qty: number;
  remaining: number;
  /** ISO-8601 UTC. */
  expiresAt: string;
  source: 'manual' | 'split';
  /** ISO-8601 UTC; null while open. */
  closedAt: string | null;
  /** Only 'expired' batches are served closed (reset-closed ones are not). */
  closedReason: 'expired' | null;
  expiredQty: number | null;
}

/** How long an expired batch stays visible after it expired. */
export const EXPIRED_VISIBLE_MS = 7 * 86_400_000;

/** Per-product summary for the products list / stock tab. */
export interface PerishableStatus {
  productId: number;
  perishable: boolean;
  nextExpiryAt: Date | null;
  lastExpiredAt: Date | null;
  skus: { skuId: string; expiredStock: number }[];
}

export interface SplitPart {
  qty: number;
  expiresAt: Date;
}

/**
 * Perishable stock — batches, the "date required" guard, reset, split.
 *
 * Applies ONLY to platform rows (owner_key = 0); seller rows are a no-op.
 *
 * Cache policy: `perishable:batches:{productId}` — open batches of a product.
 * TTL 7d (composed doc tier); freshness = `invalidate(productId)` on every
 * write. Writers that run inside a caller's transaction MUST call
 * `invalidate()` AFTER that transaction commits.
 */
@Injectable()
export class PerishableService {
  private readonly log = new Logger(PerishableService.name);

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly storefront: StorefrontPublisherService,
    private readonly activity: ActivityService,
  ) {}

  private key(productId: number): string {
    return `perishable:batches:${productId}`;
  }

  /** Drop the cached batches. Call AFTER the surrounding transaction commits. */
  async invalidate(productId: number): Promise<void> {
    await this.cache.del(this.key(productId));
  }

  private static validDate(d: Date | null | undefined): d is Date {
    return d instanceof Date && !Number.isNaN(d.getTime()) && d.getTime() > Date.now();
  }

  /**
   * Stock-increase guard, DB work only inside the caller's `tx`. No-op unless
   * the product is perishable, the row is a platform row and delta > 0.
   */
  async assertAndRecordIncrease(
    tx: Tx,
    args: {
      productId: number;
      skuId: bigint;
      delta: number;
      expiresAt?: Date | null;
      actorId: bigint | null;
    },
  ): Promise<void> {
    if (!Number.isInteger(args.delta)) {
      throw AppException.validation('The stock change must be a whole number.');
    }
    if (args.delta <= 0) return;
    const sku = await tx.productSku.findFirst({
      where: { id: args.skuId, productId: args.productId, ownerKey: 0 },
      select: { products: { select: { perishable: true } } },
    });
    if (!sku?.products.perishable) return;
    if (!PerishableService.validDate(args.expiresAt)) {
      throw AppException.validation(PERISHABLE_DATE_REQUIRED, { rule: PERISHABLE_EXPIRY_RULE });
    }
    await tx.stockBatch.create({
      data: {
        productSkuId: args.skuId,
        qty: args.delta,
        remaining: args.delta,
        expiresAt: args.expiresAt,
        source: 'manual',
        createdBy: args.actorId,
      },
    });
    // Existing tracker: atomic exact increment. Missing tracker: seed from the
    // row's CURRENT stock (the caller applied the stock update before calling,
    // so this already includes `delta`).
    await tx.$executeRaw`
      INSERT INTO perishable_trackers (product_sku_id, last_stock, last_tick_at)
      SELECT id, stock, NOW(3) FROM product_skus WHERE id = ${args.skuId}
      ON DUPLICATE KEY UPDATE last_stock = last_stock + ${args.delta}`;
  }

  /** Lock the platform SKU row of this product and return its stock. */
  private async lockSku(tx: Tx, productId: number, skuId: bigint): Promise<number> {
    const rows = await tx.$queryRaw<{ stock: number }[]>`
      SELECT stock FROM product_skus
       WHERE id = ${skuId} AND product_id = ${productId}
         AND owner_key = 0 AND deleted_at IS NULL
       FOR UPDATE`;
    if (rows.length === 0) throw AppException.notFound('SKU not found.');
    return Number(rows[0].stock);
  }

  private closeOpen(tx: Tx, skuId: bigint): Promise<Prisma.BatchPayload> {
    return tx.stockBatch.updateMany({
      where: { productSkuId: skuId, closedAt: null },
      data: { closedAt: new Date(), closedReason: 'reset' },
    });
  }

  /** Close every open batch of the SKU (reason 'reset'). */
  async reset(productId: number, skuId: bigint, actorId: bigint | null): Promise<void> {
    await this.db.$transaction(async (tx) => {
      await this.lockSku(tx, productId, skuId);
      await this.closeOpen(tx, skuId);
    });
    await this.invalidate(productId);
    this.activity.record({
      action: 'stock_batch.updated',
      entityType: 'product',
      entityId: productId,
      summary: `Reset perishable batches of SKU #${skuId}`,
      actorId,
    });
  }

  /**
   * Replace the SKU's open batches with the given dated parts. All-or-nothing
   * under the SKU row lock; Σqty may not exceed the live stock.
   */
  async split(
    productId: number,
    skuId: bigint,
    parts: readonly SplitPart[],
    actorId: bigint | null,
  ): Promise<void> {
    if (parts.length === 0) throw AppException.validation('Add at least one batch.');
    for (const p of parts) {
      if (!Number.isInteger(p.qty) || p.qty <= 0) {
        throw AppException.validation('Each batch needs a whole quantity above zero.');
      }
      if (!PerishableService.validDate(p.expiresAt)) {
        throw AppException.validation('Every expiry date must be in the future.');
      }
    }
    const total = parts.reduce((a, p) => a + p.qty, 0);
    await this.db.$transaction(async (tx) => {
      const stock = await this.lockSku(tx, productId, skuId);
      if (total > stock) {
        throw AppException.validation(
          `The batches add up to ${total} but only ${stock} units are in stock.`,
        );
      }
      await this.closeOpen(tx, skuId);
      // Re-baseline at the locked stock: sales since the last tick are already
      // out of `stock`, so the next tick must not drain them from the new batches.
      await tx.$executeRaw`
        INSERT INTO perishable_trackers (product_sku_id, last_stock, last_tick_at)
        VALUES (${skuId}, ${stock}, NOW(3))
        ON DUPLICATE KEY UPDATE last_stock = VALUES(last_stock), last_tick_at = VALUES(last_tick_at)`;
      await tx.stockBatch.createMany({
        data: parts.map((p) => ({
          productSkuId: skuId,
          qty: p.qty,
          remaining: p.qty,
          expiresAt: p.expiresAt,
          source: 'split' as const,
          createdBy: actorId,
        })),
      });
    });
    await this.invalidate(productId);
  }

  /**
   * Open batches plus batches that EXPIRED within the last 7 days, earliest
   * expiry first. Reset-closed batches are never returned.
   *
   * The cached document holds the durable rows (open + expired-in-last-7d at
   * load time); the "within 7 days of now" cut is applied per request, outside
   * the cache, so a batch never lingers past its window (§5.1).
   */
  async batchesFor(productId: number, now: Date = new Date()): Promise<BatchView[]> {
    const cutoff = now.getTime() - EXPIRED_VISIBLE_MS;
    const all = await this.loadBatches(productId);
    return all.filter((b) => b.closedAt === null || new Date(b.closedAt).getTime() > cutoff);
  }

  /**
   * Status for many products. ONE batched DB read (flag + live platform SKUs'
   * `expired_stock`) and, for perishable products only, the cached
   * `batchesFor` (Redis hits). The expiry windows are applied per request.
   *
   * Cache policy: `expired_stock` and the flag are NOT cached — one indexed
   * read by product ids is cheap and is always fresh after `setExpiredStock`
   * and after a tick expiry. Batches reuse `perishable:batches:{id}` (7d,
   * invalidated on every write incl. the tick). Unknown/deleted ids are omitted.
   */
  async statusFor(productIds: readonly number[], now: Date = new Date()): Promise<PerishableStatus[]> {
    const ids = [...new Set(productIds.filter((n) => Number.isInteger(n) && n > 0))];
    if (ids.length === 0) return [];
    const rows = await this.db.product.findMany({
      where: { id: { in: ids }, deletedAt: null },
      select: {
        id: true,
        perishable: true,
        product_skus: {
          where: { ownerKey: 0, deletedAt: null },
          orderBy: { id: 'asc' },
          select: { id: true, expiredStock: true },
        },
      },
    });
    return Promise.all(
      rows.map(async (p): Promise<PerishableStatus> => {
        let nextExpiryAt: Date | null = null;
        let lastExpiredAt: Date | null = null;
        if (p.perishable) {
          for (const b of await this.batchesFor(p.id, now)) {
            if (b.closedAt === null) {
              const e = new Date(b.expiresAt);
              if (!nextExpiryAt || e < nextExpiryAt) nextExpiryAt = e;
            } else {
              const c = new Date(b.closedAt);
              if (!lastExpiredAt || c > lastExpiredAt) lastExpiredAt = c;
            }
          }
        }
        return {
          productId: p.id,
          perishable: p.perishable,
          nextExpiryAt,
          lastExpiredAt,
          skus: p.product_skus.map((s) => ({ skuId: s.id.toString(), expiredStock: s.expiredStock })),
        };
      }),
    );
  }

  private loadBatches(productId: number): Promise<BatchView[]> {
    return this.cache.getOrLoad(this.key(productId), 604_800, async () => {
      const since = new Date(Date.now() - EXPIRED_VISIBLE_MS);
      const rows = await this.db.stockBatch.findMany({
        where: {
          sku: { productId, ownerKey: 0 },
          OR: [{ closedAt: null }, { closedReason: 'expired', closedAt: { gte: since } }],
        },
        orderBy: [{ expiresAt: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          productSkuId: true,
          sku: { select: { skuList: { select: { code: true } } } },
          qty: true,
          remaining: true,
          expiresAt: true,
          source: true,
          closedAt: true,
          closedReason: true,
          expiredQty: true,
        },
      });
      return rows.map((r) => ({
        id: r.id.toString(),
        skuId: r.productSkuId.toString(),
        skuCode: r.sku.skuList.code,
        qty: r.qty,
        remaining: r.remaining,
        expiresAt: r.expiresAt.toISOString(),
        source: r.source,
        closedAt: r.closedAt ? r.closedAt.toISOString() : null,
        closedReason: r.closedReason === 'expired' ? 'expired' : null,
        expiredQty: r.expiredQty ?? null,
      }));
    });
  }

  /**
   * Flip the flag. ON seeds each platform SKU's tracker at its CURRENT stock so
   * pre-existing units are never mistaken for sold/expired ones.
   */
  async setPerishable(
    productIds: readonly number[],
    on: boolean,
    actorId: bigint | null = null,
  ): Promise<void> {
    const ids = [...new Set(productIds.filter((n) => Number.isInteger(n) && n > 0))];
    if (ids.length === 0) return;
    await this.db.$transaction(async (tx) => {
      // Only products flipping 0 -> 1 are (re)baselined; an already-perishable
      // product keeps its trackers so un-ticked decreases are not wiped.
      const flipping = on
        ? await tx.$queryRaw<{ id: number }[]>`
            SELECT id FROM products WHERE id IN (${Prisma.join(ids)}) AND perishable = 0
             ORDER BY id FOR UPDATE`
        : [];
      await tx.product.updateMany({ where: { id: { in: ids } }, data: { perishable: on } });
      if (flipping.length > 0) {
        const fids = flipping.map((r) => Number(r.id));
        // Stale batches from a previous ON period must not expire against
        // stock sold while OFF.
        await tx.stockBatch.updateMany({
          where: { closedAt: null, sku: { productId: { in: fids }, ownerKey: 0 } },
          data: { closedAt: new Date(), closedReason: 'reset' },
        });
        await tx.$executeRaw`
          INSERT INTO perishable_trackers (product_sku_id, last_stock, last_tick_at)
          SELECT id, stock, NOW(3) FROM product_skus
           WHERE product_id IN (${Prisma.join(fids)}) AND owner_key = 0 AND deleted_at IS NULL
          ON DUPLICATE KEY UPDATE last_stock = VALUES(last_stock), last_tick_at = VALUES(last_tick_at)`;
      }
    });
    await Promise.all([
      this.cache.del(...ids.map((id) => this.key(id))),
      this.cache.bumpVersion('catalog'),
      this.cache.bumpVersion('admincount'),
    ]);
    this.storefront.publish(['catalog']);
    this.activity.record({
      action: 'product.updated',
      entityType: 'product',
      entityId: ids.length === 1 ? ids[0] : null,
      summary: `Perishable ${on ? 'ON' : 'OFF'} for ${ids.length} product${ids.length === 1 ? '' : 's'} (#${ids.slice(0, 20).join(', #')}${ids.length > 20 ? ', …' : ''})`,
      actorId,
      diff: { perishable: [!on, on] },
    });
  }

  /**
   * Set the written-off (expired) unit count of a platform SKU. Compare-and-swap
   * on `expired_stock` (one atomic conditional UPDATE, no read-then-write): a
   * concurrent edit or tick makes the swap miss and the caller must reload.
   * Touches ONLY `product_skus.expired_stock`.
   */
  async setExpiredStock(
    skuId: bigint,
    value: number,
    expectedValue: number,
    actorId: bigint | null,
  ): Promise<{ skuId: string; expiredStock: number }> {
    if (!Number.isInteger(value) || value < 0 || !Number.isInteger(expectedValue) || expectedValue < 0) {
      throw AppException.validation('Expired stock must be a whole number, zero or more.');
    }
    const sku = await this.db.productSku.findFirst({
      where: { id: skuId, ownerKey: 0, deletedAt: null },
      select: { productId: true, skuList: { select: { code: true } } },
    });
    if (!sku) throw AppException.notFound('SKU not found.');
    const done = await this.db.productSku.updateMany({
      where: { id: skuId, ownerKey: 0, deletedAt: null, expiredStock: expectedValue },
      data: { expiredStock: value },
    });
    if (done.count === 0) {
      throw AppException.conflict(
        `Expired stock for ${sku.skuList.code} moved while this page was open. Reload to see the current figure.`,
      );
    }
    await Promise.all([
      this.cache.bumpVersion('catalog'),
      this.cache.bumpVersion('admincount'),
      this.cache.bumpVersion('reports'),
      this.invalidate(sku.productId),
    ]);
    this.activity.record({
      action: 'sku.stock_changed',
      entityType: 'sku',
      entityId: skuId.toString(),
      entityLabel: sku.skuList.code,
      summary: `${sku.skuList.code}: expired stock ${expectedValue} → ${value}`,
      actorId,
      diff: { expiredStock: [expectedValue, value] },
    });
    return { skuId: skuId.toString(), expiredStock: value };
  }
}
