import { Prisma } from '../prisma/catalog/generated';
export type PrimaryMarginMode = 'percent' | 'fixed';
export interface PrimaryMarginBand {
    min: string;
    max: string;
    mode: PrimaryMarginMode;
    value: string;
}
export type PrimaryMarginRule = {
    kind: 'flat';
    mode: PrimaryMarginMode;
    value: string;
} | {
    kind: 'bands';
    bands: PrimaryMarginBand[];
};
export declare function readPrimaryMargin(raw: unknown): PrimaryMarginRule | null;
export declare function applyPrimaryMargin(base: Prisma.Decimal, rule: PrimaryMarginRule | null, bandKey: Prisma.Decimal): Prisma.Decimal;
export interface PrimaryMarginBandInputShape {
    min?: string | null;
    max?: string | null;
    mode?: string | null;
    value?: string | null;
}
export interface PrimaryMarginInputShape {
    kind?: string | null;
    mode?: string | null;
    value?: string | null;
    bands?: PrimaryMarginBandInputShape[] | null;
}
export declare function validatePrimaryMargin(input: PrimaryMarginInputShape | null | undefined): Prisma.InputJsonValue | null;
