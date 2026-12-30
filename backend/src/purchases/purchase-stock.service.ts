import { Injectable } from '@nestjs/common';
import { withDeadlockRetry } from '../common/db/retry-transaction';
import { AppException } from '../common/errors/app.exception';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import type { PurchaseOrder } from '../prisma/catalog/generated';
import {
  assertWorth,
  lockOrders,
  log,
  recalc,
  type Tx,
} from './purchase-order-core';
import { PurchaseOrdersWriteService } from './purchase-orders-write.service';
import { PurchaseStockMoves, type StockEvent } from './purchase-stock-moves';
import { maskOwner, type PurchaseCaps } from './purchases.access';
import {
  canFinish,
  FINISH_MIN_RECEIVED_PERCENT,
  orderRef,
  suggestedAdd,
} from './purchases.calc';
import type {
  PurchaseResetType,
  PurchaseStockLineInput,
} from './purchases.inputs';
import type { PurchaseStockPreviewModel } from './purchases.models';

const refuseReason = (o: PurchaseOrder): string | null => {
  if (o.status === 'processing') {
    return canFinish(o.orderedQty, o.receivedQty)
      ? null
      : `At least ${FINISH_MIN_RECEIVED_PERCENT}% must be received first.`;
  }
  if (o.status === 'finished') {
    return o.unhandledQty > 0
      ? null
      : 'All received units are already in stock.';
  }
  return 'The order must be in processing.';
};

@Injectable()
export class PurchaseStockService {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly moves: PurchaseStockMoves,
    private readonly orders: PurchaseOrdersWriteService,
  ) {}

  /** What the confirm pop-up shows. Read straight from the database. */
  async preview(
    orderIds: bigint[],
    caps: PurchaseCaps,
  ): Promise<PurchaseStockPreviewModel> {
    const orders = await this.db.purchaseOrder.findMany({
      where: { id: { in: orderIds }, deletedAt: null },
      include: { items: { orderBy: { id: 'asc' } } },
      orderBy: { id: 'asc' },
    });
    const ready = orders.filter((o) => refuseReason(o) === null);
    const items = ready.flatMap((o) =>
      o.items.filter((i) => suggestedAdd(i.receivedQty, i.handledQty) > 0),
    );
    const skus = new Map(
      (
        await this.db.productSku.findMany({
          where: { id: { in: items.map((i) => i.skuId) } },
          select: { id: true, stock: true },
        })
      ).map((s) => [s.id, s]),
    );
    return {
      rows: items.map((i) => ({
        orderId: String(i.orderId),
        orderRef: orderRef(i.orderId),
        itemId: String(i.id),
        productName: i.productName,
        productImage: i.productImage,
        skuId: String(i.skuId),
        skuCode: i.skuCode,
        skuVariant: i.skuVariant,
        skuCountry: i.skuCountry,
        skuKind: i.skuKind,
        skuOwner: maskOwner(i.skuOwner, caps),
        qty: i.qty,
        receivedQty: i.receivedQty,
        pending: suggestedAdd(i.receivedQty, i.handledQty),
        currentStock: skus.get(i.skuId)?.stock ?? 0,
      })),
      skipped: orders.flatMap((o) => {
        const reason = refuseReason(o);
        return reason
          ? [{ id: String(o.id), ref: orderRef(o.id), reason }]
          : [];
      }),
    };
  }

  /**
   * Add every received unit and finish the orders. `lines` says what the person
   * saw waiting; anything that moved since is a refusal, never a silent difference.
   */
  async confirm(
    lines: PurchaseStockLineInput[],
    actorId: bigint,
  ): Promise<string[]> {
    const byItem = new Map(lines.map((l) => [BigInt(l.itemId), l]));
    if (byItem.size !== lines.length)
      throw AppException.validation('Each product can appear once.');
    const found = await this.db.purchaseOrderItem.findMany({
      where: { id: { in: [...byItem.keys()] } },
      select: { orderId: true },
    });
    const orderIds = [...new Set(found.map((f) => f.orderId))];
    if (orderIds.length === 0)
      throw AppException.conflict('These orders changed. Reload.');

    const events = await withDeadlockRetry(
      () =>
        this.db.$transaction(
          (tx) => this.confirmIn(tx, orderIds, byItem, actorId),
          { timeout: 60_000 },
        ),
      'purchase confirm stock',
    );
    for (const id of orderIds) this.orders.audit(id, 'finished', actorId);
    await this.moves.afterCommit(events, actorId);
    return orderIds.map(String);
  }

  private async confirmIn(
    tx: Tx,
    orderIds: bigint[],
    byItem: Map<bigint, PurchaseStockLineInput>,
    actorId: bigint,
  ): Promise<StockEvent[]> {
    const orders = await lockOrders(tx, orderIds);
    for (const id of orderIds) {
      const o = orders.get(id);
      const reason = o ? refuseReason(o) : 'This order no longer exists.';
      if (reason)
        throw AppException.conflict(`${orderRef(id)}: ${reason}`, {
          rule: 'cannot_confirm',
        });
    }
    const items = await tx.purchaseOrderItem.findMany({
      where: { orderId: { in: orderIds } },
      orderBy: [{ skuId: 'asc' }, { id: 'asc' }],
    });
    const plan = items.flatMap((item) => {
      const pending = suggestedAdd(item.receivedQty, item.handledQty);
      const line = byItem.get(item.id);
      if (pending !== (line?.pendingSeen ?? 0)) {
        throw AppException.conflict(
          `${orderRef(item.orderId)}: the received units of ${item.skuCode} changed. Reload.`,
          { rule: 'moved' },
        );
      }
      if (!line || pending === 0) return [];
      return [{ item, qty: pending }];
    });
    if (plan.length === 0)
      throw AppException.conflict('There is nothing left to add. Reload.');

    const skus = await this.moves.lockSkus(
      tx,
      plan.map((p) => p.item.skuId),
    );
    const events: StockEvent[] = [];
    for (const { item, qty } of plan) {
      const sku = skus.get(item.skuId);
      if (!sku || sku.deletedAt || sku.ownerKey !== 0n) {
        throw AppException.conflict(
          `${orderRef(item.orderId)}: the SKU ${item.skuCode} is archived. Restore it first.`,
          { rule: 'sku_archived' },
        );
      }
      // No expiry date here, on purpose: this section only sources units. They
      // go in undated, like units that come back from a customer.
      const before = sku.stock;
      await this.moves.moveSku(tx, sku, qty);
      await tx.purchaseStockMove.create({
        data: {
          orderId: item.orderId,
          itemId: item.id,
          productId: sku.productId,
          skuId: sku.id,
          skuListId: sku.skuListId,
          skuCode: item.skuCode,
          kind: 'add',
          qty,
          received: qty,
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
        kind: 'add',
        before,
        after: sku.stock,
      });
      await tx.purchaseOrderItem.update({
        where: { id: item.id },
        data: { handledQty: item.receivedQty, addedQty: { increment: qty } },
      });
    }
    await this.moves.moveRollups(tx, events, skus);

    const now = new Date();
    for (const id of orderIds) {
      const first = orders.get(id)!.status === 'processing';
      if (first) {
        assertWorth(orders.get(id)!);
        await tx.purchaseOrder.update({
          where: { id },
          data: {
            status: 'finished',
            statusAt: now,
            statusBy: actorId,
            finishedAt: now,
          },
        });
      }
      await recalc(tx, id);
      await log(
        tx,
        id,
        first ? 'finished' : 'stock_added',
        {
          lines: plan
            .filter((p) => p.item.orderId === id)
            .map((p) => ({
              sku: p.item.skuCode,
              received: p.qty,
              added: p.qty,
            })),
        },
        actorId,
      );
    }
    return events;
  }

  // ── Resets ────────────────────────────────────────────────────────────────

  /**
   *   supplier_payment  void every payment
   *   received_goods    stock back out, deliveries void, back to Processing
   *   products          the above + payments + products, back to Payment Approval
   *   full              everything, back to Pending; the history stays
   *
   * A reset is never refused: whatever the type names is gone, sold units or not.
   */
  async reset(
    orderId: bigint,
    type: PurchaseResetType,
    actorId: bigint,
  ): Promise<void> {
    const events = await withDeadlockRetry(
      () =>
        this.db.$transaction(
          (tx) => this.orders.resetIn(tx, orderId, type, actorId),
          {
            timeout: 60_000,
          },
        ),
      `purchase reset ${type}`,
    );
    this.orders.audit(orderId, `reset (${type})`, actorId);
    await this.moves.afterCommit(events, actorId);
  }
}
