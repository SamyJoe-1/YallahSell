export declare const SLUG_MAX = 160;
export declare const SLUG_MIN = 3;
export declare class SlugError extends Error {
}
export declare function slugify(input: string): string;
export declare function assertSlug(raw: string): string;
