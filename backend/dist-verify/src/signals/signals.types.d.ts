export type SignalSection = 'user' | 'product' | 'order';
export declare const SIGNAL_SECTIONS: readonly SignalSection[];
export type SignalOrigin = 'signup' | 'google' | 'legacy' | 'merchant' | 'integration';
export interface SectionSpec {
    readonly audience: string;
    readonly staffGrants: readonly string[];
}
export declare const SECTION_SPEC: Record<SignalSection, SectionSpec>;
export declare const SIGNAL_WINDOW_HOURS = 48;
export declare const SIGNAL_CAP = 99;
export declare const SIGNAL_RETENTION_DAYS = 2;
export interface SignalInput {
    entityId: string | number | bigint;
    label?: string | null;
    origin: SignalOrigin;
    actorId?: bigint | null;
    ownerId?: bigint | null;
    itemCount?: number;
}
export interface SectionBadge {
    section: SignalSection;
    count: number;
    capped: boolean;
}
