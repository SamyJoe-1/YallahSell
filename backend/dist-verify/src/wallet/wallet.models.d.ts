import { AdminListArgs } from '../admin/admin.args';
import { PageInfoModel } from '../admin/admin.models';
export declare enum WalletTxnKindGql {
    order = "order",
    adjustment = "adjustment",
    payout = "payout",
    refund = "refund",
    commission = "commission",
    store_fee = "store_fee",
    agency_fee = "agency_fee"
}
export declare enum WalletDocTypeGql {
    payout = "payout",
    invoice = "invoice"
}
export declare enum WalletCategoryGql {
    delivered = "delivered",
    returned = "returned",
    other_order = "other_order",
    withdrawal = "withdrawal",
    invoice_payment = "invoice_payment",
    adjustment = "adjustment",
    payout = "payout",
    refunded = "refunded"
}
export declare enum WalletTxnStatusGql {
    approved = "approved",
    pending = "pending",
    rejected = "rejected"
}
export declare class WalletOverviewModel {
    pendingBase: string;
    withdrawnBase: string;
    estimatedBase: string;
    baseCurrency: string;
    displayCurrencyCode: string | null;
    isInvoice: boolean;
    invoiceAmount: string;
    invoiceCurrency: string;
    pendingLocal?: string | null;
    pendingCurrency?: string | null;
    withdrawnLocal?: string | null;
    withdrawnCurrency?: string | null;
    estimatedLocal?: string | null;
    estimatedCurrency?: string | null;
    unpaidBase: string;
    unpaidLocal?: string | null;
    unpaidCurrency?: string | null;
    totalWithdrawnBase: string;
    totalWithdrawnLocal?: string | null;
    totalWithdrawnCurrency?: string | null;
    feesBase: string;
    feesLocal?: string | null;
    feesCurrency?: string | null;
}
export declare class WalletTxnRowModel {
    id: string;
    kind: WalletTxnKindGql;
    docType: WalletDocTypeGql;
    label: string;
    status: WalletTxnStatusGql;
    userId: string;
    userLabel: string | null;
    orderId: string | null;
    epoch: number | null;
    grossBase: string;
    grossSrc: string | null;
    currencyCode: string | null;
    codAmount?: string | null;
    orderStatus?: string | null;
    primaryTotal?: string | null;
    feesTotal?: string | null;
    proofUrl?: string | null;
    note: string | null;
    createdAt: Date;
    decidedAt: Date | null;
}
export declare class WalletTotalModel {
    currencyCode: string;
    count: number;
    cod: string;
    fees: string;
    commission: string;
    commissionBase: string;
}
export declare class WalletDispatchedRowModel {
    orderId: string;
    currencyCode: string;
    cod: string;
    fees: string;
}
export declare class WalletDispatchedModel {
    rows: WalletDispatchedRowModel[];
    totals: WalletDispatchedTotalModel[];
}
export declare class WalletDispatchedTotalModel {
    currencyCode: string;
    count: number;
    cod: string;
    fees: string;
}
export declare class WalletTxnPageModel {
    rows: WalletTxnRowModel[];
    pageInfo: PageInfoModel;
}
export declare class WalletTxnFeeLineModel {
    feeKey: string;
    label: string;
    amount: string;
}
export declare class WalletTxnCostLineModel {
    productId: number;
    kind: string;
    qty: number;
    unitCost: string;
    lineCost: string;
}
export declare class WalletTxnLedgerLineModel {
    account: string;
    reason: string;
    amount: string;
    baseAmount: string;
}
export declare class WalletTxnBreakdownModel {
    primaryTotal: string;
    primaryCostTotal: string;
    deliveryFee: string;
    callcenterFee: string;
    deliveryLegFee: string;
    rtoFee: string;
    primaryNet: string;
    liftTotal: string;
    liftCostTotal: string;
    liftProfit: string;
    marketerLiftNet: string;
    liftFeesTotal: string;
    liftNetAfterFees: string;
    companyLiftNet: string;
    freeGiftCost: string;
    feesTotal: string;
    payout: string;
    exchangeRate: string;
}
export declare class WalletTxnPaymentModel {
    direction: string;
    source: string;
    note: string | null;
    proofUrl: string | null;
    currencyCode: string;
    amountSrc: string;
    amountBase: string;
    requestedAt: Date;
    decidedAt: Date | null;
    decidedByLabel: string | null;
    paymentId: string;
    bankAccountId: string | null;
    bankLabel: string | null;
    canEdit: boolean;
    editableUntil: Date | null;
}
export declare class WalletTxnBalanceModel {
    beforeBase: string;
    afterBase: string;
    changeBase: string;
    beforeSrc: string | null;
    afterSrc: string | null;
    changeSrc: string | null;
    currencyCode: string | null;
}
export declare class WalletTxnDetailModel {
    row: WalletTxnRowModel;
    orderStatus: string | null;
    orderType: string | null;
    countryId: number | null;
    fees: WalletTxnFeeLineModel[];
    costLines: WalletTxnCostLineModel[];
    ledger: WalletTxnLedgerLineModel[];
    breakdown: WalletTxnBreakdownModel | null;
    payment: WalletTxnPaymentModel | null;
    balance: WalletTxnBalanceModel;
    revision: number;
    replacesTxnId: string | null;
    replacedByTxnId: string | null;
    correctionDraft: WalletTxnCorrectionDraftModel | null;
}
export declare class WalletTxnCorrectionCostLineModel {
    productId: number;
    kind: string;
    qty: number;
    unitCost: string;
}
export declare class WalletTxnCorrectionFeeModel {
    feeKey: string;
    label: string;
    amount: string;
}
export declare class WalletTxnCorrectionDraftModel {
    mode: string;
    amountSrc: string | null;
    primaryTotal: string | null;
    primaryCostTotal: string | null;
    deliveryLegFee: string | null;
    callcenterFee: string | null;
    rtoFee: string | null;
    primaryOther: string | null;
    liftTotal: string | null;
    liftCostTotal: string | null;
    freeGiftCost: string | null;
    liftOther: string | null;
    costLines: WalletTxnCorrectionCostLineModel[];
    fees: WalletTxnCorrectionFeeModel[];
}
export declare class WalletTxnCorrectionPreviewModel {
    breakdown: WalletTxnBreakdownModel | null;
    costLines: WalletTxnCostLineModel[];
    fees: WalletTxnFeeLineModel[];
    currencyCode: string | null;
    grossSrc: string | null;
    grossBase: string;
    deltaSrc: string | null;
    deltaBase: string;
    affects: string;
    balanceBeforeBase: string;
    balanceAfterBase: string;
}
export declare class WalletCorrectionFeeInput {
    feeKey: string;
    label: string;
    amount: string;
}
export declare class WalletCorrectionCostLineInput {
    productId: number;
    kind: string;
    qty: number;
    unitCost: string;
}
export declare class WalletTxnCorrectionInput {
    txnId: string;
    note?: string;
    primaryTotal?: string;
    primaryCostTotal?: string;
    deliveryLegFee?: string;
    callcenterFee?: string;
    rtoFee?: string;
    primaryOther?: string;
    liftTotal?: string;
    liftCostTotal?: string;
    freeGiftCost?: string;
    liftOther?: string;
    amountSrc?: string;
    costLines?: WalletCorrectionCostLineInput[];
    fees?: WalletCorrectionFeeInput[];
}
export declare class SetWalletTxnStatusInput {
    txnId: string;
    status: WalletTxnStatusGql;
    note?: string;
}
export declare class WalletTxnListArgs extends AdminListArgs {
    userId?: string;
    status?: WalletTxnStatusGql;
    kind?: WalletTxnKindGql;
    docType?: WalletDocTypeGql;
    category?: WalletCategoryGql;
    orderRef?: string;
    orderIds?: string[];
    countryIds?: number[];
    currencyCode?: string;
    minAmount?: string;
    maxAmount?: string;
}
export declare class WalletCountryModel {
    id: number;
    code: string;
    nameEn: string;
    nameAr: string;
}
