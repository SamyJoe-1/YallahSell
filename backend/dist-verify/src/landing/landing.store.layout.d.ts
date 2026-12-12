import type { StoreCategoryModel, StoreLayoutInput, StoreLayoutModel } from './landing.store.models';
export declare class LayoutError extends Error {
}
export declare const DEFAULT_BUTTON = "#2563ff";
export declare const DEFAULT_ACCENT = "#ffb642";
interface Ctx {
    slug: string;
    name: string;
    tagline: string | null;
    bannerUrl: string | null;
    locale: 'ar' | 'en';
    brandColor: string;
    categories: StoreCategoryModel[];
    productCount: number;
    productImages: string[];
}
export declare function defaultLayout(ctx: Ctx): StoreLayoutModel;
export declare function readLayout(raw: unknown, ctx: Ctx): StoreLayoutModel;
export declare function assertLayout(input: StoreLayoutInput, storeSlug: string, categoryIds: Set<number>): Record<string, unknown>;
export {};
