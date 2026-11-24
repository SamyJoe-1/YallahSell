/**
 * "Finished for its type" — the moment behind the ✓ on /orders.
 *
 *   call_center      confirmed / cancelled
 *   every other type returned, or delivered — and, when the order is
 *                    finance-managed, only once it is PAID (then the paid
 *                    moment is the finish).
 *
 * A cancelled order is finished for every type (see above). Anything else is still
 * open → null.
 *
 * ▲ DIFFERS from `OrdersService.list` (orders.service.ts) on ONE point, on purpose:
 *   a CANCELLED order is finished for EVERY type here. The queue only marks a
 *   cancelled call-center order, so a cancelled drop-shipping order keeps its
 *   "still running" dot there. On the Clients page that read as a cancelled order
 *   that is somehow still active, which is wrong: cancelled is a terminal state.
 */
export interface FinishedInput {
  type: string;
  status: string;
  payment: string | null;
  financeManaged: boolean;
  confirmedAt: Date | null;
  cancelledAt: Date | null;
  closedAt: Date | null;
  deliveredAt: Date | null;
  returnedAt: Date | null;
  paidAt: Date | null;
  /** Last-resort stamp for a cancelled order that somehow has no cancel timestamp. */
  createdAt: Date;
}

export function finishedAtOf(o: FinishedInput): Date | null {
  const payment = o.payment ?? 'unpaid';
  if (o.status === 'cancelled') return o.cancelledAt ?? o.closedAt ?? o.createdAt;
  if (o.type === 'call_center') {
    return o.status === 'confirmed' ? o.confirmedAt : null;
  }
  if (o.status === 'returned') return o.returnedAt;
  if (o.status === 'delivered' && !(o.financeManaged && payment === 'unpaid')) {
    return payment === 'paid' ? (o.paidAt ?? o.deliveredAt) : o.deliveredAt;
  }
  return null;
}
