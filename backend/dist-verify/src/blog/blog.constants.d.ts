export declare const BLOG_LOCALES: readonly ["en", "ar"];
export type BlogLocale = (typeof BLOG_LOCALES)[number];
export declare function isBlogLocale(v: unknown): v is BlogLocale;
export declare const BLOG_AD_SLOT_KEYS: readonly ["home_top", "home_infeed", "home_sidebar", "post_top", "post_incontent_1", "post_incontent_2", "post_sidebar", "post_bottom", "category_top", "mobile_anchor"];
export declare const RESERVED_SLUGS: Set<string>;
export declare const BLOG_NS = "blog";
export declare const BLOG_ANALYTICS_NS = "blog-analytics";
export declare const TTL: {
    readonly reference: number;
    readonly document: number;
    readonly list: number;
    readonly analytics: 300;
};
export declare const FEED_PAGE_SIZE = 12;
