"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PUBLIC_CATALOG_URL = exports.PUBLIC_MEDIA_URL = void 0;
exports.absoluteMediaUrl = absoluteMediaUrl;
exports.absoluteUploadUrl = absoluteUploadUrl;
exports.productPublicUrl = productPublicUrl;
exports.PUBLIC_MEDIA_URL = (process.env.PUBLIC_MEDIA_URL ??
    (process.env.FRONTEND_ORIGIN ?? '').split(',')[0] ??
    `http://localhost:${process.env.PORT ?? '4000'}`)
    .trim()
    .replace(/\/+$/, '');
exports.PUBLIC_CATALOG_URL = ((process.env.PRODUCTS_ORIGIN ?? 'http://localhost:3001').split(',')[0] ?? '')
    .trim()
    .replace(/\/+$/, '');
function absoluteMediaUrl(ref) {
    if (!ref)
        return undefined;
    if (/^https?:\/\//i.test(ref))
        return ref;
    if (!exports.PUBLIC_MEDIA_URL)
        return undefined;
    return `${exports.PUBLIC_MEDIA_URL}/${String(ref).replace(/^\/+/, '')}`;
}
function absoluteUploadUrl(ref) {
    if (!ref)
        return undefined;
    if (ref.startsWith('/uploads/'))
        return absoluteMediaUrl(ref);
    return ref;
}
function productPublicUrl(slug) {
    if (!slug || !exports.PUBLIC_CATALOG_URL)
        return undefined;
    return `${exports.PUBLIC_CATALOG_URL}/product/${slug}`;
}
//# sourceMappingURL=public-urls.js.map