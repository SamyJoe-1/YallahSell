import { Injectable } from '@nestjs/common';
import { Prisma } from '../prisma/catalog/generated';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { AppException } from '../common/errors/app.exception';
import { ActivityService } from '../activity/activity.service';
import { ActorLabelService } from './actor-label.service';
import { OrderItemsService } from './order-items.service';
import { lockOrder } from './order-lock';
import { bumpOrderViews } from './orders.cache';
import { CacheService } from '../cache/cache.service';

export interface FinalPriceRequestView {
  id: string;
  orderId: string;
  status: 'pending' | 'approved' | 'rejected';
  oldTotal: string;
  newTotal: string;
  rejectReason: string | null;
  requestedById: string;
  requestedByName: string | null;
  decidedByName: string | null;
  createdAt: Date;
  decidedAt: Date | null;
}

/**
 * "Send to Review" for the order FINAL price.
 *
 * ▲ ONE PRICE RULE. Approval does not re-implement anything: it calls
 * `OrderItemsService.applyFinalTotal` — the very method a direct edit runs —
 * inside the same transaction that flips the request to `approved`. The floor
 * (>= primary), the closed-order lock, the lift sync and the audit row are
 * therefore identical for both paths.
 *
 * CONCURRENCY. Deciding is an atomic conditional update
 * (`WHERE id = ? AND status = 'pending'`): two supervisors clicking at once
 * produce exactly one winner, the loser gets a sentence. Filing a request
 * deletes the order's previous pending/rejected one in the same transaction, so
 * "the newest request is the only live one" holds under races too.
 *
 * CACHE POLICY: no cache of its own — rows are read by primary key / the
 * (order_id, status) index. The orders queue is a cached read, so every write
 * here calls `bumpOrderViews` (its single invalidation hook).
 */
@Injectable()
export class FinalPriceRequestsService {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly items: OrderItemsService,
    private readonly activity: ActivityService,
    private readonly actorLabels: ActorLabelService,
    private readonly cache: CacheService,
  ) {}

  /** File (or replace) the order's final-price request. */
  async request(
    orderId: bigint,
    total: string,
    actorId: bigint,
  ): Promise<void> {
    let value: Prisma.Decimal;
    try {
      value = new Prisma.Decimal(total);
    } catch {
      throw AppException.validation('Enter a valid price');
    }
    if (value.isNegative()) {
      throw AppException.validation('Final price cannot be negative');
    }
    const actorLabel = await this.actorLabels.labelFor(actorId);

    await this.db.$transaction(async (tx) => {
      await this.items.assertFinalPriceOpen(tx, orderId);
      const order = await tx.order.findFirst({
        where: { id: orderId, deletedAt: null },
        select: {
          id: true,
          primaryTotal: true,
          grandTotal: true,
          finalTotal: true,
        },
      });
      if (!order) throw AppException.notFound('Order not found');
      if (value.lessThan(order.primaryTotal)) {
        throw AppException.validation(
          `The final price cannot be below the order total (${order.primaryTotal.toFixed(2)})`,
        );
      }
      const current = order.finalTotal ?? order.grandTotal;
      if (value.equals(current)) {
        throw AppException.validation(
          'That is already the final price of this order',
        );
      }

      // The new request replaces any pending / rejected one. Approved rows stay.
      await tx.orderFinalPriceRequest.deleteMany({
        where: { orderId, status: { in: ['pending', 'rejected'] } },
      });
      await tx.orderFinalPriceRequest.create({
        data: {
          orderId,
          requestedBy: actorId,
          oldTotal: current,
          newTotal: value,
        },
      });

      this.activity.record({
        action: 'order.final_total_requested',
        entityType: 'order',
        entityId: order.id,
        entityLabel: String(order.id),
        summary: `Final price change requested: ${current.toFixed(2)} → ${value.toFixed(2)}`,
        diff: { finalTotal: [current.toFixed(2), value.toFixed(2)] },
        actorId,
        actorLabel,
      });
    });
    await bumpOrderViews(this.cache);
  }

  /** Approve or reject a PENDING request. */
  async decide(
    requestId: bigint,
    approve: boolean,
    reason: string | null,
    actorId: bigint,
  ): Promise<{ orderId: bigint }> {
    const actorLabel = await this.actorLabels.labelFor(actorId);
    const cleanReason = reason?.trim() ? reason.trim().slice(0, 500) : null;

    const target = await this.db.orderFinalPriceRequest.findUnique({
      where: { id: requestId },
      select: { orderId: true },
    });
    const orderId = await this.db.$transaction(async (tx) => {
      // Order first, request second: the order a status change locks them in.
      if (approve && target) await lockOrder(tx, target.orderId);
      // Atomic claim — the single winner of a double click / two supervisors.
      const claimed = await tx.orderFinalPriceRequest.updateMany({
        where: { id: requestId, status: 'pending' },
        data: {
          status: approve ? 'approved' : 'rejected',
          decidedBy: actorId,
          decidedAt: new Date(),
          rejectReason: approve ? null : cleanReason,
        },
      });
      if (claimed.count !== 1) {
        throw AppException.validation(
          'This request was already decided or replaced by a newer one',
        );
      }
      const row = await tx.orderFinalPriceRequest.findUniqueOrThrow({
        where: { id: requestId },
      });
      if (approve) {
        // Same rules as a direct edit; throws (and rolls the claim back) if the
        // order closed or the floor moved since the request was filed.
        await this.items.applyFinalTotal(
          tx,
          row.orderId,
          row.newTotal.toFixed(2),
          actorId,
          actorLabel,
        );
      } else {
        this.activity.record({
          action: 'order.final_total_rejected',
          entityType: 'order',
          entityId: row.orderId,
          entityLabel: String(row.orderId),
          summary: `Final price request rejected (${row.oldTotal.toFixed(2)} → ${row.newTotal.toFixed(2)})${cleanReason ? `: ${cleanReason}` : ''}`,
          diff: {},
          actorId,
          actorLabel,
        });
      }
      return row.orderId;
    });

    if (approve) await this.items.afterFinalTotalChange(orderId);
    else await bumpOrderViews(this.cache);
    return { orderId };
  }

  /** The newest request of an order (any status), or null. */
  async latestForOrder(orderId: bigint): Promise<FinalPriceRequestView | null> {
    const row = await this.db.orderFinalPriceRequest.findFirst({
      where: { orderId },
      orderBy: { id: 'desc' },
    });
    return row ? this.view(row) : null;
  }

  /** One request by id (the queue pop-up opens it from the row's flag). */
  async byId(id: bigint): Promise<FinalPriceRequestView | null> {
    const row = await this.db.orderFinalPriceRequest.findUnique({
      where: { id },
    });
    return row ? this.view(row) : null;
  }

  /**
   * Live (pending) request id per order for a page of the queue — ONE query on
   * idx_fpr_order keyed on the page's ids, no join on the list path.
   */
  async pendingByOrder(orderIds: bigint[]): Promise<Map<string, string>> {
    if (orderIds.length === 0) return new Map();
    const rows = await this.db.orderFinalPriceRequest.findMany({
      where: { orderId: { in: orderIds }, status: 'pending' },
      select: { id: true, orderId: true },
    });
    return new Map(rows.map((r) => [r.orderId.toString(), r.id.toString()]));
  }

  private async view(r: {
    id: bigint;
    orderId: bigint;
    status: 'pending' | 'approved' | 'rejected';
    oldTotal: Prisma.Decimal;
    newTotal: Prisma.Decimal;
    rejectReason: string | null;
    requestedBy: bigint;
    decidedBy: bigint | null;
    createdAt: Date;
    decidedAt: Date | null;
  }): Promise<FinalPriceRequestView> {
    const [requestedByName, decidedByName] = await Promise.all([
      this.actorLabels.labelFor(r.requestedBy),
      r.decidedBy ? this.actorLabels.labelFor(r.decidedBy) : null,
    ]);
    return {
      id: r.id.toString(),
      orderId: r.orderId.toString(),
      status: r.status,
      oldTotal: r.oldTotal.toFixed(2),
      newTotal: r.newTotal.toFixed(2),
      rejectReason: r.rejectReason,
      requestedById: r.requestedBy.toString(),
      requestedByName,
      decidedByName,
      createdAt: r.createdAt,
      decidedAt: r.decidedAt,
    };
  }
}
