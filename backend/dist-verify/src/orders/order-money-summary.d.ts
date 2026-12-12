import { Prisma } from '../prisma/catalog/generated';
import type { OrderStatus } from './order-status';
type Dec = Prisma.Decimal;
export declare const REVENUE_EXCLUDED: readonly OrderStatus[];
export declare const SHIPPED: readonly OrderStatus[];
export interface MoneyGroup {
    status: OrderStatus;
    currencyCode: string;
    exchangeRate: Dec;
    count: number;
    grandTotal: Dec | null;
    primaryCostTotal: Dec | null;
    liftCostTotal: Dec | null;
    freeGiftCost: Dec | null;
    deliveryFee: Dec | null;
    callcenterFee: Dec | null;
    rtoFee: Dec | null;
    feesTotal: Dec | null;
    awaitingPayment?: boolean;
}
export interface RollupGroup {
    status: OrderStatus;
    currencyCode: string;
    exchangeRate: Dec;
    count: number;
    grand: Dec;
    margin: Dec;
    retFees: Dec;
}
export interface MoneyBlock {
    count: number;
    localAmount: string;
    usdAmount: string;
    currencyCode: string | null;
    currencySymbol: string | null;
}
export interface MoneySummary {
    revenue: MoneyBlock;
    earnings: MoneyBlock;
    returns: MoneyBlock;
    delivered: number;
    shipped: number;
}
export declare function marginOf(g: MoneyGroup): Dec;
export declare function returnFeesOf(g: MoneyGroup): Dec;
export declare function toRollupGroup(g: MoneyGroup): RollupGroup;
export declare function foldMoneySummary(groups: MoneyGroup[], symbolOf: (code: string) => string | null): MoneySummary;
export declare function foldRollup(groups: RollupGroup[], symbolOf: (code: string) => string | null): MoneySummary;
export {};
