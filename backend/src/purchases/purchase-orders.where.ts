import type { Prisma } from '../prisma/catalog/generated';
import {
  COUNTED_WHERE,
  DEADLINE_SOON_DAYS,
  OPEN_STATUSES,
  searchOrders,
} from './purchases.calc';
import type {
  PurchaseOrdersArgs,
  PurchaseWalletArgs,
} from './purchases.inputs';
import {
  cairoDay,
  dayDate,
  purchaseWindow,
  windowDays,
} from './purchases.time';

const DAY_MS = 86_400_000;

/** Today in Cairo, the way a DATE column holds it. */
export const today = (): Date => dayDate(cairoDay());

/** The orders of a wallet: the list's own filters, only what counts. */
export const walletOrders = (args: PurchaseWalletArgs): PurchaseOrdersArgs => ({
  ...args,
  supplierIds: args.supplierId ? [args.supplierId] : args.supplierIds,
  wallet: true,
});

/**
 * The one place that turns the filters into orders. The list, the cards, the
 * exports and the payments (those OF these orders) all start here.
 */
export function ordersWhere(
  args: Partial<PurchaseOrdersArgs> & Pick<PurchaseOrdersArgs, 'datePreset'>,
  f: Prisma.PurchaseOrderFieldRefs,
): Prisma.PurchaseOrderWhereInput {
  const and: Prisma.PurchaseOrderWhereInput[] = [
    args.wallet ? COUNTED_WHERE : { deletedAt: null },
  ];
  if (args.ids?.length) {
    and.push({
      id: { in: args.ids.filter((v) => /^\d{1,18}$/.test(v)).map(BigInt) },
    });
    return { AND: and };
  }
  const w = purchaseWindow(args);
  if (w.gte || w.lt) {
    and.push(
      args.dateField === 'finished'
        ? { finishedAt: w }
        : args.dateField === 'updated'
          ? { updatedAt: w }
          : args.dateField === 'deadline'
            ? { deadline: windowDays(w) }
            : { createdAt: w },
    );
  }
  if (args.statuses?.length) and.push({ status: { in: args.statuses } });
  if (args.payments?.length) and.push({ paymentState: { in: args.payments } });
  if (args.supplierIds?.length)
    and.push({ supplierId: { in: args.supplierIds } });
  if (args.productIds?.length)
    and.push({ items: { some: { productId: { in: args.productIds } } } });
  if (args.type) and.push({ items: { some: { skuKind: args.type } } });
  if (args.fromCountryId) and.push({ fromCountryId: args.fromCountryId });
  if (args.toCountryId) and.push({ toCountryId: args.toCountryId });
  if (args.transport) and.push({ transport: args.transport });
  if (args.currency) and.push({ currencyCode: args.currency });
  if (args.notInStock)
    and.push({ status: 'finished', unhandledQty: { gt: 0 } });

  // 'any' is the Receiving card: something has arrived, partly or all of it.
  if (args.receiving === 'any') and.push({ receivedQty: { gt: 0 } });
  if (args.receiving === 'none') and.push({ receivedQty: 0 });
  if (args.receiving === 'partial')
    and.push({ receivedQty: { gt: 0, lt: f.orderedQty } });
  if (args.receiving === 'full')
    and.push({ receivedQty: { gt: 0, gte: f.orderedQty } });

  const open: Prisma.PurchaseOrderWhereInput = {
    status: { in: [...OPEN_STATUSES] },
  };
  const now = today();
  if (args.deadline === 'none') and.push({ deadline: null });
  if (args.deadline === 'overdue') and.push(open, { deadline: { lt: now } });
  if (args.deadline === 'soon') {
    and.push(open, {
      deadline: {
        gte: now,
        lte: new Date(now.getTime() + DEADLINE_SOON_DAYS * DAY_MS),
      },
    });
  }

  const q = args.search?.trim();
  if (q) and.push(searchOrders(q));
  return { AND: and };
}
