export declare const PIXEL_PLATFORMS: readonly ["tiktok", "meta", "google_ads", "ga4", "snapchat", "pinterest", "linkedin"];
export type PixelPlatform = (typeof PIXEL_PLATFORMS)[number];
export interface LandingPixel {
    platform: PixelPlatform;
    id: string;
    label?: string | null;
}
interface PlatformSpec {
    readonly field: string;
    readonly pattern: RegExp;
    readonly label: 'required' | 'forbidden';
    readonly labelPattern?: RegExp;
}
export declare const PIXEL_SPEC: Record<PixelPlatform, PlatformSpec>;
export declare class PixelError extends Error {
}
export declare function assertPixels(raw: unknown): LandingPixel[];
export declare function readPixels(raw: unknown): LandingPixel[];
export {};
