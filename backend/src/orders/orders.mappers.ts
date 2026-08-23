import { Injectable } from '@nestjs/common';
import { STATUS_LABEL_KEY, type OrderStatus, type OrderType } from './order-status';
import type { Settlement, Totals } from './order-money';
import type {
  OrderDetailModel,
  OrderItemModel,
  OrderPageModel,
  ProductOptionModel,
} from './orders.models';

/**
 * Row → wire.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THIS LAYER EXISTS FOR TWO REASONS, BOTH LOAD-BEARING
 * ─────────────────────────────────────────────────────────────────────────────
 *
 *   1. BigInt and Decimal do not survive JSON. `BigInt` throws on
 *      `JSON.stringify` outright; `Decimal` would serialise through a double
 *      and turn 12.10 into 12.099999999999999. Both are stringified HERE, once,
 *      rather than in twelve resolver bodies that each have to remember.
 *
 *   2. The published contract must not be the database's shape. Returning
 *      Prisma rows straight out means a column rename is a breaking API change
 *      and an added column is an accidental disclosure — which on this section
 *      would mean leaking a customer's address to a caller who asked for a
 *      queue row.
 */
@Injectable()
export class OrdersMapper {
  toPage(page: {
    items: Array<Record<string, unknown>>;
    endCursor: string | null;
    hasNext: boolean;
  }): OrderPageModel {
    return {
      items: page.items.map((o) => ({
        ...o,
        // The list is cached as JSON (30s TTL): a cache HIT hands back
        // `createdAt` as the ISO string it was stored as, not the Date the
        // DB returned on a miss. The `DateTime` scalar's `serialize()` only
        // accepts `instanceof Date` — anything else silently becomes null on
        // a non-nullable field and blows up the whole response. Normalise
        // here so miss and hit produce the same wire shape.
        createdAt: new Date(o.createdAt as string | Date),
        statusLabelKey: STATUS_LABEL_KEY(
          o.type as OrderType,
          o.status as OrderStatus,
        ),
      })) as OrderPageModel['items'],
      pageInfo: { endCursor: page.endCursor, hasNext: page.hasNext },
    };
  }

  private toItem(i: {
    id: bigint;
    skuId: bigint;
    productId: number;
    kind: string;
    qty: number;
    unitCost: { toFixed(n: number): string };
    unitPrice: { toFixed(n: number): string } | null;
    discountBp: number;
    lineTotal: { toFixed(n: number): string };
  }): OrderItemModel {
    return {
      id: i.id.toString(),
      skuId: i.skuId.toString(),
      productId: i.productId,
      kind: i.kind as OrderItemModel['kind'],
      qty: i.qty,
      unitCost: i.unitCost.toFixed(2),
      // Stays NULL on primary lines. Coercing it to "0.00" here would make the
      // UI render a zero price for a line whose revenue is order-level — the
      // single most confusing number on the page.
      unitPrice: i.unitPrice ? i.unitPrice.toFixed(2) : null,
      discountBp: i.discountBp,
      lineTotal: i.lineTotal.toFixed(2),
    };
  }

  toDetail(d: {
    order: Record<string, any>;
    type: OrderType;
    status: OrderStatus;
    totals: Totals;
    projected: Settlement;
    nextStatuses: readonly OrderStatus[];
    itemsEditable: boolean;
    canBackToPending: boolean;
    settled: boolean;
  }): OrderDetailModel {
    const o = d.order;
    return {
      id: o.id.toString(),
      reference: o.reference,
      type: d.type as OrderDetailModel['type'],
      status: d.status as OrderDetailModel['status'],
      statusLabelKey: STATUS_LABEL_KEY(d.type, d.status),
      epoch: o.epoch,
      countryId: o.countryId,
      currencyCode: o.currencyCode,
      merchantId: o.merchantId.toString(),
      agentId: o.agentId?.toString() ?? null,
      feeProfileId: o.feeProfileId,

      stockManaged: o.stockManaged,
      financeManaged: o.financeManaged,

      clientName: o.clientName,
      clientPhone: o.clientPhone,
      clientPhoneAlt: o.clientPhoneAlt,
      clientEmail: o.clientEmail,
      clientCity: o.clientCity,
      clientAddress: o.clientAddress,

      callAttempts: o.callAttempts,
      noAnswerStreak: o.noAnswerStreak,
      cancelReason: o.cancelReason?.content ?? null,

      items: (o.items ?? []).map((i: any) => this.toItem(i)),
      contacts: (o.contacts ?? []).map((c: any) => ({
        id: c.id.toString(),
        channel: c.channel,
        result: c.result,
        note: c.note,
        agentId: c.agentId?.toString() ?? null,
        createdAt: c.createdAt,
      })),
      fees: (o.fees ?? []).map((f: any) => ({
        feeKey: f.feeKey,
        label: f.label,
        amount: f.amount.toFixed(2),
      })),

      money: {
        primaryTotal: o.primaryTotal.toFixed(2),
        liftTotal: d.totals.liftTotal.toFixed(2),
        grandTotal: d.totals.grandTotal.toFixed(2),
        primaryCostTotal: d.totals.primaryCostTotal.toFixed(2),
        liftCostTotal: d.totals.liftCostTotal.toFixed(2),
        freeGiftCost: d.totals.freeGiftCost.toFixed(2),
        deliveryFee: o.deliveryFee.toFixed(2),
        liftSplitBp: o.liftSplitBp,
        marketerPrimaryNet: d.projected.marketerPrimaryNet.toFixed(2),
        marketerLiftNet: d.projected.marketerLiftNet.toFixed(2),
        companyLiftNet: d.projected.companyLiftNet.toFixed(2),
        payout: d.projected.payout.toFixed(2),
        giftOverflow: d.projected.giftOverflow.toFixed(2),
        feesTotal: o.feesTotal ? o.feesTotal.toFixed(2) : null,
        isSettled: d.settled,
      },

      nextStatuses: d.nextStatuses as OrderDetailModel['nextStatuses'],
      itemsEditable: d.itemsEditable,
      canBackToPending: d.canBackToPending,

      createdAt: o.createdAt,
      confirmedAt: o.confirmedAt,
      stockAppliedAt: o.stockAppliedAt,
      financeSettledAt: o.financeSettledAt,
    };
  }

  toProductOptions(
    rows: Array<{
      targetProductId: number;
      target: { id: number; titleEn: string; slug: string };
    }>,
  ): ProductOptionModel[] {
    return rows.map((r) => ({
      productId: r.targetProductId,
      title: r.target.titleEn,
      slug: r.target.slug,
    }));
  }
}
