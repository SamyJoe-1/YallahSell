import { Prisma } from '../prisma/catalog/generated';
type Dec = Prisma.Decimal;
export declare const LIFT_FEES: readonly [{
    readonly key: "order.upsell";
    readonly kind: "up_sell";
    readonly name: "Up-sell";
}, {
    readonly key: "order.crosssell";
    readonly kind: "cross_sell";
    readonly name: "Cross-sell";
}];
export declare const LIFT_FEE_KEYS: readonly string[];
export interface LiftFeeRates {
    upsell: string | null;
    crosssell: string | null;
}
export interface LiftFeeLine {
    feeKey: string;
    label: string;
    amount: string;
}
export declare function liftRatesOf(details: Record<string, Record<string, string>> | null | undefined): LiftFeeRates;
export declare function pickDropProfileId(profiles: readonly {
    id: number;
    countryId: number;
    public: boolean;
}[], countryId: number, pinnedId: number | null): number | null;
export declare function projectLiftFeeLines(rates: LiftFeeRates, qty: {
    upsell: number;
    crosssell: number;
}): LiftFeeLine[];
export declare function accruedLiftFeeLines(rows: readonly {
    feeKey: string;
    amount: Dec;
}[], qty: {
    upsell: number;
    crosssell: number;
}): LiftFeeLine[];
export declare const sumLiftFeeLines: (lines: readonly LiftFeeLine[]) => Dec;
export {};
