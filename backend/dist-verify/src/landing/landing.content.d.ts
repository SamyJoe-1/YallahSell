export type LandingLocaleValue = 'ar' | 'en';
export type LandingTemplateValue = 'card' | 'flyer' | 'editorial' | 'minimal';
export declare const LANDING_ICONS: readonly ["truck", "return", "cash", "shield", "bolt", "leaf", "list", "bag", "star", "help"];
export type LandingIcon = (typeof LANDING_ICONS)[number];
export declare function isLandingIcon(v: string): v is LandingIcon;
export interface LandingTheme {
    brand: string;
    brandDeep: string;
    brandTint: string;
    cta: string;
    ctaHover: string;
    brandDark: string;
    brandDeepDark: string;
    brandTintDark: string;
    ctaDark: string;
    ctaHoverDark: string;
}
export declare const DEFAULT_THEME: LandingTheme;
export interface LandingFlags {
    rail: boolean;
    trust: boolean;
    urgency: boolean;
    reviews: boolean;
    details: boolean;
    stickyBar: boolean;
    tapToForm: boolean;
    formFirst: boolean;
}
export declare function defaultFlags(template: LandingTemplateValue): LandingFlags;
export interface LandingTrustItem {
    icon: LandingIcon;
    title: string;
    sub: string;
}
export interface LandingPayment {
    value: string;
    title: string;
    sub: string;
    tag?: string | null;
}
export interface LaneWindows {
    dispatchDays?: string | null;
    deliveryDays?: string | null;
}
export declare function defaultTrust(locale: LandingLocaleValue, lane: LaneWindows, freeShipping: boolean): LandingTrustItem[];
export declare function defaultPayments(locale: LandingLocaleValue): LandingPayment[];
export interface LandingDetailBlock {
    icon: LandingIcon;
    title: string;
    html: string;
}
export declare function defaultDetails(locale: LandingLocaleValue, description: string | null, specs: Array<{
    key: string;
    value: string;
}>): LandingDetailBlock[];
export declare function markFrom(name: string): string;
