import type { OrderType } from './order-status';
export interface DropPhases {
    callCenterOn: boolean;
    logisticOn: boolean;
}
export declare const BOTH_ON: DropPhases;
export declare function phasesOf(o: {
    callCenterOn?: boolean | null;
    logisticOn?: boolean | null;
}): DropPhases;
export interface DropProfileRef extends DropPhases {
    id: number;
}
export declare function dropColumns(p: DropProfileRef | null): {
    dropProfileId: number | null;
    callCenterOn: boolean;
    logisticOn: boolean;
};
export declare function phasesValid(p: DropPhases): boolean;
export declare function machineType(type: OrderType, p: DropPhases): OrderType;
export declare function holdsGoodsAndMoney(p: DropPhases): boolean;
type Details = Record<string, Record<string, string>> | null | undefined;
export interface ProfileLegs {
    deliveryFee: string;
    rtoFee: string;
    callcenterFee: string;
}
export declare function profileLegs(details: Details, p: DropPhases): ProfileLegs;
export {};
