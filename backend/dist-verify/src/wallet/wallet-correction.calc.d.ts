import { Prisma } from '../prisma/catalog/generated';
type Dec = Prisma.Decimal;
export declare const LIFT_FEE_KEYS: Set<string>;
export declare const MONEY_RE: RegExp;
export interface CorrectionFee {
    feeKey: string;
    label: string;
    amount: string;
}
export interface CorrectionCostLine {
    productId: number;
    kind: 'primary' | 'up_sell' | 'cross_sell' | 'free_gift';
    qty: number;
    unitCost: string;
}
export interface OrderCorrectionDraft {
    primaryTotal: string;
    primaryCostTotal: string;
    deliveryLegFee: string;
    callcenterFee: string;
    rtoFee: string;
    primaryOther: string;
    liftTotal: string;
    liftCostTotal: string;
    freeGiftCost: string;
    liftOther: string;
    costLines: CorrectionCostLine[];
    fees: CorrectionFee[];
}
export interface CorrectedBreakdown {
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
export interface CorrectedOrderResult {
    breakdown: CorrectedBreakdown;
    costLines: {
        productId: number;
        kind: string;
        qty: number;
        unitCost: string;
        lineCost: string;
    }[];
    fees: CorrectionFee[];
    payout: Dec;
}
export declare function computeOrderCorrection(d: OrderCorrectionDraft, exchangeRate: string): CorrectedOrderResult;
export declare function toBase(src: Dec, exchangeRate: string): Dec;
export declare function buildOrderDraft(src: {
    breakdown: CorrectedBreakdown;
    costLines: {
        productId: number;
        kind: string;
        qty: number;
        unitCost: string;
    }[];
    fees: CorrectionFee[];
    targetPayout?: string | null;
}): OrderCorrectionDraft;
export {};
