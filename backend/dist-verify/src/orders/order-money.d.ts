import { Prisma } from '../prisma/catalog/generated';
type Dec = Prisma.Decimal;
export interface LineInput {
    kind: 'primary' | 'up_sell' | 'cross_sell' | 'free_gift';
    qty: number;
    unitCost: Dec;
    unitPrice: Dec | null;
}
export interface Totals {
    primaryCostTotal: Dec;
    liftTotal: Dec;
    liftCostTotal: Dec;
    freeGiftCost: Dec;
    grandTotal: Dec;
}
export declare function rollUp(lines: readonly LineInput[], primaryTotal: Dec, deductCost?: boolean): Totals;
export interface SettlementInput {
    primaryTotal: Dec;
    primaryCostTotal: Dec;
    deliveryFee: Dec;
    rtoFee: Dec;
    callcenterFee: Dec;
    liftTotal: Dec;
    liftCostTotal: Dec;
    freeGiftCost: Dec;
}
export interface Settlement {
    marketerPrimaryNet: Dec;
    marketerLiftNet: Dec;
    companyLiftNet: Dec;
    payout: Dec;
    giftOverflow: Dec;
}
export declare function settle(i: SettlementInput): Settlement;
export declare function unitsBySku(lines: readonly {
    skuId: bigint;
    qty: number;
}[]): Map<bigint, number>;
export {};
