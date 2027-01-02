import { Injectable } from '@nestjs/common';
import { orderBy, paginate } from '../admin/admin.util';
import { AppException } from '../common/errors/app.exception';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import {
  Prisma,
  type PurchaseOrder,
  type PurchaseOrderItem,
} from '../prisma/catalog/generated';
import {
  PurchaseAccess,
  HIDDEN,
  maskCost,
  maskOwner,
  type PurchaseCaps,
} from './purchases.access';
import {
  COUNTED_WHERE,
  cardMoney,
  cardPieces,
  isCounted,
  lineMargins,
  lineTotals,
  orderMargin,
  orderOwed,
  nextStatuses,
  orderRef,
} from './purchases.calc';
import { purchaseWindow } from './purchases.time';
import { ordersWhere, today } from './purchase-orders.where';
import { PURCHASE_TTL, PurchasesCache } from './purchases.cache';
import type { PurchaseOrdersArgs } from './purchases.inputs';
import type {
  PurchaseLogModel,
  PurchaseOrderDetailModel,
  PurchaseOrderItemModel,
  PurchaseOrderPageModel,
  PurchaseOrderRowModel,
  PurchaseOrdersSummaryModel,
  PurchasePaymentModel,
} from './purchases.models';
import { PurchasePaymentsService } from './purchase-payments.service';
import { PurchaseContacts, type ContactHider } from './purchase-contacts';
import { PurchaseSuppliersService } from './purchase-suppliers.service';

const LOG_LIMIT = 300;
type OrderRow = PurchaseOrder & {
  supplier: { name: string; logo: string | null } | null;
};
interface FirstItem {
  count: number;
  name: string;
  image: string | null;
  sku: string;
}

@Injectable()
export class PurchaseOrdersService {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: PurchasesCache,
    private readonly access: PurchaseAccess,
    private readonly payments: PurchasePaymentsService,
    private readonly suppliers: PurchaseSuppliersService,
    private readonly contacts: PurchaseContacts,
  ) {}

  private static readonly SORTS: Record<
    string,
    (dir: 'asc' | 'desc') => Prisma.PurchaseOrderOrderByWithRelationInput
  > = {
    id: (dir) => ({ id: dir }),
    createdAt: (dir) => ({ createdAt: dir }),
    updatedAt: (dir) => ({ updatedAt: dir }),
    deadline: (dir) => ({ deadline: { sort: dir, nulls: 'last' } }),
    finishedAt: (dir) => ({ finishedAt: { sort: dir, nulls: 'last' } }),
    total: (dir) => ({ sellingTotal: dir }),
    supplier: (dir) => ({ supplier: { name: dir } }),
  };

  list(
    args: PurchaseOrdersArgs,
    caps: PurchaseCaps,
  ): Promise<PurchaseOrderPageModel> {
    const w = purchaseWindow(args);
    // "Overdue" means something else tomorrow, so the day is part of the key.
    const day = args.deadline ? today() : null;
    return this.cache.read(
      'orders',
      caps,
      { args, w, day },
      PURCHASE_TTL.list,
      async () => {
        const where = this.where(args);
        const total = await this.db.purchaseOrder.count({ where });
        const { skip, take, info } = paginate(args, total);
        const rows = await this.db.purchaseOrder.findMany({
          where,
          include: { supplier: { select: { name: true, logo: true } } },
          orderBy: [
            orderBy(
              PurchaseOrdersService.SORTS,
              args.sort,
              args.dir,
              'createdAt',
            ),
            { id: 'desc' },
          ],
          skip,
          take,
        });
        return { pageInfo: info, rows: await this.rows(rows, caps) };
      },
    );
  }

  /**
   * The cards above the list, on the same filters as the rows. Status counts
   * ignore the status filter (each card owns its number); money and pieces
   * follow it and count the same orders as the wallet, so cancelled shows zeros.
   * Cached like the list.
   */
  summary(
    args: PurchaseOrdersArgs,
    caps: PurchaseCaps,
  ): Promise<PurchaseOrdersSummaryModel> {
    const filters = {
      ...args,
      page: undefined,
      perPage: undefined,
      sort: undefined,
      dir: undefined,
    };
    const w = purchaseWindow(args);
    const day = args.deadline ? today() : null;
    return this.cache.read(
      'summary',
      caps,
      { args: filters, w, day },
      PURCHASE_TTL.list,
      async () => {
        // The card's own narrowing is not part of the other cards' counts.
        const any = {
          ...args,
          statuses: undefined,
          receiving: args.receiving === 'any' ? undefined : args.receiving,
        };
        const [status, receiving, money, pieces] = await Promise.all([
          this.db.purchaseOrder.groupBy({
            by: ['status'],
            where: this.where(any),
            _count: { _all: true },
          }),
          this.db.purchaseOrder.count({
            where: this.where({
              ...any,
              statuses: ['processing'],
              receiving: 'any',
            }),
          }),
          this.db.purchaseOrder.groupBy({
            by: ['currencyCode', 'exchangeRate'],
            where: this.where({ ...args, wallet: true }),
            _count: { _all: true },
            _sum: {
              buyingTotal: true,
              taxTotal: true,
              deliveryFees: true,
              sellingTotal: true,
              paidTotal: true,
            },
          }),
          this.db.purchaseOrder.groupBy({
            by: ['status'],
            where: this.where({ ...args, wallet: true }),
            _sum: { orderedQty: true, receivedQty: true },
          }),
        ]);
        const cost = (v: Prisma.Decimal): string =>
          maskCost(v.toFixed(2), caps);
        const m = cardMoney(money, args.currency);
        const p = cardPieces(pieces);
        return {
          byStatus: status.map((r) => ({
            status: r.status,
            orders: r._count._all,
          })),
          receiving,
          currencyCode: m.currency,
          total: cost(m.total),
          paid: caps.payments ? cost(m.paid) : null,
          credit: caps.payments ? cost(m.credit) : null,
          buying: cost(m.buying),
          selling: m.selling.toFixed(2),
          margin: cost(m.margin),
          totalOrders: m.orders,
          pieces: p.total,
          piecesReceiving: p.receiving,
          piecesReceived: p.received,
        };
      },
    );
  }

  private where(args: PurchaseOrdersArgs): Prisma.PurchaseOrderWhereInput {
    return ordersWhere(args, this.db.purchaseOrder.fields);
  }

  async rows(
    rows: OrderRow[],
    caps: PurchaseCaps,
  ): Promise<PurchaseOrderRowModel[]> {
    if (rows.length === 0) return [];
    const [firsts, names, hide] = await Promise.all([
      this.firstItems(rows.map((r) => r.id)),
      this.access.names(rows.flatMap((r) => [r.createdBy, r.statusBy])),
      this.contacts.hider(caps),
    ]);
    return rows.map((r) => toRow(r, firsts.get(r.id), names, caps, hide));
  }

  private async firstItems(ids: bigint[]): Promise<Map<bigint, FirstItem>> {
    const rows = await this.db.$queryRaw<
      {
        orderId: bigint;
        count: bigint;
        name: string;
        image: string | null;
        sku: string;
      }[]
    >`
      SELECT g.order_id AS orderId, g.n AS count, i.product_name AS name,
             i.product_image AS image, i.sku_code AS sku
        FROM (SELECT order_id, COUNT(*) AS n, MIN(id) AS first_id
                FROM purchase_order_items WHERE order_id IN (${Prisma.join(ids)})
               GROUP BY order_id) g
        JOIN purchase_order_items i ON i.id = g.first_id`;
    return new Map(
      rows.map((r) => [
        BigInt(r.orderId),
        { count: Number(r.count), name: r.name, image: r.image, sku: r.sku },
      ]),
    );
  }

  /** One order with everything in it. Not cached: the next click writes from it. */
  async detail(
    id: bigint,
    caps: PurchaseCaps,
  ): Promise<PurchaseOrderDetailModel> {
    const [d] = await this.details([id], caps);
    if (!d) throw AppException.notFound('This order does not exist.');
    return d;
  }

  /** Several at once, in the order asked for; the printed wallet needs them all. */
  async details(
    ids: bigint[],
    caps: PurchaseCaps,
  ): Promise<PurchaseOrderDetailModel[]> {
    const orders = await this.db.purchaseOrder.findMany({
      // Deleted but still counted ones can be opened from the wallet.
      where: {
        id: { in: ids },
        OR: [{ deletedAt: null }, COUNTED_WHERE],
      },
      include: {
        supplier: { select: { name: true, logo: true } },
        items: { orderBy: { id: 'asc' } },
        // A reset takes arrivals away for good.
        deliveries: {
          where: { voidedAt: null },
          include: { lines: true },
          orderBy: { id: 'desc' },
        },
        stockMoves: { orderBy: { id: 'desc' } },
        logs: { orderBy: { id: 'desc' }, take: LOG_LIMIT },
      },
    });
    if (orders.length === 0) return [];
    const found = orders.map((o) => o.id);
    const [rows, suppliers, payments, names, hide] = await Promise.all([
      this.rows(orders, caps),
      this.suppliers.many(
        orders.flatMap((o) => o.supplierId ?? []),
        caps,
      ),
      this.paymentsFor(found, caps),
      this.access.names(
        orders.flatMap((o) => [
          ...o.deliveries.map((d) => d.createdBy),
          ...o.stockMoves.map((m) => m.createdBy),
          ...o.logs.map((l) => l.actorId),
        ]),
      ),
      this.contacts.hider(caps),
    ]);
    const name = (v: bigint | null): string | null =>
      v === null ? null : (names.get(v) ?? null);
    const byId = new Map(rows.map((r) => [r.id, r]));
    const margins = new Map(orders.map((o) => [o.id, lineMargins(o.items, o)]));
    const models = orders.map((order): PurchaseOrderDetailModel => ({
      order: byId.get(String(order.id))!,
      supplier: suppliers.get(order.supplierId ?? 0) ?? null,
      items: order.items.map((i, n) =>
        toItem(i, margins.get(order.id)![n], caps),
      ),
      deliveries: order.deliveries.map((d) => ({
        id: String(d.id),
        receivedAt: d.receivedAt.toISOString(),
        note: hide.text(d.note),
        by: name(d.createdBy),
        lines: d.lines.map((l) => ({
          productName: l.productName,
          skuCode: l.skuCode,
          qty: l.qty,
        })),
      })),
      payments: payments.filter((p) => p.orderId === String(order.id)),
      stockMoves: order.stockMoves.map((m) => ({
        id: String(m.id),
        skuCode: m.skuCode,
        kind: m.kind,
        qty: m.qty,
        received: m.received,
        stockBefore: m.stockBefore,
        stockAfter: m.stockAfter,
        by: name(m.createdBy),
        createdAt: m.createdAt.toISOString(),
      })),
      logs: order.logs.map((l): PurchaseLogModel => ({
        id: String(l.id),
        action: l.action,
        data: redact(hide.deep(l.data), caps),
        by: name(l.actorId),
        createdAt: l.createdAt.toISOString(),
      })),
      nextStatuses: order.deletedAt ? [] : nextStatuses(order.status),
    }));
    const at = new Map(ids.map((id, i) => [String(id), i]));
    return models.sort((a, b) => at.get(a.order.id)! - at.get(b.order.id)!);
  }

  private paymentsFor(
    ids: bigint[],
    caps: PurchaseCaps,
  ): Promise<PurchasePaymentModel[]> {
    return caps.payments
      ? this.payments.ofOrders(ids, caps)
      : Promise.resolve([]);
  }

  /** Arabic product names for the Arabic papers. */
  async arabicTitles(productIds: number[]): Promise<Map<number, string>> {
    const rows = await this.db.product.findMany({
      where: { id: { in: [...new Set(productIds)] } },
      select: { id: true, titleAr: true },
    });
    return new Map(
      rows.flatMap((r) => (r.titleAr.trim() ? [[r.id, r.titleAr]] : [])),
    );
  }
}

/** In the history too: buying numbers are starred, payments are starred or left out. */
export function redact(
  data: Prisma.JsonValue,
  caps: PurchaseCaps,
): string | null {
  if (data === null || typeof data !== 'object' || Array.isArray(data))
    return null;
  const { cost, money, ...rest } = data;
  return JSON.stringify({
    ...rest,
    ...(cost ? { cost: caps.costs ? cost : starred(cost) } : {}),
    ...(caps.payments && money
      ? { money: caps.costs ? money : starred(money) }
      : {}),
  });
}

/** Every number in it becomes ******. Currencies and empty values stay, pairs that did not change go. */
function starred(v: Prisma.JsonValue | undefined): Prisma.JsonValue {
  if (Array.isArray(v))
    return v.length === 2 && JSON.stringify(v[0]) === JSON.stringify(v[1])
      ? null
      : v.map(starred);
  if (v && typeof v === 'object')
    return Object.fromEntries(
      Object.entries(v).map(([k, x]) => [k, starred(x)]),
    );
  return typeof v === 'number' || /^-?\d/.test(String(v))
    ? HIDDEN
    : (v ?? null);
}

export function toItem(
  i: PurchaseOrderItem,
  margin: Prisma.Decimal,
  caps: PurchaseCaps,
): PurchaseOrderItemModel {
  const t = lineTotals(i);
  const cost = (v: Prisma.Decimal): string => maskCost(v.toFixed(2), caps);
  return {
    id: String(i.id),
    productId: i.productId,
    productName: i.productName,
    productImage: i.productImage,
    skuId: String(i.skuId),
    skuCode: i.skuCode,
    skuVariant: i.skuVariant,
    skuCountry: i.skuCountry,
    skuKind: i.skuKind,
    skuOwner: maskOwner(i.skuOwner, caps),
    qty: i.qty,
    buying: cost(i.buying),
    buyingCurrency: i.buyingCurrency,
    buyingRate: i.buyingRate.toString(),
    taxPercent: cost(i.taxPercent),
    selling: i.selling.toFixed(2),
    sellingCurrency: i.sellingCurrency,
    sellingRate: i.sellingRate.toString(),
    buyingTotal: cost(t.buying),
    taxTotal: cost(t.tax),
    sellingTotal: t.selling.toFixed(2),
    margin: cost(margin),
    receivedQty: i.receivedQty,
    handledQty: i.handledQty,
    addedQty: i.addedQty,
  };
}

function toRow(
  r: OrderRow,
  first: FirstItem | undefined,
  names: Map<bigint, string>,
  caps: PurchaseCaps,
  hide: ContactHider,
): PurchaseOrderRowModel {
  const owed = orderOwed(r);
  const cost = (v: Prisma.Decimal): string => maskCost(v.toFixed(2), caps);
  const pay = (v: Prisma.Decimal): string | null =>
    caps.payments ? cost(v) : null;
  // Before the payment is set there is nothing paid and nothing on credit.
  const counted = isCounted(r);
  const name = (v: bigint | null): string | null =>
    v === null ? null : (names.get(v) ?? null);
  return {
    id: String(r.id),
    ref: orderRef(r.id),
    supplierId: r.supplierId,
    supplierName: hide.name(r.supplier?.name ?? null),
    supplierLogo: r.supplier?.logo ?? null,
    status: r.status,
    statusAt: r.statusAt.toISOString(),
    statusBy: name(r.statusBy),
    paymentState: r.paymentState,
    currencyCode: r.currencyCode,
    exchangeRate: r.exchangeRate.toString(),
    deadline: r.deadline?.toISOString().slice(0, 10) ?? null,
    fromCountryId: r.fromCountryId,
    fromCity: hide.text(r.fromCity),
    toCountryId: r.toCountryId,
    transport: r.transport,
    codes: Array.isArray(r.codes)
      ? r.codes.map(String).map((c) => hide.text(c))
      : [],
    note: hide.text(r.note),
    complaint: hide.text(r.complaint),
    sellingTotal: r.sellingTotal.toFixed(2),
    sellingTyped: r.sellingTyped !== null,
    buyingTotal: cost(r.buyingTotal),
    buyingTyped: r.buyingTyped !== null,
    taxTyped: r.taxTyped !== null,
    taxTotal: cost(r.taxTotal),
    deliveryFees: cost(r.deliveryFees),
    margin: cost(
      orderMargin({
        selling: r.sellingTotal,
        buying: r.buyingTotal,
        tax: r.taxTotal,
        deliveryFees: r.deliveryFees,
      }),
    ),
    owed: pay(owed),
    paid: counted ? pay(r.paidTotal) : null,
    remaining: counted ? pay(owed.sub(r.paidTotal)) : null,
    counted,
    deleted: r.deletedAt !== null,
    orderedQty: r.orderedQty,
    receivedQty: r.receivedQty,
    unhandledQty: r.unhandledQty,
    receivedAt: r.receivedAt?.toISOString() ?? null,
    finishedAt: r.finishedAt?.toISOString() ?? null,
    productsCount: first?.count ?? 0,
    firstProduct: first?.name ?? null,
    firstImage: first?.image ?? null,
    firstSku: first?.sku ?? null,
    createdBy: name(r.createdBy),
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}
