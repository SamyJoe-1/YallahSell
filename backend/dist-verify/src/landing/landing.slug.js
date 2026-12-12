"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SlugError = exports.SLUG_MIN = exports.SLUG_MAX = void 0;
exports.slugify = slugify;
exports.assertSlug = assertSlug;
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,158}[a-z0-9])?$/;
exports.SLUG_MAX = 160;
exports.SLUG_MIN = 3;
const RESERVED = new Set([
    'api',
    'admin',
    'assets',
    'static',
    '_next',
    'favicon',
    'robots',
    'sitemap',
    'lp',
    'new',
    'edit',
    'preview',
    'null',
    'undefined',
]);
class SlugError extends Error {
}
exports.SlugError = SlugError;
function slugify(input) {
    return input
        .normalize('NFKD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, exports.SLUG_MAX)
        .replace(/-+$/g, '');
}
function assertSlug(raw) {
    const slug = raw.trim().toLowerCase();
    if (slug.length < exports.SLUG_MIN) {
        throw new SlugError(`The link must be at least ${exports.SLUG_MIN} characters long.`);
    }
    if (slug.length > exports.SLUG_MAX) {
        throw new SlugError(`The link is too long (${exports.SLUG_MAX} characters maximum).`);
    }
    if (!SLUG_RE.test(slug)) {
        throw new SlugError('The link may use only lowercase letters, numbers and hyphens, and must start and end with a letter or a number.');
    }
    if (slug.includes('--')) {
        throw new SlugError('The link cannot contain two hyphens in a row.');
    }
    if (RESERVED.has(slug)) {
        throw new SlugError('That link is reserved. Please choose another.');
    }
    return slug;
}
//# sourceMappingURL=landing.slug.js.map