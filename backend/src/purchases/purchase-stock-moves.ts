import { Injectable } from '@nestjs/common';
import { ActivityService } from '../activity/activity.service';
import { StorefrontPublisherService } from '../cache-admin/storefront-publisher.service';
import { AppException } from '../common/errors/app.exception';
import { StockBandService } from '../notifications/stock-band.service';
import { PerishableService } from '../perishable/perishable.service';
import { Prisma, type PurchaseOrderItem } from '../prisma/catalog/generated';
import { moveOfferUnits, moveTotals } from '../sku-list/sku-list.store';
import type { Tx } from './purchase-order-core';
import { PurchasesCache } from './purchases.cache';

/**
 * The ONLY file of this section that writes existing data: units in when an
 * order is confirmed, units out when it is reset, corrected or deleted. It runs
 * inside the caller's transaction, so an order and the stock never disagree.
 *
 * Lock order: purchase orders, product_skus, sku_list, offers (each ascending),
 * the order every other stock writer uses for the last three.
 */

/** One history line for Stock Management, written after the commit. */
export interface StockEvent {
  orderId: bigint;
  skuId: bigint;
  productId: number;
  code: string;
  kind: 'add' | 'take_back';
  before: number;
  after: number;
}

interface LockedSku {
  id: bigint;
  productId: number;
  skuListId: bigint;
  stock: number;
  ownerKey: bigint;
  deletedAt: Date | null;
}

@Injectable()
export class PurchaseStockMoves {
  constructor(
    private readonly cache: PurchasesCache,
    private readonly activity: ActivityService,
    private readonly perishable: PerishableService,
    private readonly bands: StockBandService,
    private readonly storefront: StorefrontPublisherService,
  ) {}

  /**
   * Takes this order's units back out of stock. `addedQty` of the line says how
   * many are in there; the caller lowers it in the same transaction, under the
   * order's lock, so nothing goes out twice. Units already sold can't come back:
   * what is left goes out and the stock stops at 0.
   */
  async takeBack(
    tx: Tx,
    lines: ReadonlyArray<{ item: PurchaseOrderItem; units: number }>,
    actorId: bigint,
  ): Promise<StockEvent[]> {
    const wanted = lines.filter((l) => l.units > 0);
    if (wanted.length === 0) return [];
    const skus = await this.lockSkus(
      tx,
      wanted.map((l) => l.item.skuId),
    );
    const events: StockEvent[] = [];
    for (const { item, units } of wanted) {
      const sku = skus.get(item.skuId);
      const out = Math.min(units, Math.max(0, sku?.stock ?? 0));
      if (!sku || out === 0) continue;
      const before = sku.stock;
      await this.moveSku(tx, sku, -out);
      await tx.purchaseStockMove.create({
        data: {
          orderId: item.orderId,
          itemId: item.id,
          productId: sku.productId,
          skuId: sku.id,
          skuListId: sku.skuListId,
          skuCode: item.skuCode,
          kind: 'take_back',
          qty: -out,
          stockBefore: before,
          stockAfter: sku.stock,
          createdBy: actorId,
        },
      });
      events.push({
        orderId: item.orderId,
        skuId: sku.id,
        productId: sku.productId,
        code: item.skuCode,
        kind: 'take_back',
        before,
        after: sku.stock,
      });
    }
    await this.moveRollups(tx, events, skus);
    return events;
  }

  async lockSkus(
    tx: Tx,
    ids: readonly bigint[],
  ): Promise<Map<bigint, LockedSku>> {
    const sorted = [...new Set(ids)].sort((a, b) => (a < b ? -1 : 1));
    const rows = await tx.$queryRaw<
      {
        id: bigint;
        productId: number | bigint;
        skuListId: bigint;
        stock: number | bigint;
        ownerKey: bigint;
        deletedAt: Date | null;
      }[]
    >`
      SELECT id, product_id AS productId, sku_list_id AS skuListId, stock,
             owner_key AS ownerKey, deleted_at AS deletedAt
        FROM product_skus WHERE id IN (${Prisma.join(sorted)}) ORDER BY id FOR UPDATE`;
    return new Map(
      rows.map((r) => [
        BigInt(r.id),
        {
          id: BigInt(r.id),
          productId: Number(r.productId),
          skuListId: BigInt(r.skuListId),
          stock: Number(r.stock),
          ownerKey: BigInt(r.ownerKey),
          deletedAt: r.deletedAt,
        },
      ]),
    );
  }

  /** `d` is ADDED to the live number, so a sale in between is never overwritten. */
  async moveSku(tx: Tx, sku: LockedSku, d: number): Promise<void> {
    const done = await tx.$executeRaw`
      UPDATE product_skus
         SET stock = stock + ${d},
             virtual_stock = GREATEST(CAST(virtual_stock AS SIGNED) + ${d}, 0),
             on_request = 0
       WHERE id = ${sku.id} AND owner_key = 0 AND CAST(stock AS SIGNED) + ${d} >= 0`;
    if (done === 0)
      throw AppException.conflict(
        'The stock moved meanwhile. Reload and try again.',
      );
    sku.stock += d;
  }

  /** The SKU totals and the markets' available units follow the rows. */
  async moveRollups(
    tx: Tx,
    events: readonly StockEvent[],
    skus: Map<bigint, LockedSku>,
  ): Promise<void> {
    if (events.length === 0) return;
    const bySku = new Map<bigint, number>();
    for (const e of events)
      bySku.set(e.skuId, (bySku.get(e.skuId) ?? 0) + e.after - e.before);
    await moveTotals(
      tx,
      [...bySku].map(([id, d]): [bigint, number] => [
        skus.get(id)!.skuListId,
        d,
      ]),
    );
    await moveOfferUnits(tx, [...bySku]);
  }

  /** History, caches, storefront and alerts, the same a manual stock edit does. */
  async afterCommit(
    events: readonly StockEvent[],
    actorId: bigint,
  ): Promise<void> {
    if (events.length === 0) {
      await this.cache.bump();
      return;
    }
    // Direct and awaited: Stock Management builds its running balance from these.
    for (const e of events) {
      await this.activity.recordCritical({
        action: 'sku.stock_changed',
        entityType: 'sku',
        entityId: e.skuId,
        entityLabel: e.code,
        summary: `${e.code}: ${e.before} → ${e.after} units, ${e.kind === 'add' ? 'purchase' : 'declined purchase'}`,
        actorId,
        // Read by the stock report. [kind, order id]: the id never leaves for merchants.
        diff: {
          stock: [e.before, e.after],
          purchase: [e.kind, String(e.orderId)],
        },
      });
    }
    await this.cache.bumpStock();
    for (const id of new Set(events.map((e) => e.productId)))
      await this.perishable.invalidate(id);
    this.storefront.publish(['catalog']);
    void this.bands.applyAndPublish(
      [...new Set(events.map((e) => e.skuId))],
      actorId,
    );
  }
}
