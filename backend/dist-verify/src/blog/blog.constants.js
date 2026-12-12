"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FEED_PAGE_SIZE = exports.TTL = exports.BLOG_ANALYTICS_NS = exports.BLOG_NS = exports.RESERVED_SLUGS = exports.BLOG_AD_SLOT_KEYS = exports.BLOG_LOCALES = void 0;
exports.isBlogLocale = isBlogLocale;
exports.BLOG_LOCALES = ['en', 'ar'];
function isBlogLocale(v) {
    return v === 'en' || v === 'ar';
}
exports.BLOG_AD_SLOT_KEYS = [
    'home_top',
    'home_infeed',
    'home_sidebar',
    'post_top',
    'post_incontent_1',
    'post_incontent_2',
    'post_sidebar',
    'post_bottom',
    'category_top',
    'mobile_anchor',
];
exports.RESERVED_SLUGS = new Set([
    'ar',
    'en',
    'category',
    'search',
    'feed.xml',
    'sitemap.xml',
    'llms.txt',
    'llms-full.txt',
    'api',
    'page',
    'opengraph-image',
    '_next',
]);
exports.BLOG_NS = 'blog';
exports.BLOG_ANALYTICS_NS = 'blog-analytics';
exports.TTL = {
    reference: 30 * 86400,
    document: 7 * 86400,
    list: 6 * 3600,
    analytics: 300,
};
exports.FEED_PAGE_SIZE = 12;
//# sourceMappingURL=blog.constants.js.map