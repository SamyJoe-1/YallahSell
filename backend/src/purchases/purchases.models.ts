import { Field, ID, Int, ObjectType, registerEnumType } from '@nestjs/graphql';
import { PageInfoModel } from '../admin/admin.models';
import {
  PurchaseOrderStatus,
  PurchasePaymentKind,
  PurchasePaymentState,
  PurchaseSkuKind,
  PurchaseStockMoveKind,
  PurchaseTransport,
} from '../prisma/catalog/generated';

/**
 * Order Purchases (145), what the API answers. Money crosses the wire as decimal
 * text in `currencyCode`. A money field is NULL when the viewer may not read it;
 * a hidden phone or email is the text `******`. Dates are ISO text.
 */

registerEnumType(PurchaseOrderStatus, { name: 'PurchaseOrderStatus' });
registerEnumType(PurchasePaymentState, { name: 'PurchasePaymentState' });
registerEnumType(PurchaseTransport, { name: 'PurchaseTransport' });
registerEnumType(PurchaseSkuKind, {
  name: 'PurchaseSkuKind',
  description:
    'Whose units: our own (dropshipping), a merchant (service), or a YallahSell Merchant (cold).',
});
registerEnumType(PurchasePaymentKind, { name: 'PurchasePaymentKind' });
registerEnumType(PurchaseStockMoveKind, { name: 'PurchaseStockMoveKind' });

@ObjectType('PurchaseCountry')
export class PurchaseCountryModel {
  @Field(() => Int) id!: number;
  @Field() code!: string;
  @Field() nameEn!: string;
  @Field() nameAr!: string;
}

// ── Suppliers ───────────────────────────────────────────────────────────────

/** Each one hidden like the phone. */
@ObjectType('PurchaseBank')
export class PurchaseBankModel {
  @Field(() => String, { nullable: true }) bankName!: string | null;
  @Field(() => String, { nullable: true }) accountName!: string | null;
  @Field(() => String, { nullable: true }) accountNumber!: string | null;
  @Field(() => String, { nullable: true }) swift!: string | null;
  @Field(() => String, { nullable: true }) iban!: string | null;
}

@ObjectType('PurchaseSupplier')
export class PurchaseSupplierModel {
  @Field(() => Int) id!: number;
  @Field() name!: string;
  @Field(() => String, { nullable: true }) logo!: string | null;
  @Field(() => String, { nullable: true }) phone!: string | null;
  @Field(() => String, { nullable: true }) email!: string | null;
  @Field() currencyCode!: string;
  @Field(() => PurchaseBankModel) bank!: PurchaseBankModel;
  @Field(() => [PurchaseCountryModel]) countries!: PurchaseCountryModel[];
  @Field() archived!: boolean;
  @Field() createdAt!: string;
  @Field() updatedAt!: string;
}

@ObjectType('PurchaseSupplierRow')
export class PurchaseSupplierRowModel extends PurchaseSupplierModel {
  /** Different products across his orders, cancelled ones left out. */
  @Field(() => Int) productsTotal!: number;
  @Field(() => Int) productsProcessing!: number;
  @Field(() => Int) productsFinished!: number;
  @Field(() => Int) ordersCount!: number;
  /** One currency when all his orders share it, otherwise his own. */
  @Field() balanceCurrency!: string;
  @Field(() => String, { nullable: true }) total!: string | null;
  @Field(() => String, { nullable: true }) credit!: string | null;
  @Field(() => String, { nullable: true }) paid!: string | null;
}

@ObjectType('PurchaseSupplierPage')
export class PurchaseSupplierPageModel {
  @Field(() => [PurchaseSupplierRowModel]) rows!: PurchaseSupplierRowModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

@ObjectType('PurchaseSupplierOption')
export class PurchaseSupplierOptionModel {
  @Field(() => Int) id!: number;
  @Field() name!: string;
  @Field(() => String, { nullable: true }) logo!: string | null;
  @Field() currencyCode!: string;
}

@ObjectType('PurchaseRate')
export class PurchaseRateModel {
  @Field() currency!: string;
  /** Units of it per 1 USD. */
  @Field() perUsd!: string;
}

/** Everything the section's forms choose from, in one call. */
@ObjectType('PurchaseFormOptions')
export class PurchaseFormOptionsModel {
  @Field(() => [PurchaseSupplierOptionModel])
  suppliers!: PurchaseSupplierOptionModel[];
  @Field(() => [PurchaseCountryModel]) countries!: PurchaseCountryModel[];
  @Field(() => [String]) currencies!: string[];
  /** Today's rates, so a form can show a margin before saving. */
  @Field(() => [PurchaseRateModel]) rates!: PurchaseRateModel[];
}

// ── Products and suggested prices ───────────────────────────────────────────

@ObjectType('PurchasePrice')
export class PurchasePriceModel {
  @Field(() => Int) id!: number;
  @Field(() => Int) productId!: number;
  /** NULL = for any supplier. */
  @Field(() => Int, { nullable: true }) supplierId!: number | null;
  @Field(() => String, { nullable: true }) supplierName!: string | null;
  /** 1 = the normal price, more = a buying offer from that many pieces up. */
  @Field(() => Int) minQty!: number;
  @Field(() => String, { nullable: true }) buying!: string | null;
  @Field() buyingCurrency!: string;
  @Field(() => String, { nullable: true }) selling!: string | null;
  @Field() sellingCurrency!: string;
}

/** A quantity offer: from `minQty` pieces up, whoever the supplier is. */
@ObjectType('PurchaseOffer')
export class PurchaseOfferModel {
  @Field(() => Int) id!: number;
  @Field(() => Int) minQty!: number;
  @Field() selling!: string;
  @Field() sellingCurrency!: string;
}

@ObjectType('PurchaseProductRow')
export class PurchaseProductRowModel {
  @Field(() => Int) id!: number;
  @Field() slug!: string;
  @Field() title!: string;
  @Field(() => String, { nullable: true }) titleAr!: string | null;
  @Field(() => String, { nullable: true }) thumbnail!: string | null;
  @Field(() => String, { nullable: true }) categoryName!: string | null;
  @Field() availability!: boolean;
  @Field(() => [PurchaseCountryModel]) markets!: PurchaseCountryModel[];
  /** First SKU of the picked type, or of the product. */
  @Field(() => String, { nullable: true }) skuCode!: string | null;
  @Field(() => Int) skuStock!: number;
  /** Every type the product has a SKU of, whichever type is picked. */
  @Field(() => [PurchaseSkuKind]) kinds!: PurchaseSkuKind[];
  /** Newest price for any supplier, else the newest one. A side it does not
   *  have (selling and buying may be saved apart) comes from the next row. */
  @Field(() => PurchasePriceModel, { nullable: true })
  price!: PurchasePriceModel | null;
  /** 1 + the prices `price` does not already show. */
  @Field(() => Int) pricesCount!: number;
}

@ObjectType('PurchaseProductPage')
export class PurchaseProductPageModel {
  @Field(() => [PurchaseProductRowModel]) rows!: PurchaseProductRowModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

/** One product a supplier has prices for (his own or "any supplier"). */
@ObjectType('PurchaseSupplierProduct')
export class PurchaseSupplierProductModel {
  @Field(() => Int) productId!: number;
  @Field() title!: string;
  @Field(() => String, { nullable: true }) thumbnail!: string | null;
  @Field(() => [PurchasePriceModel]) prices!: PurchasePriceModel[];
}

/** One stock row an order line can point at. */
@ObjectType('PurchaseSkuChoice')
export class PurchaseSkuChoiceModel {
  @Field(() => ID) skuId!: string;
  @Field() code!: string;
  @Field(() => String, { nullable: true }) variant!: string | null;
  @Field() countryCode!: string;
  @Field(() => PurchaseSkuKind) kind!: PurchaseSkuKind;
  @Field(() => String, { nullable: true }) owner!: string | null;
  @Field(() => Int) stock!: number;
}

// ── Orders ──────────────────────────────────────────────────────────────────

@ObjectType('PurchaseOrderRow')
export class PurchaseOrderRowModel {
  @Field(() => ID) id!: string;
  @Field() ref!: string;
  @Field(() => Int, { nullable: true }) supplierId!: number | null;
  @Field(() => String, { nullable: true }) supplierName!: string | null;
  @Field(() => String, { nullable: true }) supplierLogo!: string | null;
  @Field(() => PurchaseOrderStatus) status!: PurchaseOrderStatus;
  @Field() statusAt!: string;
  @Field(() => String, { nullable: true }) statusBy!: string | null;
  @Field(() => PurchasePaymentState) paymentState!: PurchasePaymentState;
  @Field() currencyCode!: string;
  /** Units of the order's currency per 1 USD. */
  @Field() exchangeRate!: string;
  /** YYYY-MM-DD */
  @Field(() => String, { nullable: true }) deadline!: string | null;
  @Field(() => Int, { nullable: true }) fromCountryId!: number | null;
  @Field(() => String, { nullable: true }) fromCity!: string | null;
  @Field(() => Int, { nullable: true }) toCountryId!: number | null;
  @Field(() => PurchaseTransport, { nullable: true })
  transport!: PurchaseTransport | null;
  @Field(() => [String]) codes!: string[];
  @Field(() => String, { nullable: true }) note!: string | null;
  @Field(() => String, { nullable: true }) complaint!: string | null;

  @Field() sellingTotal!: string;
  /** qty x price, before anyone typed over it. */
  @Field() sellingTyped!: boolean;
  @Field(() => String, { nullable: true }) buyingTotal!: string | null;
  @Field() buyingTyped!: boolean;
  @Field() taxTyped!: boolean;
  @Field(() => String, { nullable: true }) taxTotal!: string | null;
  @Field(() => String, { nullable: true }) deliveryFees!: string | null;
  @Field(() => String, { nullable: true }) margin!: string | null;
  @Field(() => String, { nullable: true }) owed!: string | null;
  @Field(() => String, { nullable: true }) paid!: string | null;
  @Field(() => String, { nullable: true }) remaining!: string | null;
  /** Part of the money: payment set, not pending or cancelled. */
  @Field() counted!: boolean;
  /** Deleted, but its money was kept in the wallets. */
  @Field() deleted!: boolean;

  @Field(() => Int) orderedQty!: number;
  @Field(() => Int) receivedQty!: number;
  /** Received units not yet confirmed for stock. */
  @Field(() => Int) unhandledQty!: number;
  @Field(() => String, { nullable: true }) receivedAt!: string | null;
  @Field(() => String, { nullable: true }) finishedAt!: string | null;

  @Field(() => Int) productsCount!: number;
  @Field(() => String, { nullable: true }) firstProduct!: string | null;
  @Field(() => String, { nullable: true }) firstImage!: string | null;
  @Field(() => String, { nullable: true }) firstSku!: string | null;

  @Field(() => String, { nullable: true }) createdBy!: string | null;
  @Field() createdAt!: string;
  @Field() updatedAt!: string;
}

@ObjectType('PurchaseOrderPage')
export class PurchaseOrderPageModel {
  @Field(() => [PurchaseOrderRowModel]) rows!: PurchaseOrderRowModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

@ObjectType('PurchaseOrderItem')
export class PurchaseOrderItemModel {
  @Field(() => ID) id!: string;
  @Field(() => Int) productId!: number;
  @Field() productName!: string;
  @Field(() => String, { nullable: true }) productImage!: string | null;
  @Field(() => ID) skuId!: string;
  @Field() skuCode!: string;
  @Field(() => String, { nullable: true }) skuVariant!: string | null;
  @Field() skuCountry!: string;
  @Field(() => PurchaseSkuKind) skuKind!: PurchaseSkuKind;
  @Field(() => String, { nullable: true }) skuOwner!: string | null;
  @Field(() => Int) qty!: number;
  @Field(() => String, { nullable: true }) buying!: string | null;
  @Field() buyingCurrency!: string;
  /** Frozen: the order's currency per 1 of the line's. */
  @Field() buyingRate!: string;
  @Field(() => String, { nullable: true }) taxPercent!: string | null;
  @Field() selling!: string;
  @Field() sellingCurrency!: string;
  @Field() sellingRate!: string;
  /** Line totals in the order's currency. */
  @Field(() => String, { nullable: true }) buyingTotal!: string | null;
  @Field(() => String, { nullable: true }) taxTotal!: string | null;
  @Field() sellingTotal!: string;
  @Field(() => String, { nullable: true }) margin!: string | null;
  @Field(() => Int) receivedQty!: number;
  @Field(() => Int) handledQty!: number;
  @Field(() => Int) addedQty!: number;
}

@ObjectType('PurchaseDeliveryLine')
export class PurchaseDeliveryLineModel {
  @Field() productName!: string;
  @Field() skuCode!: string;
  @Field(() => Int) qty!: number;
}

@ObjectType('PurchaseDelivery')
export class PurchaseDeliveryModel {
  @Field(() => ID) id!: string;
  @Field() receivedAt!: string;
  @Field(() => String, { nullable: true }) note!: string | null;
  @Field(() => String, { nullable: true }) by!: string | null;
  @Field(() => [PurchaseDeliveryLineModel]) lines!: PurchaseDeliveryLineModel[];
}

@ObjectType('PurchaseFile')
export class PurchaseFileModel {
  @Field() url!: string;
  @Field() name!: string;
}

@ObjectType('PurchasePayment')
export class PurchasePaymentModel {
  @Field(() => ID) id!: string;
  @Field(() => ID) orderId!: string;
  @Field() orderRef!: string;
  @Field(() => String, { nullable: true }) supplierName!: string | null;
  @Field(() => PurchasePaymentKind) kind!: PurchasePaymentKind;
  @Field() amount!: string;
  @Field() currencyCode!: string;
  @Field() paidAt!: string;
  @Field(() => String, { nullable: true }) reference!: string | null;
  @Field(() => String, { nullable: true }) note!: string | null;
  @Field(() => String, { nullable: true }) by!: string | null;
  @Field(() => String, { nullable: true }) voidedAt!: string | null;
  @Field(() => String, { nullable: true }) voidedBy!: string | null;
  @Field(() => String, { nullable: true }) voidReason!: string | null;
  @Field(() => [PurchaseFileModel]) files!: PurchaseFileModel[];
}

@ObjectType('PurchasePaymentPage')
export class PurchasePaymentPageModel {
  @Field(() => [PurchasePaymentModel]) rows!: PurchasePaymentModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

@ObjectType('PurchaseStockMove')
export class PurchaseStockMoveModel {
  @Field(() => ID) id!: string;
  @Field() skuCode!: string;
  @Field(() => PurchaseStockMoveKind) kind!: PurchaseStockMoveKind;
  @Field(() => Int) qty!: number;
  @Field(() => Int) received!: number;
  @Field(() => Int) stockBefore!: number;
  @Field(() => Int) stockAfter!: number;
  @Field(() => String, { nullable: true }) by!: string | null;
  @Field() createdAt!: string;
}

@ObjectType('PurchaseLog')
export class PurchaseLogModel {
  @Field(() => ID) id!: string;
  @Field() action!: string;
  /** JSON text of what changed; the page turns it into words in both languages. */
  @Field(() => String, { nullable: true }) data!: string | null;
  @Field(() => String, { nullable: true }) by!: string | null;
  @Field() createdAt!: string;
}

/** The order page and every pop-up of the table read this one answer. */
@ObjectType('PurchaseOrderDetail')
export class PurchaseOrderDetailModel {
  @Field(() => PurchaseOrderRowModel) order!: PurchaseOrderRowModel;
  @Field(() => PurchaseSupplierModel, { nullable: true })
  supplier!: PurchaseSupplierModel | null;
  @Field(() => [PurchaseOrderItemModel]) items!: PurchaseOrderItemModel[];
  @Field(() => [PurchaseDeliveryModel]) deliveries!: PurchaseDeliveryModel[];
  @Field(() => [PurchasePaymentModel]) payments!: PurchasePaymentModel[];
  @Field(() => [PurchaseStockMoveModel]) stockMoves!: PurchaseStockMoveModel[];
  @Field(() => [PurchaseLogModel]) logs!: PurchaseLogModel[];
  @Field(() => [PurchaseOrderStatus]) nextStatuses!: PurchaseOrderStatus[];
}

// ── Bulk and stock ──────────────────────────────────────────────────────────

@ObjectType('PurchaseBulkSkip')
export class PurchaseBulkSkipModel {
  @Field(() => ID) id!: string;
  @Field() ref!: string;
  @Field() reason!: string;
}

@ObjectType('PurchaseBulkResult')
export class PurchaseBulkResultModel {
  @Field(() => [ID]) done!: string[];
  @Field(() => [PurchaseBulkSkipModel]) skipped!: PurchaseBulkSkipModel[];
}

@ObjectType('PurchaseStockRow')
export class PurchaseStockRowModel {
  @Field(() => ID) orderId!: string;
  @Field() orderRef!: string;
  @Field(() => ID) itemId!: string;
  @Field() productName!: string;
  @Field(() => String, { nullable: true }) productImage!: string | null;
  @Field(() => ID) skuId!: string;
  @Field() skuCode!: string;
  @Field(() => String, { nullable: true }) skuVariant!: string | null;
  @Field() skuCountry!: string;
  @Field(() => PurchaseSkuKind) skuKind!: PurchaseSkuKind;
  @Field(() => String, { nullable: true }) skuOwner!: string | null;
  @Field(() => Int) qty!: number;
  @Field(() => Int) receivedQty!: number;
  /** Received and not in stock yet: what will be added. */
  @Field(() => Int) pending!: number;
  @Field(() => Int) currentStock!: number;
}

@ObjectType('PurchaseStockPreview')
export class PurchaseStockPreviewModel {
  @Field(() => [PurchaseStockRowModel]) rows!: PurchaseStockRowModel[];
  /** Orders that cannot be confirmed now, and why. */
  @Field(() => [PurchaseBulkSkipModel]) skipped!: PurchaseBulkSkipModel[];
}

// ── Wallet ──────────────────────────────────────────────────────────────────

@ObjectType('PurchaseWallet')
export class PurchaseWalletModel {
  @Field() currencyCode!: string;
  /** True when several currencies were converted into `currencyCode`. */
  @Field() converted!: boolean;
  @Field() total!: string;
  @Field() credit!: string;
  @Field() paid!: string;
  @Field(() => Int) ordersCount!: number;
}

// ── Analytics ───────────────────────────────────────────────────────────────

@ObjectType('PurchaseStatusCount')
export class PurchaseStatusCountModel {
  @Field(() => PurchaseOrderStatus) status!: PurchaseOrderStatus;
  @Field(() => Int) orders!: number;
}

/** The cards above the orders list. Money is null without the right to see it. */
@ObjectType('PurchaseOrdersSummary')
export class PurchaseOrdersSummaryModel {
  @Field(() => [PurchaseStatusCountModel])
  byStatus!: PurchaseStatusCountModel[];
  /** Processing orders with at least one unit received. */
  @Field(() => Int) receiving!: number;
  /** The orders' own currency when they share one, else USD. */
  @Field() currencyCode!: string;
  /** Buying + VAT + delivery fees of the orders whose payment is set. */
  @Field(() => String, { nullable: true }) total!: string | null;
  @Field(() => String, { nullable: true }) paid!: string | null;
  /** Still owed to suppliers: total - paid. */
  @Field(() => String, { nullable: true }) credit!: string | null;
  /** The goods alone: no VAT, no delivery. */
  @Field(() => String, { nullable: true }) buying!: string | null;
  @Field() selling!: string;
  @Field(() => String, { nullable: true }) margin!: string | null;
  /** Orders behind the money. */
  @Field(() => Int) totalOrders!: number;
  /** Pieces of the orders that are not finished or cancelled. */
  @Field(() => Int) pieces!: number;
  /** Of those, still to arrive on processing orders. */
  @Field(() => Int) piecesReceiving!: number;
  @Field(() => Int) piecesReceived!: number;
}

@ObjectType('PurchaseMonth')
export class PurchaseMonthModel {
  /** YYYY-MM */
  @Field() month!: string;
  @Field(() => Int) orders!: number;
  @Field(() => String, { nullable: true }) buying!: string | null;
  @Field(() => String, { nullable: true }) paid!: string | null;
}

@ObjectType('PurchaseTopSupplier')
export class PurchaseTopSupplierModel {
  @Field(() => Int) supplierId!: number;
  @Field() name!: string;
  @Field(() => Int) orders!: number;
  /** Different products in those orders. */
  @Field(() => Int) products!: number;
  /** Buying, VAT and delivery. */
  @Field(() => String, { nullable: true }) total!: string | null;
  @Field(() => String, { nullable: true }) credit!: string | null;
  @Field(() => String, { nullable: true }) paid!: string | null;
  @Field(() => String, { nullable: true }) margin!: string | null;
  /** Margin as a share of selling. */
  @Field(() => String, { nullable: true }) marginPercent!: string | null;
}

@ObjectType('PurchaseTopProduct')
export class PurchaseTopProductModel {
  @Field(() => Int) productId!: number;
  @Field() name!: string;
  @Field(() => String, { nullable: true }) image!: string | null;
  @Field(() => Int) orders!: number;
  @Field(() => Int) units!: number;
  /** The product's own currency, or USD when its orders used several. */
  @Field() currencyCode!: string;
  @Field() converted!: boolean;
  @Field() selling!: string;
  @Field(() => String, { nullable: true }) buying!: string | null;
  /** Selling - (buying + VAT + delivery), like every margin here. */
  @Field(() => String, { nullable: true }) margin!: string | null;
}

/** One product of the Products Health table. Prices are the average of one unit. */
@ObjectType('PurchaseProductHealth')
export class PurchaseProductHealthModel {
  @Field(() => Int) productId!: number;
  @Field() name!: string;
  @Field(() => String, { nullable: true }) image!: string | null;
  @Field(() => String, { nullable: true }) categoryEn!: string | null;
  @Field(() => String, { nullable: true }) categoryAr!: string | null;
  @Field(() => Int) orders!: number;
  @Field(() => [String]) suppliers!: string[];
  @Field() currencyCode!: string;
  @Field() buying!: string;
  @Field() selling!: string;
  @Field() margin!: string;
  /** Margin as a share of selling. */
  @Field() marginPercent!: string;
}

@ObjectType('PurchaseProductHealthPage')
export class PurchaseProductHealthPageModel {
  @Field(() => [PurchaseProductHealthModel])
  rows!: PurchaseProductHealthModel[];
  @Field(() => PageInfoModel) pageInfo!: PageInfoModel;
}

/** One unit of the product in one order. */
@ObjectType('PurchaseProductOrder')
export class PurchaseProductOrderModel {
  @Field(() => ID) orderId!: string;
  @Field() ref!: string;
  @Field(() => PurchaseOrderStatus) status!: PurchaseOrderStatus;
  @Field() currencyCode!: string;
  @Field() buying!: string;
  @Field() selling!: string;
  @Field() marginPercent!: string;
}

/** One unit of the product at one supplier, on average. */
@ObjectType('PurchaseProductSupplierPrice')
export class PurchaseProductSupplierPriceModel {
  @Field() supplier!: string;
  @Field() currencyCode!: string;
  @Field() buying!: string;
  @Field() selling!: string;
}

@ObjectType('PurchaseProductBreakdown')
export class PurchaseProductBreakdownModel {
  @Field(() => [PurchaseProductOrderModel])
  orders!: PurchaseProductOrderModel[];
  @Field(() => [PurchaseProductSupplierPriceModel])
  suppliers!: PurchaseProductSupplierPriceModel[];
}

/** What one unit of a product cost at each supplier. */
@ObjectType('PurchaseUnitCost')
export class PurchaseUnitCostModel {
  @Field(() => Int) productId!: number;
  @Field() product!: string;
  @Field() supplier!: string;
  @Field(() => Int) units!: number;
  @Field() min!: string;
  @Field() avg!: string;
  @Field() max!: string;
}

@ObjectType('PurchaseAnalytics')
export class PurchaseAnalyticsModel {
  @Field() currencyCode!: string;
  @Field() converted!: boolean;
  /** The orders behind the money. */
  @Field(() => Int) ordersCount!: number;
  /** Buying + VAT + delivery fees: paid + credit. */
  @Field(() => String, { nullable: true }) total!: string | null;
  @Field(() => String, { nullable: true }) selling!: string | null;
  @Field(() => String, { nullable: true }) buying!: string | null;
  @Field(() => String, { nullable: true }) paid!: string | null;
  @Field(() => String, { nullable: true }) credit!: string | null;
  @Field(() => String, { nullable: true }) margin!: string | null;
  @Field(() => Int) unitsOrdered!: number;
  @Field(() => Int) unitsReceived!: number;
  @Field(() => Int) unitsStocked!: number;
  /** Still to arrive on processing orders. */
  @Field(() => Int) unitsReceiving!: number;
  /** Processing orders by what has arrived: nothing, a part, everything. */
  @Field(() => Int) receivedNone!: number;
  @Field(() => Int) receivedPartly!: number;
  @Field(() => Int) receivedFully!: number;
  /** Order created to fully received. */
  @Field(() => String, { nullable: true }) avgDays!: string | null;
  @Field(() => Int) overdue!: number;
  /** Every order found, pending and cancelled too, like the orders list. */
  @Field(() => [PurchaseStatusCountModel])
  byStatus!: PurchaseStatusCountModel[];
  @Field(() => [PurchaseMonthModel]) byMonth!: PurchaseMonthModel[];
  @Field(() => [PurchaseTopSupplierModel])
  topSuppliers!: PurchaseTopSupplierModel[];
  @Field(() => [PurchaseTopProductModel])
  topProducts!: PurchaseTopProductModel[];
  @Field(() => [PurchaseUnitCostModel]) unitCosts!: PurchaseUnitCostModel[];
}
