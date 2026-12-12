"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.slugify = slugify;
exports.validateSlug = validateSlug;
const blog_constants_1 = require("./blog.constants");
function slugify(input) {
    return input
        .normalize('NFKD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[ً-ٰٟـ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9ء-ي٠-٩\s-]/g, ' ')
        .trim()
        .replace(/[\s_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 160)
        .replace(/-+$/g, '');
}
function validateSlug(raw) {
    const slug = slugify(raw);
    if (slug.length < 2)
        return { slug, error: 'Slug is too short' };
    if (blog_constants_1.RESERVED_SLUGS.has(slug))
        return { slug, error: `"${slug}" is reserved` };
    if (/^\d+$/.test(slug))
        return { slug, error: 'Slug cannot be only digits' };
    return { slug };
}
//# sourceMappingURL=blog.slug.js.map