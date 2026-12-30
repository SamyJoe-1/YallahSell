import type { Prisma } from '../prisma/catalog/generated';
import { AppException } from '../common/errors/app.exception';
import { machineType, phasesOf } from './drop-phases';
import type { OrderStatus, OrderType } from './order-status';

export interface LockedOrder {
  status: OrderStatus;
  /** The state machine it walks (see `machineType`). */
  machine: OrderType;
  /** QS has its parcel, or is being asked for one right now. */
  atQs: boolean;
}

/**
 * Lock the order row and read what decides whether its products and prices may
 * change. Every product / price edit AND every status change take this lock, so
 * an edit can never slip in while the order is shipping.
 *
 * Read from the DB, never the cached AWB: this is a mutation decision. A push in
 * flight (`pushing`) counts, its COD may already be at QS.
 */
export async function lockOrder(
  tx: Prisma.TransactionClient,
  orderId: bigint,
): Promise<LockedOrder> {
  const [row] = await tx.$queryRaw<
    {
      status: OrderStatus;
      type: OrderType;
      call_center_on: number | boolean;
      logistic_on: number | boolean;
    }[]
  >`SELECT status, type, call_center_on, logistic_on FROM orders
     WHERE id = ${orderId} AND deleted_at IS NULL FOR UPDATE`;
  if (!row) throw AppException.notFound('Order not found');
  const parcels = await tx.$queryRaw<{ id: bigint }[]>`
    SELECT id FROM qs_shipments
     WHERE order_id = ${orderId} AND (awb IS NOT NULL OR state = 'pushing')
     LIMIT 1`;
  return {
    status: row.status,
    machine: machineType(
      row.type,
      phasesOf({
        callCenterOn: Boolean(row.call_center_on),
        logisticOn: Boolean(row.logistic_on),
      }),
    ),
    atQs: parcels.length > 0,
  };
}

/**
 * Close a price request nobody answered before the price locked. Stored as
 * `rejected` with no decider, so the reason tells it apart from a person's no.
 */
export async function cancelPendingPriceRequests(
  db: Pick<Prisma.TransactionClient, 'orderFinalPriceRequest'>,
  orderId: bigint,
  why: string,
): Promise<number> {
  const { count } = await db.orderFinalPriceRequest.updateMany({
    where: { orderId, status: 'pending' },
    data: {
      status: 'rejected',
      decidedAt: new Date(),
      rejectReason: `Cancelled automatically: ${why}`,
    },
  });
  return count;
}
