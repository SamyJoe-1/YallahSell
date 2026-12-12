import { type DispatchStage, type OrderStatus, type OrderType } from './order-status';
export interface ProfileFlags {
    inventory: boolean;
    payment: boolean;
    deductCost: boolean;
}
export interface OrderShape {
    status: OrderStatus;
    dispatchStage: DispatchStage | null;
    merchantKey: bigint;
    stockManaged: boolean;
    financeManaged: boolean;
    deductCost: boolean;
}
export declare class IntakeError extends Error {
}
export declare function orderShape(type: OrderType, merchantId: bigint, profile: ProfileFlags | null): OrderShape;
export declare function needsFeeProfile(type: OrderType): boolean;
export declare function saleTypeFor(type: OrderType): 'dropshipping' | 'wholesale';
