"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var OrdersMapper_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrdersMapper = void 0;
const common_1 = require("@nestjs/common");
const order_status_1 = require("./order-status");
const lift_fees_1 = require("./lift-fees");
const generated_1 = require("../prisma/catalog/generated");
let OrdersMapper = OrdersMapper_1 = class OrdersMapper {
    toPage(page) {
        return {
            rows: page.rows.map((o) => ({
                ...o,
                createdAt: new Date(o.createdAt),
                updatedAt: new Date(o.updatedAt),
                assignedAt: o.assignedAt ? new Date(o.assignedAt) : null,
                finishedAt: o.finishedAt ? new Date(o.finishedAt) : null,
                statusLabelKey: (0, order_status_1.STATUS_LABEL_KEY)(o.type, o.status),
                dispatchStage: o.dispatchStage ?? null,
                dispatchStageLabelKey: o.dispatchStage
                    ? (0, order_status_1.DISPATCH_STAGE_LABEL_KEY)(o.dispatchStage)
                    : null,
            })),
            pageInfo: page.pageInfo,
        };
    }
    static variety(json) {
        if (!json)
            return null;
        let value = json;
        if (typeof value === 'string') {
            try {
                value = JSON.parse(value);
            }
            catch {
                return null;
            }
        }
        if (!value || typeof value !== 'object')
            return null;
        const parts = Object.values(value)
            .filter((v) => typeof v === 'string' && v.trim() !== '')
            .map((v) => v.trim());
        return parts.length ? parts.join(' / ') : null;
    }
    toItem(i) {
        return {
            id: i.id.toString(),
            skuId: i.skuId.toString(),
            productId: i.productId,
            skuCode: i.sku?.skuList.code ?? `#${i.skuId.toString()}`,
            titleEn: i.sku?.products.titleEn ?? '',
            titleAr: i.sku?.products.titleAr ?? '',
            variety: OrdersMapper_1.variety(i.sku?.varietyJson),
            thumbnail: i.sku?.products.thumbnail ?? null,
            kind: i.kind,
            qty: i.qty,
            unitCost: i.unitCost.toFixed(2),
            unitPrice: i.unitPrice ? i.unitPrice.toFixed(2) : null,
            rateBp: i.rateBp,
            lineTotal: i.lineTotal.toFixed(2),
            canUpsell: i.canUpsell ?? false,
            canCrossSell: i.canCrossSell ?? false,
            priceEditable: i.priceEditable ?? false,
            upsellPrice: i.upsellPrice ?? null,
            primaryUnitPrice: null,
            primaryMinPrice: i.primaryMinPrice ?? null,
            primaryPickerPrice: i.primaryPickerPrice ?? null,
        };
    }
    static withPrimaryUnitPrice(items, primaryTotal) {
        const primaries = items.filter((it) => it.kind === 'primary');
        const only = primaries.length === 1 ? primaries[0] : null;
        for (const it of items) {
            if (it !== only)
                it.primaryMinPrice = null;
        }
        if (!only && primaries.length > 1) {
            const sum = primaries.reduce((n, it) => it.primaryPickerPrice == null
                ? null
                : n === null
                    ? null
                    : n.add(new generated_1.Prisma.Decimal(it.primaryPickerPrice).mul(it.qty)), new generated_1.Prisma.Decimal(0));
            if (sum !== null && sum.equals(primaryTotal)) {
                for (const it of primaries) {
                    it.primaryUnitPrice = new generated_1.Prisma.Decimal(it.primaryPickerPrice).toFixed(1);
                }
            }
        }
        if (only && only.qty > 0) {
            only.primaryUnitPrice = primaryTotal
                .div(only.qty)
                .toDecimalPlaces(1, generated_1.Prisma.Decimal.ROUND_HALF_UP)
                .toFixed(1);
        }
        return items;
    }
    toDetail(d) {
        const o = d.order;
        const finalTotal = o.finalTotal ? o.finalTotal.toFixed(2) : null;
        const liftQty = {
            upsell: (o.items ?? [])
                .filter((i) => i.kind === 'up_sell')
                .reduce((n, i) => n + i.qty, 0),
            crosssell: (o.items ?? [])
                .filter((i) => i.kind === 'cross_sell')
                .reduce((n, i) => n + i.qty, 0),
        };
        const accruedLift = (o.fees ?? []).filter((f) => f.epoch === o.epoch && lift_fees_1.LIFT_FEE_KEYS.includes(f.feeKey));
        const liftFeeLines = d.type !== 'drop_shipping' ||
            ['cancelled', 'returned', 'duplicated'].includes(d.status)
            ? []
            : accruedLift.length > 0
                ? (0, lift_fees_1.accruedLiftFeeLines)(accruedLift, liftQty)
                : !d.settled && o.liftFeeRates
                    ? (0, lift_fees_1.projectLiftFeeLines)(o.liftFeeRates, liftQty)
                    : [];
        const liftFee = (0, lift_fees_1.sumLiftFeeLines)(liftFeeLines);
        return {
            id: o.id.toString(),
            type: d.type,
            status: d.status,
            statusLabelKey: (0, order_status_1.STATUS_LABEL_KEY)(d.type, d.status),
            dispatchStage: d.dispatchStage ?? null,
            dispatchStageLabelKey: d.dispatchStageLabelKey,
            epoch: o.epoch,
            countryId: o.countryId,
            currencyCode: o.currencyCode,
            currencySymbol: o.currencySymbol ?? o.currencyCode,
            countryName: o.countryName ?? null,
            qsAwb: d.qsAwb ?? null,
            qsSubstatus: d.qsSubstatus ?? null,
            shipFailMessage: d.shipFail?.m ?? null,
            shipFailAt: d.shipFail?.at ?? null,
            shipFailSource: d.shipFail?.s ?? null,
            merchantId: o.merchantId.toString(),
            merchantLabel: d.merchantLabel,
            agentId: o.agentId?.toString() ?? null,
            feeProfileId: o.feeProfileId,
            idPrefix: o.idPrefix ?? null,
            idSuffix: o.idSuffix ?? null,
            stockManaged: o.stockManaged,
            financeManaged: o.financeManaged,
            payment: d.payment,
            awaitingPayment: d.awaitingPayment,
            clientName: o.clientName,
            clientPhone: o.clientPhone,
            clientPhoneCode: o.clientPhoneCode ?? '',
            clientPhoneE164: o.clientPhoneE164 ?? '',
            clientPhoneAlt: o.clientPhoneAlt,
            clientEmail: o.clientEmail,
            clientCity: OrdersMapper_1.place(o.city),
            clientArea: OrdersMapper_1.place(o.area),
            clientNationalAddress: o.clientNationalAddress ?? null,
            clientAddress: o.clientAddress,
            clientLat: o.clientLat ? o.clientLat.toString() : null,
            clientLng: o.clientLng ? o.clientLng.toString() : null,
            clientNote: o.clientNote ?? null,
            clientId: o.clientId ? o.clientId.toString() : null,
            store: OrdersMapper_1.store(o.integration),
            extra: OrdersMapper_1.extra(o.extraJson),
            callAttempts: o.callAttempts,
            noAnswerStreak: o.noAnswerStreak,
            cancelReason: o.cancelReason?.content ?? null,
            items: OrdersMapper_1.withPrimaryUnitPrice((o.items ?? []).map((i) => this.toItem(i)), o.primaryTotal),
            contacts: (o.contacts ?? []).map((c) => ({
                id: c.id.toString(),
                channel: c.channel,
                result: c.result,
                note: c.note,
                agentId: c.agentId?.toString() ?? null,
                agentLabel: c.agentId
                    ? ((o.agentLabels ?? {})[c.agentId.toString()] ?? null)
                    : null,
                occurredAt: c.occurredAt ?? c.createdAt,
                createdAt: c.createdAt,
            })),
            estimatedFees: [],
            paymentOn: o.financeManaged,
            fees: (o.fees ?? [])
                .filter((f) => f.epoch === o.epoch)
                .map((f) => ({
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
                operationFee: o.status === 'delivered'
                    ? d.awaitingPayment && o.estimatedDeliveryFee != null
                        ? new generated_1.Prisma.Decimal(o.estimatedDeliveryFee)
                            .add(new generated_1.Prisma.Decimal(o.estimatedCallcenterFee ?? 0))
                            .toFixed(2)
                        : o.deliveryFee.add(o.callcenterFee ?? 0).toFixed(2)
                    : o.status === 'returned'
                        ? o.payment === 'refunded'
                            ?
                                o.deliveryFee.add(o.callcenterFee ?? 0).toFixed(2)
                            : o.rtoFee ? o.rtoFee.toFixed(2) : '0.00'
                        : '0.00',
                estimatedOperationFee: o.estimatedDeliveryFee != null && o.estimatedCallcenterFee != null
                    ? new generated_1.Prisma.Decimal(o.estimatedDeliveryFee)
                        .add(new generated_1.Prisma.Decimal(o.estimatedCallcenterFee))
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
                payableTotal: finalTotal ?? d.totals.grandTotal.toFixed(2),
                liftPercent: OrdersMapper_1.percent(d.totals.liftTotal, o.primaryTotal),
                productCost: d.totals.primaryCostTotal
                    .plus(d.totals.liftCostTotal)
                    .plus(d.totals.freeGiftCost)
                    .toFixed(2),
                primaryProfit: d.projected.marketerPrimaryNet.toFixed(2),
                totalProfit: d.projected.payout
                    .minus(o.feePayerId != null ? new generated_1.Prisma.Decimal(0) : liftFee)
                    .toFixed(2),
                platformShare: d.projected.companyLiftNet.toFixed(2),
                merchantNet: (() => {
                    if (o.feePayerId != null) {
                        return o.status === 'cancelled' || o.status === 'returned'
                            ? '0.00'
                            : d.projected.payout.toFixed(2);
                    }
                    const accrued = (o.fees ?? [])
                        .filter((f) => f.epoch === o.epoch)
                        .reduce((s, f) => s.plus(f.amount), new generated_1.Prisma.Decimal(0));
                    if (o.status === 'cancelled') {
                        return accrued.negated().toFixed(2);
                    }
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
            nextStatuses: d.nextStatuses,
            nextDispatchStages: d.nextDispatchStages,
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
    static place(row) {
        return row
            ? { id: row.id.toString(), nameEn: row.nameEn, nameAr: row.nameAr }
            : null;
    }
    static store(row) {
        if (!row)
            return null;
        const url = row.shopify?.storefrontUrl ??
            (row.shopify?.shopDomain ? `https://${row.shopify.shopDomain}` : null) ??
            row.easyOrder?.storefrontUrl ??
            (row.easyOrder?.shopDomain ? `https://${row.easyOrder.shopDomain}` : null) ??
            row.custom?.platformUrl ??
            null;
        const label = row.shopify?.storeName ??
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
    static extra(json) {
        if (!json)
            return [];
        let value = json;
        if (typeof value === 'string') {
            try {
                value = JSON.parse(value);
            }
            catch {
                return [];
            }
        }
        if (!value || typeof value !== 'object' || Array.isArray(value))
            return [];
        return Object.entries(value)
            .filter(([, v]) => v != null)
            .map(([key, v]) => ({ key, value: String(v) }));
    }
    static percent(lift, base) {
        if (!base || base.isZero?.() || lift.isZero())
            return '0.0';
        return lift.div(base).mul(100).toFixed(1);
    }
    toPicker(r) {
        return {
            items: r.items,
            categories: r.categories,
            hasMore: r.hasMore,
        };
    }
    toActivityChanges(json) {
        if (!json)
            return [];
        try {
            const parsed = JSON.parse(json);
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
                return [];
            return Object.entries(parsed).map(([field, pair]) => {
                const [before, after] = Array.isArray(pair) ? pair : [null, pair];
                return {
                    field,
                    before: before == null ? null : String(before),
                    after: after == null ? null : String(after),
                };
            });
        }
        catch {
            return [];
        }
    }
    toProductOptions(rows) {
        return rows.map((r) => ({
            productId: r.targetProductId,
            title: r.target.titleEn,
            slug: r.target.slug,
        }));
    }
};
exports.OrdersMapper = OrdersMapper;
exports.OrdersMapper = OrdersMapper = OrdersMapper_1 = __decorate([
    (0, common_1.Injectable)()
], OrdersMapper);
//# sourceMappingURL=orders.mappers.js.map