import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '../prisma/catalog/generated';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { StorefrontPublisherService } from '../cache-admin/storefront-publisher.service';
import { ActivityService } from '../activity/activity.service';
import { StockBandService } from '../notifications/stock-band.service';
import { moveOfferUnits, moveTotals } from '../sku-list/sku-list.store';
import { PerishableService } from './perishable.service';
import { Batch, capToStock, consume, expiringN, reconcile } from './perishable.math';

type Tx = Prisma.TransactionClient;

interface Expired {
  batchId: bigint;
  n: number;
}

/** What one SKU's transaction did — applied to caches/feeds after commit. */
export interface SkuTickResult {
  productId: number;
  skuId: bigint;
  code: string;
  stockBefore: number;
  batchesChanged: boolean;
  expired: Expired[];
}

/**
 * Perishable reconcile + expiry tick (every 60s, one replica via Redis lock).
 *
 * Per tracked perishable platform SKU, ONE transaction:
 *   lock product_skus row (FOR UPDATE) → lock sku_list row → read order moves
 *   since the tracker's cut → consume batches (earliest expiry first) → cap to
 *   stock → expire due batches (stock −n, sku_list −n, offer −n,
 *   expired_stock +n, close batch) → re-baseline the tracker.
 *
 * MOVE WINDOW (order_stock_moves.created_at is TIMESTAMP(0)): `cut` = tick
 * start floored to the second; this tick counts moves in (last_tick_at, cut]
 * and stores last_tick_at = cut, so consecutive windows tile with no overlap
 * and no gap. Moves with created_at > cut are already inside `stock` (every
 * order writer updates stock and inserts its move while holding this row's
 * lock, which we now hold, so all of them are committed and visible), so the
 * baseline is taken AS OF the cut: stockAtCut = stock − Σqty(after cut). Those
 * moves are then counted exactly once, by the next tick.
 *
 * Only CANDIDATE SKUs are locked (see `sweep`). A skipped SKU's tracker stays
 * valid: nothing moved, and a batch insert bumps stock and last_stock together.
 *
 * Expiry is the adjustStock writer's effect, written inline: adjustStock is a
 * compare-and-swap on a typed figure in its own transaction and cannot join
 * this locked one without restructuring it.
 */
@Injectable()
export class PerishableTickService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PerishableTickService.name);
  static readonly TICK_MS = 60_000;
  static readonly LOCK_KEY = 'perishable:tick:lock';
  static readonly LOCK_TTL_S = 55;
  static readonly PAGE = 500;
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly storefront: StorefrontPublisherService,
    private readonly activity: ActivityService,
    private readonly stockBands: StockBandService,
    private readonly perishable: PerishableService,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.tick(), PerishableTickService.TICK_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  /** Returns false when the tick did not run (lock held elsewhere / Redis down). */
  async tick(now: Date = new Date()): Promise<boolean> {
    if (this.running) return false; // never overlap on one replica
    this.running = true;
    try {
      let got: boolean;
      try {
        got = await this.cache.setNx(
          PerishableTickService.LOCK_KEY,
          now.toISOString(),
          PerishableTickService.LOCK_TTL_S,
        );
      } catch (e) {
        this.logger.error(`Perishable tick SKIPPED — Redis unavailable: ${(e as Error).message}`);
        return false;
      }
      if (!got) return false;
      await this.sweep(new Date(Math.floor(now.getTime() / 1000) * 1000));
      return true;
    } catch (e) {
      this.logger.error(`Perishable tick FAILED: ${(e as Error).message}`, (e as Error).stack);
      return false;
    } finally {
      this.running = false;
    }
  }

  /**
   * Candidates only — unlocked, set-based, paged by id. A SKU is processed when
   * it has no tracker, an order move after its last tick, a due open batch, or
   * stock that drifted from the tracker (unlogged writers: adjustStock, bulk,
   * sync). Everything else is skipped with no writes.
   */
  private async sweep(cut: Date): Promise<void> {
    let anyExpired = false;
    try {
      await this.sweepPages(cut, () => {
        anyExpired = true;
      });
    } finally {
      if (anyExpired) {
        // Same namespaces adjustStock's private invalidate() bumps + storefront — once per sweep.
        await Promise.all(
          ['catalog', 'admincount', 'export', 'reports', 'insights', 'lp', 'sellcfg'].map((ns) =>
            this.cache.bumpVersion(ns),
          ),
        );
        this.storefront.publish(['catalog']);
      }
    }
  }

  private async sweepPages(cut: Date, onExpired: () => void): Promise<void> {
    let afterId = 0n;
    for (;;) {
      const page = await this.db.$queryRaw<{ id: bigint }[]>`
        SELECT s.id FROM product_skus s
          JOIN products p ON p.id = s.product_id
          LEFT JOIN perishable_trackers t ON t.product_sku_id = s.id
         WHERE p.perishable = 1 AND s.owner_key = 0 AND s.deleted_at IS NULL
           AND s.id > ${afterId}
           AND (t.product_sku_id IS NULL
                OR s.stock <> t.last_stock
                OR EXISTS (SELECT 1 FROM order_stock_moves m
                            WHERE m.sku_id = s.id AND m.created_at > t.last_tick_at)
                OR EXISTS (SELECT 1 FROM stock_batches b
                            WHERE b.product_sku_id = s.id AND b.closed_at IS NULL
                              AND b.expires_at <= ${cut}))
         ORDER BY s.id
         LIMIT ${PerishableTickService.PAGE}`;
      for (const { id } of page) {
        try {
          const res = await this.db.$transaction((tx) => this.processSku(tx, BigInt(id), cut));
          if (res && (await this.afterCommit(res))) onExpired();
        } catch (e) {
          this.logger.error(`Perishable tick failed for SKU ${String(id)}: ${(e as Error).message}`);
        }
      }
      if (page.length < PerishableTickService.PAGE) break;
      afterId = BigInt(page[page.length - 1].id);
    }
  }

  /** One SKU, inside the caller's transaction. Null = no longer perishable/platform/live. */
  async processSku(tx: Tx, skuId: bigint, cut: Date): Promise<SkuTickResult | null> {
    const locked = await tx.$queryRaw<
      { stock: number | bigint; product_id: number; sku_list_id: bigint; code: string }[]
    >`
      SELECT s.stock, s.product_id, s.sku_list_id, l.code
        FROM product_skus s
        JOIN products p ON p.id = s.product_id
        JOIN sku_list l ON l.id = s.sku_list_id
       WHERE s.id = ${skuId} AND s.owner_key = 0 AND s.deleted_at IS NULL AND p.perishable = 1
         FOR UPDATE OF s`;
    if (locked.length === 0) return null;
    const row = locked[0];
    const stockNow = Number(row.stock);
    const skuListId = BigInt(row.sku_list_id);
    await tx.$queryRaw`SELECT id FROM sku_list WHERE id = ${skuListId} FOR UPDATE`;

    const tracker = await tx.perishableTracker.findUnique({ where: { productSkuId: skuId } });
    // A newer (or same-cut) tick already handled this SKU — overlapping/late run.
    if (tracker && tracker.lastTickAt.getTime() >= cut.getTime()) return null;
    let consumed = 0;
    let stockAtCut = stockNow;
    if (tracker) {
      const [m] = await tx.$queryRaw<
        { out_q: unknown; in_q: unknown; after_q: unknown }[]
      >`
        SELECT COALESCE(SUM(CASE WHEN qty < 0 AND created_at <= ${cut} THEN -qty ELSE 0 END), 0) AS out_q,
               COALESCE(SUM(CASE WHEN qty > 0 AND created_at <= ${cut} THEN qty ELSE 0 END), 0) AS in_q,
               COALESCE(SUM(CASE WHEN created_at > ${cut} THEN qty ELSE 0 END), 0) AS after_q
          FROM order_stock_moves
         WHERE sku_id = ${skuId} AND created_at > ${tracker.lastTickAt}`;
      stockAtCut = stockNow - Number(m.after_q);
      consumed = reconcile({
        lastStock: tracker.lastStock,
        stockNow: stockAtCut,
        orderOut: Number(m.out_q),
        orderIn: Number(m.in_q),
      }).consumed;
    } else {
      // No tracker: still baseline AS OF the cut, so post-cut moves are counted
      // once (by the next tick), not twice.
      const [m] = await tx.$queryRaw<{ after_q: unknown }[]>`
        SELECT COALESCE(SUM(qty), 0) AS after_q
          FROM order_stock_moves
         WHERE sku_id = ${skuId} AND created_at > ${cut}`;
      stockAtCut = stockNow - Number(m.after_q);
    }

    const open = await tx.stockBatch.findMany({
      where: { productSkuId: skuId, closedAt: null },
      select: { id: true, remaining: true, expiresAt: true },
    });
    const before: Batch[] = open.map((b) => ({ id: b.id, remaining: b.remaining, expiresAt: b.expiresAt }));
    // Cap to the as-of-cut stock: post-cut moves are consumed by the NEXT tick;
    // capping them now as well would consume them twice. Expiry still caps at stockNow.
    const after = capToStock(consume(before, consumed), stockAtCut);

    const expired: Expired[] = [];
    let left = stockNow;
    const due = after
      .filter((b) => b.expiresAt.getTime() <= cut.getTime())
      .sort((a, b) => a.expiresAt.getTime() - b.expiresAt.getTime());
    for (const b of due) {
      const n = expiringN(b, left);
      left -= n;
      expired.push({ batchId: b.id, n });
    }
    const total = stockNow - left;

    let batchesChanged = expired.length > 0;
    for (let i = 0; i < after.length; i++) {
      const b = after[i];
      const exp = expired.find((e) => e.batchId === b.id);
      if (exp) {
        await tx.stockBatch.update({
          where: { id: b.id },
          data: { remaining: 0, closedAt: cut, closedReason: 'expired', expiredQty: exp.n },
        });
      } else if (b.remaining !== before[i].remaining) {
        batchesChanged = true;
        await tx.stockBatch.update({ where: { id: b.id }, data: { remaining: b.remaining } });
      }
    }

    if (total > 0) {
      const affected = await tx.$executeRaw`
        UPDATE product_skus
           SET stock = stock - ${total},
               virtual_stock = GREATEST(CAST(virtual_stock AS SIGNED) - ${total}, 0),
               expired_stock = expired_stock + ${total}
         WHERE id = ${skuId} AND stock >= ${total}`;
      if (affected === 0) throw new Error(`locked SKU ${skuId} refused its expiry decrement`);
      await moveTotals(tx, [[skuListId, -total]]);
      await moveOfferUnits(tx, [[skuId, -total]]);
    }

    if (tracker) {
      const w = await tx.perishableTracker.updateMany({
        where: { productSkuId: skuId, lastTickAt: { lt: cut } },
        data: { lastStock: stockAtCut - total, lastTickAt: cut },
      });
      if (w.count === 0) throw new Error(`tracker for SKU ${skuId} moved past cut — rolled back`);
    } else {
      await tx.perishableTracker.create({
        data: { productSkuId: skuId, lastStock: stockAtCut - total, lastTickAt: cut },
      });
    }

    return {
      productId: row.product_id,
      skuId,
      code: row.code,
      stockBefore: stockNow,
      batchesChanged,
      expired: expired.filter((e) => e.n > 0),
    };
  }

  /** Per-SKU post-commit work. True = stock expired (sweep bumps caches once). */
  private async afterCommit(r: SkuTickResult): Promise<boolean> {
    if (r.batchesChanged) await this.perishable.invalidate(r.productId);
    if (r.expired.length === 0) return false;
    let stock = r.stockBefore;
    for (const e of r.expired) {
      const to = stock - e.n;
      this.activity.record({
        action: 'sku.stock_changed',
        entityType: 'sku',
        entityId: r.skuId.toString(),
        entityLabel: r.code,
        summary: `${r.code}: ${stock} → ${to} units (-${e.n}) — Expired batch #${e.batchId}`,
        actorId: null,
        diff: { stock: [stock, to] },
      });
      stock = to;
    }
    void this.stockBands.applyAndPublish([r.skuId], null);
    return true;
  }
}
