export type IntakeSource = 'shopify' | 'easy_order' | 'custom' | 'google_sheet' | 'excel' | 'salla' | 'lightfunnels' | 'partner_rest';
export interface CanonicalLine {
    sku: string | null;
    quantity: number;
    unitPrice: string | null;
}
export interface CanonicalProvenance {
    source: IntakeSource;
    storeUrl: string | null;
    utmSource: string | null;
    externalRef: string | null;
}
export interface CanonicalOrder {
    clientName: string | null;
    phone: string | null;
    phoneCodeHint: string | null;
    city: string | null;
    area: string | null;
    address: string | null;
    nationalAddress: string | null;
    note: string | null;
    lat: string | null;
    lng: string | null;
    codAmount: string | null;
    lines: CanonicalLine[];
    provenance: CanonicalProvenance;
    extras: Record<string, string>;
}
export declare function str(v: unknown): string | null;
export declare function num(v: unknown): string | null;
export declare function int(v: unknown, fallback: number): number;
export declare function cleanPhone(v: unknown): string | null;
export declare function utmSourceFrom(landingSite: unknown): string | null;
