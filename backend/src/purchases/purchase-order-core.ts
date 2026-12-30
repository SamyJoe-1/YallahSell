import { AppException } from '../common/errors/app.exception';
import { Prisma, type PurchaseOrder } from '../prisma/catalog/generated';
import { orderOwed, orderTotals, paymentState } from './purchases.calc';

/**
 * What every write on a purchase order shares. The order row is locked by the
 * FIRST statement of the transaction, so the reads after it see the latest
 * committed state, and two people on one order always go one after the other.
 */

export type Tx = Prisma.TransactionClient;
const D = Prisma.Decimal;

export async function lockOrders(
  tx: Tx,
  ids: readonly bigint[],
): Promise<Map<bigint, PurchaseOrder>> {
  const sorted = [...new Set(ids)].sort((a, b) => (a < b ? -1 : 1));
  if (sorted.length === 0) return new Map();
  await tx.$queryRaw`
    SELECT id FROM purchase_orders WHERE id IN (${Prisma.join(sorted)}) ORDER BY id FOR UPDATE`;
  const rows = await tx.purchaseOrder.findMany({
    where: { id: { in: sorted }, deletedAt: null },
  });
  return new Map(rows.map((r) => [r.id, r]));
}

export async function lockOrder(tx: Tx, id: bigint): Promise<PurchaseOrder> {
  const order = (await lockOrders(tx, [id])).get(id);
  if (!order) throw AppException.notFound('This order was deleted.');
  return order;
}

export async function paidSum(
  tx: Tx,
  orderId: bigint,
): Promise<Prisma.Decimal> {
  const r = await tx.purchasePayment.aggregate({
    where: { orderId, voidedAt: null, kind: 'paid' },
    _sum: { amount: true },
  });
  return r._sum.amount ?? new D(0);
}

/** DECIMAL(14,2). */
const MAX_TOTAL = new D('999999999999.99');

/** One credit row per order, always saying what is really left to pay. */
async function followCredit(
  tx: Tx,
  order: PurchaseOrder,
  left: Prisma.Decimal,
): Promise<void> {
  if (left.lte(0)) return;
  const amount = { amount: left, currencyCode: order.currencyCode };
  const done = await tx.purchasePayment.updateMany({
    where: { orderId: order.id, kind: 'credit', voidedAt: null },
    data: amount,
  });
  if (done.count === 0)
    await tx.purchasePayment.create({
      data: {
        orderId: order.id,
        kind: 'credit',
        ...amount,
        createdBy: order.statusBy,
      },
    });
}

/**
 * The only writer of the stored totals. Refuses an order worth less than was
 * paid. New delivery fees come in here, not in an update before it: the table's
 * own "never over what we owe" check would fail between the two.
 */
export async function recalc(
  tx: Tx,
  orderId: bigint,
  newFees?: Prisma.Decimal,
): Promise<PurchaseOrder> {
  const [order, items, [side]] = await Promise.all([
    tx.purchaseOrder.findUniqueOrThrow({ where: { id: orderId } }),
    tx.purchaseOrderItem.findMany({ where: { orderId } }),
    tx.$queryRaw<{ paid: Prisma.Decimal; credit: bigint; last: Date | null }[]>`
      SELECT COALESCE(SUM(CASE WHEN kind = 'paid' THEN amount END), 0) AS paid,
             COUNT(CASE WHEN kind = 'credit' THEN 1 END) AS credit,
             (SELECT MAX(received_at) FROM purchase_deliveries
               WHERE order_id = ${orderId} AND voided_at IS NULL) AS last
        FROM purchase_payments
       WHERE order_id = ${orderId} AND voided_at IS NULL`,
  ]);
  const paid = new D(side.paid);
  const deliveryFees = newFees ?? order.deliveryFees;
  const t = orderTotals(
    items,
    {
      buying: order.buyingTyped,
      selling: order.sellingTyped,
      tax: order.taxTyped,
    },
    deliveryFees,
  );
  if (t.owed.lt(paid)) {
    throw AppException.validation(
      `${paid.toFixed(2)} ${order.currencyCode} is already paid, so the order can't go below that. Remove a payment first.`,
      { rule: 'below_paid' },
    );
  }
  if ([t.buying, t.selling, t.owed].some((v) => v.gt(MAX_TOTAL))) {
    throw AppException.validation(
      'The total of this order is too large. Check the prices and quantities.',
      { rule: 'too_large' },
    );
  }
  // Goods on the way or here and nothing paid: that is a debt, never "unset".
  const owing =
    Number(side.credit) > 0 ||
    order.status === 'processing' ||
    order.status === 'finished';
  const sum = (f: (i: (typeof items)[number]) => number): number =>
    items.reduce((a, i) => a + f(i), 0);
  const state = paymentState(t.owed, paid, owing);
  if (state === 'credit') await followCredit(tx, order, t.owed.sub(paid));
  return tx.purchaseOrder.update({
    where: { id: orderId },
    data: {
      buyingTotal: t.buying,
      sellingTotal: t.selling,
      taxTotal: t.tax,
      deliveryFees,
      paidTotal: paid,
      paymentState: state,
      orderedQty: sum((i) => i.qty),
      receivedQty: sum((i) => i.receivedQty),
      unhandledQty: sum((i) => i.receivedQty - i.handledQty),
      receivedAt: side.last,
    },
  });
}

/**
 * One line of the order's history, written with the action itself. Buying-side
 * numbers go under `cost` and payments under `money`, so a reader without that
 * permission gets the line without them. Never put a phone or email in here.
 */
export type LogData = {
  cost?: Record<string, unknown>;
  money?: Record<string, unknown>;
} & Record<string, unknown>;

export async function log(
  tx: Tx,
  orderId: bigint,
  action: string,
  data: LogData | null,
  actorId: bigint | null,
): Promise<void> {
  await tx.purchaseOrderLog.create({
    data: {
      orderId,
      action,
      data: data === null ? Prisma.DbNull : (data as Prisma.InputJsonObject),
      actorId,
    },
  });
}

export const CLOSED: ReadonlySet<string> = new Set(['cancelled']);

export function assertOpen(order: PurchaseOrder): void {
  if (CLOSED.has(order.status)) {
    throw AppException.conflict(
      `This order is ${order.status}. Reset it first.`,
      { rule: 'closed' },
    );
  }
}

/** From Processing on, products and money are locked. */
export const isLocked = (order: Pick<PurchaseOrder, 'status'>): boolean =>
  order.status === 'processing' || order.status === 'finished';

/**
 * What a change on a locked order does to its money:
 *   update  everything is worked out again, wallets included
 *   keep    only the thing itself changes, every total stays as it was
 */
export type TotalsChoice = 'update' | 'keep';

/** `unlock` = this person holds UNLOCK_KEY. The page asks; the server insists. */
export const UNLOCK_KEY = 'purchases.orders.editLocked';
export function assertEditable(
  order: PurchaseOrder,
  unlock: boolean,
  choice: TotalsChoice | null | undefined,
): void {
  assertOpen(order);
  if (!isLocked(order)) return;
  if (!unlock) {
    throw AppException.conflict(
      `This order is ${order.status === 'finished' ? 'finished' : 'in Processing'}, so its products and totals are locked. You need the "Edit locked orders" permission.`,
      { rule: 'locked' },
    );
  }
  if (!choice) {
    throw AppException.conflict(
      'This order is locked. Choose what happens to its totals first.',
      { rule: 'needs_choice' },
    );
  }
}

/** Nothing to pay means something is missing, so the order can't move or stay. */
export function assertWorth(
  order: Pick<
    PurchaseOrder,
    'orderedQty' | 'buyingTotal' | 'taxTotal' | 'deliveryFees'
  >,
): void {
  if (order.orderedQty === 0)
    throw AppException.validation('Add a product first.');
  if (orderOwed(order).lte(0)) {
    throw AppException.validation(
      'The total to pay is 0. Check the products and their prices.',
      { rule: 'no_total' },
    );
  }
}
