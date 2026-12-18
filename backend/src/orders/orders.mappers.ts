import { Injectable } from '@nestjs/common';
import {
  DISPATCH_STAGE_LABEL_KEY,
  STATUS_LABEL_KEY,
  type DispatchStage,
  type OrderStatus,
  type OrderType,
} from './order-status';
import type { Settlement, Totals } from './order-money';
import {
  LIFT_FEE_KEYS,
  accruedLiftFeeLines,
  projectLiftFeeLines,
  sumLiftFeeLines,
} from './lift-fees';
import { Prisma } from '../prisma/catalog/generated';
import { POS_FEE_KEY } from './pos-fee';
import type {
  OrderActivityChangeModel,
  OrderCapabilitiesModel,
  OrderDetailModel,
  OrderExtraModel,
  OrderItemModel,
  OrderPageModel,
  OrderPaymentGql,
  OrderPickerResultModel,
  OrderPlaceModel,
  OrderStoreModel,
  ProductOptionModel,
} from './orders.models';
import type { PickerResult } from './order-picker.service';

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
    rows: Array<Record<string, unknown>>;
    pageInfo: OrderPageModel['pageInfo'];
  }): OrderPageModel {
    return {
      rows: page.rows.map((o) => ({
        ...o,
        // The list is cached as JSON (30s TTL): a cache HIT hands back
        // `createdAt` as the ISO string it was stored as, not the Date the
        // DB returned on a miss. The `DateTime` scalar's `serialize()` only
        // accepts `instanceof Date` — anything else silently becomes null on
        // a non-nullable field and blows up the whole response. Normalise
        // here so miss and hit produce the same wire shape.
        createdAt: new Date(o.createdAt as string | Date),
        updatedAt: new Date(o.updatedAt as string | Date),
        // Same JSON round-trip hazard as createdAt: a cache hit hands this back
        // as an ISO string, and the nullable DateTime scalar only accepts Date.
        assignedAt: o.assignedAt ? new Date(o.assignedAt as string | Date) : null,
        // Same round-trip hazard; absent on a page cached before this field.
        finishedAt: o.finishedAt ? new Date(o.finishedAt as string | Date) : null,
        statusLabelKey: STATUS_LABEL_KEY(
          o.type as OrderType,
          o.status as OrderStatus,
        ),
        dispatchStage: (o.dispatchStage as DispatchStage | null) ?? null,
        dispatchStageLabelKey: o.dispatchStage
          ? DISPATCH_STAGE_LABEL_KEY(o.dispatchStage as DispatchStage)
          : null,
      })) as OrderPageModel['rows'],
      pageInfo: page.pageInfo,
    };
  }

  /**
   * A SKU's variety JSON → one label ("Red / XL").
   *
   * Values only: the agent is choosing between variants of one product, and
   * repeating "Colour:" on every row is noise. Malformed JSON yields null
   * rather than throwing — a display detail must never 500 the order page.
   */
  private static variety(json: unknown): string | null {
    if (!json) return null;
    let value: unknown = json;
    if (typeof value === 'string') {
      try {
        value = JSON.parse(value);
      } catch {
        return null;
      }
    }
    if (!value || typeof value !== 'object') return null;
    const parts = Object.values(value as Record<string, unknown>)
      .filter((v): v is string => typeof v === 'string' && v.trim() !== '')
      .map((v) => v.trim());
    return parts.length ? parts.join(' / ') : null;
  }

  private toItem(i: {
    id: bigint;
    skuId: bigint;
    productId: number;
    kind: string;
    qty: number;
    unitCost: { toFixed(n: number): string };
    unitPrice: { toFixed(n: number): string } | null;
    rateBp: number;
    canUpsell?: boolean;
    canCrossSell?: boolean;
    priceEditable?: boolean;
    upsellPrice?: string | null;
    primaryMinPrice?: string | null;
    primaryPickerPrice?: string | null;
    lineTotal: { toFixed(n: number): string };
    sku?: {
      skuList: { code: string };
      varietyJson: unknown;
      products: { titleEn: string; titleAr: string; thumbnail: string | null };
    } | null;
  }): OrderItemModel {
    return {
      id: i.id.toString(),
      skuId: i.skuId.toString(),
      productId: i.productId,
      // Falls back to the id rather than to an empty string: a line whose SKU
      // row went missing must still be identifiable in the table.
      skuCode: i.sku?.skuList.code ?? `#${i.skuId.toString()}`,
      titleEn: i.sku?.products.titleEn ?? '',
      titleAr: i.sku?.products.titleAr ?? '',
      variety: OrdersMapper.variety(i.sku?.varietyJson),
      thumbnail: i.sku?.products.thumbnail ?? null,
      kind: i.kind as OrderItemModel['kind'],
      qty: i.qty,
      unitCost: i.unitCost.toFixed(2),
      // Stays NULL on primary lines. Coercing it to "0.00" here would make the
      // UI render a zero price for a line whose revenue is order-level — the
      // single most confusing number on the page.
      unitPrice: i.unitPrice ? i.unitPrice.toFixed(2) : null,
      rateBp: i.rateBp,
      lineTotal: i.lineTotal.toFixed(2),
      // Server-decided, never inferred in the UI. A dashboard that worked out
      // for itself whether a cross-sell exists would drift from the picker the
      // first time either rule moves — and the symptom is a button that opens
      // an empty dialog.
      canUpsell: i.canUpsell ?? false,
      canCrossSell: i.canCrossSell ?? false,
      // Defaults to FALSE, like the two above. A field that defaults to "yes,
      // you may edit the price" is the wrong way round for a permission — a
      // mapper called from a path that forgot to compute it would silently open
      // a Services line to repricing.
      priceEditable: i.priceEditable ?? false,
      // The configured up-sell price for this SKU (stored, or the drop-shipping
      // country auto-uplift), for the add dialog to pre-fill. Null when nothing
      // resolves — the Up-sell button is hidden in that case anyway.
      upsellPrice: i.upsellPrice ?? null,
      // Filled in by `toDetail` for the sole primary line of a single-product
      // order (043). Default NULL here so every other path is correct by
      // omission.
      primaryUnitPrice: null,
      // The per-piece `cost + operation` floor, computed upstream in
      // `itemOfferability` for every primary line. `withPrimaryUnitPrice` keeps
      // it ONLY on the sole primary line — the one place a per-piece number is
      // meaningful — and nulls it everywhere else.
      primaryMinPrice: i.primaryMinPrice ?? null,
      primaryPickerPrice: i.primaryPickerPrice ?? null,
    } as OrderItemModel;
  }

  /**
   * DISPLAY ONLY (043). Stamp the per-piece primary price on the line table so
   * it agrees with the COD shown in the totals: `primaryTotal ÷ qty`, one
   * decimal. Done ONLY when there is exactly ONE primary product line — one COD
   * cannot be honestly split across several, so those stay blank. `primaryTotal`
   * itself is untouched; this never settles anything.
   */
  private static withPrimaryUnitPrice(
    items: OrderItemModel[],
    primaryTotal: Prisma.Decimal,
  ): OrderItemModel[] {
    const primaries = items.filter((it) => it.kind === 'primary') as Array<
      OrderItemModel & { primaryPickerPrice?: string | null }
    >;
    const only = primaries.length === 1 ? primaries[0] : null;
    // `primaryMinPrice` rides in from `itemOfferability` on every primary line,
    // but a per-piece figure only means something when there is exactly one —
    // clear it everywhere else so the field and `primaryUnitPrice` always
    // appear together or not at all.
    for (const it of items) {
      if (it !== only) it.primaryMinPrice = null;
    }
    // SEVERAL primary lines: each shows its own picker price, but ONLY when
    // those prices add up to the declared COD exactly — otherwise the operator
    // typed a different total and any per-line number would be a lie.
    if (!only && primaries.length > 1) {
      const sum = primaries.reduce(
        (n, it) =>
          it.primaryPickerPrice == null
            ? null
            : n === null
              ? null
              : n.add(new Prisma.Decimal(it.primaryPickerPrice).mul(it.qty)),
        new Prisma.Decimal(0) as Prisma.Decimal | null,
      );
      if (sum !== null && sum.equals(primaryTotal)) {
        for (const it of primaries) {
          it.primaryUnitPrice = new Prisma.Decimal(it.primaryPickerPrice as string).toFixed(1);
        }
      }
    }
    if (only && only.qty > 0) {
      only.primaryUnitPrice = primaryTotal
        .div(only.qty)
        .toDecimalPlaces(1, Prisma.Decimal.ROUND_HALF_UP)
        .toFixed(1);
    }
    return items;
  }

  toDetail(d: {
    order: Record<string, any>;
    type: OrderType;
    status: OrderStatus;
    totals: Totals;
    projected: Settlement;
    nextStatuses: readonly OrderStatus[];
    dispatchStage: DispatchStage | null;
    dispatchStageLabelKey: string | null;
    nextDispatchStages: readonly DispatchStage[];
    itemsEditable: boolean;
    canBackToPending: boolean;
    settled: boolean;
    payment: 'unpaid' | 'paid' | 'refunded';
    awaitingPayment: boolean;
    can: OrderCapabilitiesModel;
    /**
     * The merchant's display name, or null when the caller may not see it
     * (`can.viewMerchant` false) or the user row has no name. Resolved by the
     * resolver, not here — this layer does no I/O.
     */
    merchantLabel: string | null;
    qsAwb?: string | null;
    qsSubstatus?: string | null;
    shipFail?: { m: string; at: string; s: string } | null;
  }): OrderDetailModel {
    const o = d.order;
    const finalTotal: string | null = o.finalTotal ? o.finalTotal.toFixed(2) : null;

    // Drop-shipping per-unit up-sell / cross-sell fee (lift-fees.ts): the
    // accrued `order_fees` rows once they exist, the projected rate × units
    // before billing. Never on a cancelled / returned / duplicated order — no
    // unit was taken. Non-drop orders carry theirs in `fees[]` already.
    const liftQty = {
      upsell: (o.items ?? [])
        .filter((i: any) => i.kind === 'up_sell')
        .reduce((n: number, i: any) => n + i.qty, 0),
      crosssell: (o.items ?? [])
        .filter((i: any) => i.kind === 'cross_sell')
        .reduce((n: number, i: any) => n + i.qty, 0),
    };
    const accruedLift = (o.fees ?? []).filter(
      (f: any) => f.epoch === o.epoch && LIFT_FEE_KEYS.includes(f.feeKey),
    );
    const liftFeeLines =
      d.type !== 'drop_shipping' ||
      ['cancelled', 'returned', 'duplicated'].includes(d.status)
        ? []
        : accruedLift.length > 0
          ? accruedLiftFeeLines(accruedLift, liftQty)
          : !d.settled && o.liftFeeRates
            ? projectLiftFeeLines(o.liftFeeRates, liftQty)
            : [];
    const liftFee = sumLiftFeeLines(liftFeeLines);
    const posFee = (o.fees ?? [])
      .filter((f: any) => f.epoch === o.epoch && f.feeKey === POS_FEE_KEY)
      .reduce(
        (s: Prisma.Decimal, f: any) => s.plus(f.amount),
        new Prisma.Decimal(0),
      );
    return {
      id: o.id.toString(),
      type: d.type as OrderDetailModel['type'],
      status: d.status as OrderDetailModel['status'],
      statusLabelKey: STATUS_LABEL_KEY(d.type, d.status),
      dispatchStage: (d.dispatchStage as OrderDetailModel['dispatchStage']) ?? null,
      dispatchStageLabelKey: d.dispatchStageLabelKey,
      epoch: o.epoch,
      countryId: o.countryId,
      currencyCode: o.currencyCode,
      currencySymbol: o.currencySymbol ?? o.currencyCode,
      // Absent on a document cached before this field existed — the client
      // then shows the id and currency without a name.
      countryName: (o as { countryName?: string | null }).countryName ?? null,
      qsAwb: d.qsAwb ?? null,
      qsSubstatus: d.qsSubstatus ?? null,
      shipFailMessage: d.shipFail?.m ?? null,
      shipFailAt: d.shipFail?.at ?? null,
      shipFailSource: d.shipFail?.s ?? null,
      merchantId: o.merchantId.toString(),
      merchantLabel: d.merchantLabel,
      agentId: o.agentId?.toString() ?? null,
      feeProfileId: o.feeProfileId,
      // A document cached before 119 has no prefix — null, not undefined.
      idPrefix: (o as { idPrefix?: string | null }).idPrefix ?? null,
      // A document cached before 120 has no suffix — null, not undefined.
      idSuffix: (o as { idSuffix?: string | null }).idSuffix ?? null,

      stockManaged: o.stockManaged,
      financeManaged: o.financeManaged,
      payment: d.payment as OrderPaymentGql,
      awaitingPayment: d.awaitingPayment,

      clientName: o.clientName,
      clientPhone: o.clientPhone,
      clientPhoneCode: o.clientPhoneCode ?? '',
      clientPhoneE164: o.clientPhoneE164 ?? '',
      clientPhoneAlt: o.clientPhoneAlt,
      clientEmail: o.clientEmail,
      clientCity: OrdersMapper.place(o.city),
      clientArea: OrdersMapper.place(o.area),
      clientNationalAddress: o.clientNationalAddress ?? null,
      clientAddress: o.clientAddress,
      // Decimal → string, never Float: a coordinate that round-trips through an
      // IEEE double comes back as a different place.
      clientLat: o.clientLat ? o.clientLat.toString() : null,
      clientLng: o.clientLng ? o.clientLng.toString() : null,
      clientNote: o.clientNote ?? null,
      clientId: o.clientId ? o.clientId.toString() : null,

      store: OrdersMapper.store(o.integration),
      extra: OrdersMapper.extra(o.extraJson),

      callAttempts: o.callAttempts,
      noAnswerStreak: o.noAnswerStreak,
      cancelReason: o.cancelReason?.content ?? null,

      items: OrdersMapper.withPrimaryUnitPrice(
        (o.items ?? []).map((i: any) => this.toItem(i)),
        o.primaryTotal,
      ),
      contacts: (o.contacts ?? []).map((c: any) => ({
        id: c.id.toString(),
        channel: c.channel,
        result: c.result,
        note: c.note,
        agentId: c.agentId?.toString() ?? null,
        // Resolved in ONE batched query alongside the document, not per row.
        agentLabel: c.agentId
          ? ((o.agentLabels ?? {})[c.agentId.toString()] ?? null)
          : null,
        occurredAt: c.occurredAt ?? c.createdAt,
        createdAt: c.createdAt,
      })),
      // Filter to the CURRENT epoch only. After a Reset the epoch increments,
      // but old rows stay in order_fees — showing all epochs duplicates every
      // fee the order carried before the reset.
      estimatedFees: [],
      paymentOn: o.financeManaged,
      fees: (o.fees ?? [])
        .filter((f: any) => f.epoch === o.epoch)
        .map((f: any) => ({
          feeKey: f.feeKey,
          label: f.label,
          amount: f.amount.toFixed(2),
        })),

      money: {
        liftFee: liftFee.toFixed(2),
        liftFeeLines,
        primaryTotal: o.primaryTotal.toFixed(2),
        liftTotal: d.totals.liftTotal.toFixed(2),
        grandTotal: d.totals.grandTotal.toFixed(2),
        primaryCostTotal: d.totals.primaryCostTotal.toFixed(2),
        liftCostTotal: d.totals.liftCostTotal.toFixed(2),
        freeGiftCost: d.totals.freeGiftCost.toFixed(2),
        deliveryFee: o.deliveryFee.toFixed(2),
        rtoFee: o.rtoFee ? o.rtoFee.toFixed(2) : '0.00',
        callcenterFee: o.callcenterFee ? o.callcenterFee.toFixed(2) : '0.00',
        // The Operation line for a drop-shipping order, chosen by the terminal
        // status it has reached. Nothing before then — the card shows "0.00".
        // DELIVERED = the delivery leg + the call-center leg that confirmed it
        // (owner: "delivery fees ... + the call center fees"); RETURNED = the
        // RTO leg only.
        operationFee:
          o.status === 'delivered'
            ? d.awaitingPayment && o.estimatedDeliveryFee != null
              ? new Prisma.Decimal(o.estimatedDeliveryFee)
                  .add(new Prisma.Decimal(o.estimatedCallcenterFee ?? 0))
                  .toFixed(2)
              : o.deliveryFee.add(o.callcenterFee ?? 0).toFixed(2)
            : o.status === 'returned'
              ? o.payment === 'refunded'
                ? // Refund (094): the delivery + call-center legs stay charged.
                  o.deliveryFee.add(o.callcenterFee ?? 0).toFixed(2)
                : o.rtoFee ? o.rtoFee.toFixed(2) : '0.00'
              : '0.00',
        // Live pre-billing estimate — see `OrdersService.estimateShipmentFees`.
        // Resolved once per detail request, never settled/stored.
        estimatedOperationFee:
          o.estimatedDeliveryFee != null && o.estimatedCallcenterFee != null
            ? new Prisma.Decimal(o.estimatedDeliveryFee)
                .add(new Prisma.Decimal(o.estimatedCallcenterFee))
                .toFixed(2)
            : null,
        liftSplitBp: o.liftSplitBp,
        marketerPrimaryNet: d.projected.marketerPrimaryNet.toFixed(2),
        marketerLiftNet: d.projected.marketerLiftNet.toFixed(2),
        companyLiftNet: d.projected.companyLiftNet.toFixed(2),
        payout: d.projected.payout.toFixed(2),
        giftOverflow: d.projected.giftOverflow.toFixed(2),
        feesTotal: o.feesTotal ? o.feesTotal.toFixed(2) : null,
        feePayerId: o.feePayerId != null ? String(o.feePayerId) : null,
        isSettled: d.settled,

        finalTotal,
        // What the driver is told to collect. The override when there is one,
        // the derived total otherwise — resolved HERE so no consumer has to
        // remember the precedence and get it wrong on one screen out of four.
        payableTotal: finalTotal ?? d.totals.grandTotal.toFixed(2),
        liftPercent: OrdersMapper.percent(
          d.totals.liftTotal,
          o.primaryTotal,
        ),

        // Finance-card figures. Drop-shipping Merchant block:
        productCost: d.totals.primaryCostTotal
          .plus(d.totals.liftCostTotal)
          .plus(d.totals.freeGiftCost)
          .toFixed(2),
        primaryProfit: d.projected.marketerPrimaryNet.toFixed(2),
        // Drop-shipping: what lands in the wallet = primary + lift profit minus
        // the per-unit up/cross-sell fee, the same figure the wallet shows.
        // 130: with a payer the per-unit up/cross-sell fee is the payer's, not his.
        // POS Fees (`order.pos`, written only at Set as paid) come off the same
        // way — so this line equals what the wallet shows. Zero before then.
        totalProfit: d.projected.payout
          .minus(o.feePayerId != null ? new Prisma.Decimal(0) : liftFee)
          .minus(posFee) // the merchant pays POS even when an agency pays the rest
          .toFixed(2),
        platformShare: d.projected.companyLiftNet.toFixed(2),
        // Non-drop Merchant block: payout minus fees.
        // Settled orders → use feesTotal (epoch-correct, stored at billing).
        // Projected orders → sum accrued fees from epoch-filtered o.fees.
        // Cancelled orders → no revenue, net = −(accrued fees).
        merchantNet: (() => {
          // 130: nothing is charged to the merchant when an agency pays the fees.
          if (o.feePayerId != null) {
            return o.status === 'cancelled' || o.status === 'returned'
              ? '0.00'
              : d.projected.payout.minus(posFee).toFixed(2);
          }
          const accrued = (o.fees ?? [])
            .filter((f: any) => f.epoch === o.epoch)
            .reduce(
              (s: Prisma.Decimal, f: any) => s.plus(f.amount),
              new Prisma.Decimal(0),
            );
          if (o.status === 'cancelled') {
            return accrued.negated().toFixed(2);
          }
          // RETURNED: the goods came back, no cash was collected, so there is
          // no payout to net against — the merchant owes the fees and nothing
          // else. (Subtracting fees from the projected COD payout showed a
          // returned 218.00 order as +205.50.)
          if (o.status === 'returned') {
            return (d.settled && o.feesTotal != null ? o.feesTotal : accrued)
              .negated()
              .toFixed(2);
          }
          if (d.settled && o.feesTotal != null) {
            return d.projected.payout.minus(o.feesTotal).toFixed(2);
          }
          return d.projected.payout.minus(accrued).toFixed(2);
        })(),
      },

      nextStatuses: d.nextStatuses as OrderDetailModel['nextStatuses'],
      nextDispatchStages:
        d.nextDispatchStages as OrderDetailModel['nextDispatchStages'],
      itemsEditable: d.itemsEditable,
      canBackToPending: d.canBackToPending,
      can: d.can,

      createdAt: o.createdAt,
      confirmedAt: o.confirmedAt,
      stockAppliedAt: o.stockAppliedAt,
      financeSettledAt: o.financeSettledAt,
      delayedTo: o.delayedTo,
    };
  }

  /** A city or area row → the wire shape, or null when unset. */
  private static place(
    row: { id: bigint; nameEn: string; nameAr: string } | null | undefined,
  ): OrderPlaceModel | null {
    return row
      ? { id: row.id.toString(), nameEn: row.nameEn, nameAr: row.nameAr }
      : null;
  }

  /**
   * The storefront, with its link resolved from whichever platform table holds
   * one. Returns null for an in-house order — NOT an empty object, which the UI
   * would render as a store with no name.
   */
  private static store(row: any): OrderStoreModel | null {
    if (!row) return null;
    const url: string | null =
      row.shopify?.storefrontUrl ??
      (row.shopify?.shopDomain ? `https://${row.shopify.shopDomain}` : null) ??
      row.easyOrder?.storefrontUrl ??
      (row.easyOrder?.shopDomain ? `https://${row.easyOrder.shopDomain}` : null) ??
      row.custom?.platformUrl ??
      null;
    // The connection's IDENTITY is the store name on its platform row (049) —
    // same derivation as the Integrations list (`integrations.service.ts`).
    // `integrations.label` became an OPTIONAL note in 049 and is NULL on most
    // production rows; reading it straight into a non-nullable wire field is
    // what 500'd every integration order's view. Fall back to the note, then
    // to a never-null last resort so `OrderStore.label` always has a string.
    const label: string =
      row.shopify?.storeName ??
      row.easyOrder?.storeName ??
      row.custom?.platformName ??
      row.googleSheet?.sheetName ??
      row.label ??
      `${row.type} #${row.id}`;
    return {
      id: row.id,
      label,
      platform: row.type,
      url,
    };
  }

  /**
   * `extra_json` → pairs.
   *
   * Malformed JSON returns an EMPTY LIST rather than throwing. This column is
   * written by webhook payloads we do not control, and one bad row must not
   * 500 the order page an agent is trying to work.
   */
  private static extra(json: unknown): OrderExtraModel[] {
    if (!json) return [];
    // Two shapes reach here and both are normal: Prisma hands back a PARSED
    // object on a cache miss, and the cached document round-trips it as JSON
    // text. Handling only one of them is a field that works until the second
    // page view.
    let value: unknown = json;
    if (typeof value === 'string') {
      try {
        value = JSON.parse(value);
      } catch {
        return [];
      }
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
    return Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v != null)
      .map(([key, v]) => ({ key, value: String(v) }));
  }

  /**
   * Lift as a percentage of the declared total, one decimal.
   *
   * Computed on Decimal and formatted to a STRING — the moment this becomes a
   * Float for the UI it starts rendering 12.300000000000001% on some orders.
   * A zero primary total yields "0.0" rather than a division by zero: an order
   * whose marketer declared nothing has no baseline to lift.
   */
  private static percent(
    lift: { isZero(): boolean; div(o: any): any; mul(o: any): any; toFixed(n: number): string },
    base: { isZero(): boolean } & any,
  ): string {
    if (!base || base.isZero?.() || lift.isZero()) return '0.0';
    return lift.div(base).mul(100).toFixed(1);
  }

  toPicker(r: PickerResult): OrderPickerResultModel {
    return {
      items: r.items,
      categories: r.categories,
      hasMore: r.hasMore,
    };
  }

  /**
   * `diff_json` → before/after pairs.
   *
   * Decoded on the SERVER so the timeline never parses untrusted text in the
   * browser, and so every consumer of the feed reads one shape. A row whose
   * diff is malformed renders as an entry with no changes — the summary is
   * still true, and it is a far better outcome than a broken timeline.
   */
  toActivityChanges(json: string | null): OrderActivityChangeModel[] {
    if (!json) return [];
    try {
      const parsed: unknown = JSON.parse(json);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return [];
      return Object.entries(parsed as Record<string, unknown>).map(
        ([field, pair]) => {
          const [before, after] = Array.isArray(pair) ? pair : [null, pair];
          return {
            field,
            before: before == null ? null : String(before),
            after: after == null ? null : String(after),
          };
        },
      );
    } catch {
      return [];
    }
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
