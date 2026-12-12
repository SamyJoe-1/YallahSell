import { Prisma } from '../prisma/catalog/generated';
export interface LandingOffer {
    qty: number;
    total: string;
    label: string | null;
}
export declare class OfferError extends Error {
}
export declare const MAX_OFFERS = 5;
export declare function readOffers(raw: unknown): LandingOffer[];
export declare function assertOffers(input: Array<{
    qty: number;
    total: string;
    label?: string | null;
}> | undefined, unitPrices: Prisma.Decimal[], floor: Prisma.Decimal | null): LandingOffer[];
export declare function totalFor(unit: Prisma.Decimal, qty: number, offers: LandingOffer[]): Prisma.Decimal;
export declare function normaliseWhatsapp(raw: string | null | undefined): string | null;
