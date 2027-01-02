import { Injectable } from '@nestjs/common';
import { numericIds, paginate } from '../admin/admin.util';
import { AppException } from '../common/errors/app.exception';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma, type PurchaseOrder } from '../prisma/catalog/generated';
import {
  lockOrder,
  log,
  paidSum,
  recalc,
  type Tx,
} from './purchase-order-core';
import { PurchaseContacts } from './purchase-contacts';
import { PurchaseOrdersWriteService } from './purchase-orders-write.service';
import {
  PurchaseAccess,
  maskCost,
  type PurchaseCaps,
} from './purchases.access';
import { RESET_REASON } from './purchase-orders-write.service';
import { ordersWhere, today } from './purchase-orders.where';
import { COUNTED_STATUSES, orderOwed, orderRef } from './purchases.calc';
import { purchaseWindow } from './purchases.time';
import { PURCHASE_TTL, PurchasesCache } from './purchases.cache';
import type {
  AddPurchasePaymentInput,
  PurchasePaymentsArgs,
} from './purchases.inputs';
import type {
  PurchasePaymentModel,
  PurchasePaymentPageModel,
} from './purchases.models';

const D = Prisma.Decimal;
/** A payment decision needs an agreed order. */
const PAYABLE: ReadonlySet<string> = new Set(COUNTED_STATUSES);
const YEAR_MS = 366 * 86_400_000;

/** Rows a person should see: a credit row only while something is owed, and
 *  nothing a reset took away. */
const SHOWN: Prisma.PurchasePaymentWhereInput = {
  AND: [
    { OR: [{ kind: 'paid' }, { order: { paymentState: 'credit' } }] },
    { OR: [{ voidReason: null }, { voidReason: { not: RESET_REASON } }] },
  ],
};

type PaymentRow = Prisma.PurchasePaymentGetPayload<{
  include: {
    files: true;
    order: { select: { id: true; supplier: { select: { name: true } } } };
  };
}>;

@Injectable()
export class PurchasePaymentsService {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly orders: PurchaseOrdersWriteService,
    private readonly access: PurchaseAccess,
    private readonly cache: PurchasesCache,
    private readonly contacts: PurchaseContacts,
  ) {}

  private static assertPayable(order: PurchaseOrder): void {
    if (!PAYABLE.has(order.status)) {
      throw AppException.conflict('Move the order to Payment Approval first.', {
        rule: 'not_payable',
      });
    }
  }

  /** Everything still unpaid is owed; no money moves. */
  async setCredit(orderId: bigint, actorId: bigint): Promise<void> {
    await this.orders.write('set on credit', orderId, actorId, async (tx) => {
      const order = await lockOrder(tx, orderId);
      PurchasePaymentsService.assertPayable(order);
      if (order.paymentState !== 'unset') {
        throw AppException.conflict(
          'The payment of this order is already set.',
          { rule: 'already_set' },
        );
      }
      const owed = orderOwed(order);
      if (owed.lte(0))
        throw AppException.validation(
          'The total to pay is 0. Check the products and their prices.',
        );
      await tx.purchasePayment.create({
        data: {
          orderId,
          kind: 'credit',
          amount: owed,
          currencyCode: order.currencyCode,
          createdBy: actorId,
        },
      });
      await recalc(tx, orderId);
      await log(
        tx,
        orderId,
        'credit',
        { money: { amount: owed.toFixed(2), currency: order.currencyCode } },
        actorId,
      );
    });
  }

  async add(input: AddPurchasePaymentInput, actorId: bigint): Promise<bigint> {
    const orderId = BigInt(input.orderId);
    const amount = input.amount ? new D(input.amount) : null;
    // Trying amounts until one is refused would find what is owed.
    if (amount && !(await this.access.has(actorId, 'purchases.costs.view')))
      throw AppException.forbidden(
        'You can only pay all that is left: the amounts are hidden for you.',
      );
    return this.orders.write('payment added', orderId, actorId, (tx) =>
      this.payIn(tx, orderId, amount, input, actorId),
    );
  }

  /** Bulk "pay the rest": the amount is decided under the lock. */
  async payRest(
    orderId: bigint,
    idemKey: string,
    actorId: bigint,
  ): Promise<void> {
    await this.orders.write('paid in full', orderId, actorId, (tx) =>
      this.payIn(tx, orderId, null, { idemKey }, actorId),
    );
  }

  private async payIn(
    tx: Tx,
    orderId: bigint,
    amount: Prisma.Decimal | null,
    input: Pick<
      AddPurchasePaymentInput,
      'idemKey' | 'paidAt' | 'reference' | 'note' | 'files'
    >,
    actorId: bigint,
  ): Promise<bigint> {
    const order = await lockOrder(tx, orderId);
    const dup = await tx.purchasePayment.findUnique({
      where: { idemKey: input.idemKey },
    });
    if (dup) {
      if (dup.orderId !== orderId || (amount && !dup.amount.eq(amount))) {
        throw AppException.conflict(
          'This request was already used for another payment.',
        );
      }
      return dup.id;
    }
    PurchasePaymentsService.assertPayable(order);
    const left = orderOwed(order).sub(await paidSum(tx, orderId));
    const pay = amount ?? left;
    if (left.lte(0))
      throw AppException.validation('Nothing is left to pay.', {
        rule: 'over_owed',
      });
    if (pay.lte(0))
      throw AppException.validation('Enter an amount above zero.');
    if (pay.gt(left)) {
      throw AppException.validation(
        `Only ${left.toFixed(2)} ${order.currencyCode} is left to pay.`,
        {
          rule: 'over_owed',
        },
      );
    }
    if (input.paidAt && input.paidAt.getTime() > Date.now() + 60_000) {
      throw AppException.validation("The payment date can't be in the future.");
    }
    if (input.paidAt && input.paidAt.getTime() < Date.now() - YEAR_MS) {
      throw AppException.validation(
        'The payment date can be up to one year back.',
      );
    }
    const row = await tx.purchasePayment.create({
      data: {
        orderId,
        kind: 'paid',
        amount: pay,
        currencyCode: order.currencyCode,
        paidAt: input.paidAt ?? new Date(),
        reference: input.reference ?? null,
        note: input.note ?? null,
        idemKey: input.idemKey,
        createdBy: actorId,
        files: {
          create: (input.files ?? []).map((f) => ({
            path: f.url,
            name: f.name,
          })),
        },
      },
      select: { id: true },
    });
    const after = await recalc(tx, orderId);
    await log(
      tx,
      orderId,
      'paid',
      {
        files: input.files?.length ?? 0,
        money: {
          amount: pay.toFixed(2),
          currency: order.currencyCode,
          left: orderOwed(after).sub(after.paidTotal).toFixed(2),
        },
      },
      actorId,
    );
    return row.id;
  }

  async void(
    paymentId: bigint,
    reason: string | null,
    actorId: bigint,
  ): Promise<bigint> {
    const row = await this.db.purchasePayment.findUnique({
      where: { id: paymentId },
      select: { orderId: true },
    });
    if (!row) throw AppException.notFound('This payment does not exist.');
    await this.orders.write(
      'payment voided',
      row.orderId,
      actorId,
      async (tx) => {
        await lockOrder(tx, row.orderId);
        const p = await tx.purchasePayment.findUniqueOrThrow({
          where: { id: paymentId },
        });
        if (p.voidedAt)
          throw AppException.conflict('This payment is already removed.');
        await tx.purchasePayment.update({
          where: { id: paymentId },
          data: { voidedAt: new Date(), voidedBy: actorId, voidReason: reason },
        });
        await recalc(tx, row.orderId);
        await log(
          tx,
          row.orderId,
          'payment_voided',
          {
            kind: p.kind,
            reason,
            money: { amount: p.amount.toFixed(2), currency: p.currencyCode },
          },
          actorId,
        );
      },
    );
    return row.orderId;
  }

  // ── Read ──────────────────────────────────────────────────────────────────

  /** The wallet's list of credit and paid rows. */
  list(
    args: PurchasePaymentsArgs,
    caps: PurchaseCaps,
  ): Promise<PurchasePaymentPageModel> {
    const w = purchaseWindow(args);
    const day = args.deadline ? today() : null;
    return this.cache.read(
      'payments',
      caps,
      { args, w, day },
      PURCHASE_TTL.list,
      async () => {
        const picked = numericIds(args.ids);
        // The filters pick the orders, once. These are the payments of those.
        const orders = ordersWhere(
          {
            ...args,
            // Payment ids, not order ids.
            ids: undefined,
            // A removed payment may have left its order without any.
            wallet: !args.voided,
          },
          this.db.purchaseOrder.fields,
        );
        const and: Prisma.PurchasePaymentWhereInput[] = [
          { order: orders },
          SHOWN,
        ];
        if (picked) and.push({ id: { in: picked } });
        if (args.kind) and.push({ kind: args.kind });
        and.push(
          args.voided ? { voidedAt: { not: null } } : { voidedAt: null },
        );
        const where = { AND: and };
        const total = await this.db.purchasePayment.count({ where });
        const { skip, take, info } = paginate(args, total);
        const rows = await this.db.purchasePayment.findMany({
          where,
          include: {
            files: true,
            order: {
              select: { id: true, supplier: { select: { name: true } } },
            },
          },
          orderBy: [
            // Sorting by a hidden amount would tell it.
            args.sort === 'amount' && caps.costs
              ? { amount: args.dir }
              : { paidAt: args.dir },
            { id: 'desc' },
          ],
          skip,
          take,
        });
        return { pageInfo: info, rows: await this.models(rows, caps) };
      },
    );
  }

  async ofOrders(
    orderIds: bigint[],
    caps: PurchaseCaps,
  ): Promise<PurchasePaymentModel[]> {
    return this.models(
      await this.db.purchasePayment.findMany({
        where: { AND: [{ orderId: { in: orderIds } }, SHOWN] },
        include: {
          files: true,
          order: { select: { id: true, supplier: { select: { name: true } } } },
        },
        orderBy: [{ paidAt: 'desc' }, { id: 'desc' }],
      }),
      caps,
    );
  }

  private async models(
    rows: PaymentRow[],
    caps: PurchaseCaps,
  ): Promise<PurchasePaymentModel[]> {
    const [names, hide] = await Promise.all([
      this.access.names(rows.flatMap((r) => [r.createdBy, r.voidedBy])),
      this.contacts.hider(caps),
    ]);
    const name = (id: bigint | null): string | null =>
      id === null ? null : (names.get(id) ?? null);
    return rows.map((r) => ({
      id: String(r.id),
      orderId: String(r.orderId),
      orderRef: orderRef(r.orderId),
      supplierName: hide.name(r.order.supplier?.name ?? null),
      kind: r.kind,
      amount: maskCost(r.amount.toFixed(2), caps),
      currencyCode: r.currencyCode,
      paidAt: r.paidAt.toISOString(),
      reference: hide.text(r.reference),
      note: hide.text(r.note),
      by: name(r.createdBy),
      voidedAt: r.voidedAt?.toISOString() ?? null,
      voidedBy: name(r.voidedBy),
      voidReason: hide.text(r.voidReason),
      // The amount is printed on a receipt.
      files: caps.costs
        ? r.files.map((f) => ({ url: f.path, name: hide.text(f.name) }))
        : [],
    }));
  }
}
