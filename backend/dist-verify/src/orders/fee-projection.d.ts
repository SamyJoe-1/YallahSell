import { Prisma } from '../prisma/catalog/generated';
export interface ProjectedFeeLine {
    feeKey: string;
    label: string;
    amount: Prisma.Decimal;
    accrued: boolean;
}
export declare function projectDeliveredFeeLines(input: {
    details: Record<string, Record<string, string>> | null;
    accrued: ReadonlyMap<string, Prisma.Decimal>;
    upsellQty: number;
    crosssellQty: number;
}): ProjectedFeeLine[];
export declare const sumFeeLines: (lines: readonly ProjectedFeeLine[]) => Prisma.Decimal;
