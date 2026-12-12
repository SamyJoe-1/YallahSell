"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_ACCENT = exports.DEFAULT_BUTTON = exports.LayoutError = void 0;
exports.defaultLayout = defaultLayout;
exports.readLayout = readLayout;
exports.assertLayout = assertLayout;
const landing_store_models_1 = require("./landing.store.models");
class LayoutError extends Error {
}
exports.LayoutError = LayoutError;
exports.DEFAULT_BUTTON = '#2563ff';
exports.DEFAULT_ACCENT = '#ffb642';
const HEX = /^#[0-9a-fA-F]{6}$/;
const T = {
    ar: {
        announcement: 'الدفع عند الاستلام • توصيل سريع لكل المدن',
        shopNow: 'تسوق الآن',
        heroEyebrow: 'وصل حديثاً',
        best: 'الأكثر مبيعاً',
        bestSub: 'تصفح الأكثر مبيعاً',
        fresh: 'وصل حديثاً',
        freshSub: 'تصفح الجديد',
        cats: 'تصفح حسب الأقسام',
        more: 'استكشف المجموعة',
        features: [
            { icon: 'shield', title: 'منتجات أصلية', sub: 'جودة مضمونة' },
            { icon: 'truck', title: 'توصيل سريع', sub: 'لجميع المدن' },
            { icon: 'cash', title: 'الدفع عند الاستلام', sub: 'ادفع عند وصول طلبك' },
            { icon: 'chat', title: 'دعم فوري', sub: 'تواصل معنا عبر واتساب' },
        ],
    },
    en: {
        announcement: 'Cash on delivery • Fast delivery to every city',
        shopNow: 'Shop now',
        heroEyebrow: 'New in',
        best: 'Best sellers',
        bestSub: 'Browse best sellers',
        fresh: 'New arrivals',
        freshSub: 'Browse what is new',
        cats: 'Shop by category',
        more: 'Explore the collection',
        features: [
            { icon: 'shield', title: 'Original products', sub: 'Quality guaranteed' },
            { icon: 'truck', title: 'Fast delivery', sub: 'To every city' },
            { icon: 'cash', title: 'Cash on delivery', sub: 'Pay when it arrives' },
            { icon: 'chat', title: 'Live support', sub: 'Chat with us on WhatsApp' },
        ],
    },
};
function defaultLayout(ctx) {
    const t = T[ctx.locale] ?? T.ar;
    const all = `/s/${ctx.slug}/c/all`;
    const heroImage = ctx.bannerUrl;
    const sections = [
        { type: landing_store_models_1.StoreSectionType.best_sellers, title: t.best, subtitle: t.bestSub, limit: 6 },
    ];
    if (ctx.categories.length >= 2) {
        sections.push({ type: landing_store_models_1.StoreSectionType.categories, title: t.cats });
    }
    for (const c of ctx.categories.slice(0, 8)) {
        sections.push({
            type: landing_store_models_1.StoreSectionType.category_row,
            title: c.name,
            subtitle: t.more,
            categoryId: c.id,
            limit: 6,
        });
    }
    if (ctx.productCount > 6) {
        sections.push({ type: landing_store_models_1.StoreSectionType.new_arrivals, title: t.fresh, subtitle: t.freshSub, limit: 6 });
    }
    return {
        announcement: t.announcement,
        heroSlides: heroImage
            ? [
                {
                    image: heroImage,
                    eyebrow: t.heroEyebrow,
                    title: ctx.name,
                    subtitle: ctx.tagline,
                    cta: t.shopNow,
                    href: all,
                },
            ]
            : [],
        features: t.features.map((f) => ({ ...f })),
        sections,
        testimonials: [],
        socials: {},
        buttonColor: HEX.test(ctx.brandColor) ? ctx.brandColor : exports.DEFAULT_BUTTON,
        accentColor: exports.DEFAULT_ACCENT,
        generated: true,
    };
}
function readLayout(raw, ctx) {
    if (!raw || typeof raw !== 'object')
        return defaultLayout(ctx);
    const r = raw;
    const str = (v, n) => typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : null;
    const slides = (v) => Array.isArray(v)
        ? v
            .filter((s) => s && typeof s === 'object' && typeof s.image === 'string')
            .map((s) => {
            const o = s;
            return {
                image: String(o.image),
                eyebrow: str(o.eyebrow, 60),
                title: str(o.title, 120),
                subtitle: str(o.subtitle, 200),
                cta: str(o.cta, 40),
                href: str(o.href, 300),
            };
        })
        : [];
    const catIds = new Set(ctx.categories.map((c) => c.id));
    const types = new Set(Object.values(landing_store_models_1.StoreSectionType));
    const sections = Array.isArray(r.sections)
        ? r.sections
            .filter((s) => s && types.has(String(s.type)))
            .map((s) => ({
            type: s.type,
            title: str(s.title, 80),
            subtitle: str(s.subtitle, 200),
            categoryId: typeof s.categoryId === 'number' ? s.categoryId : null,
            limit: typeof s.limit === 'number' ? Math.min(24, Math.max(2, s.limit)) : null,
            banners: slides(s.banners),
            text: typeof s.text === 'string' && s.text.trim() ? s.text.trim().slice(0, 2000) : null,
            faq: Array.isArray(s.faq)
                ? s.faq
                    .filter((f) => f && typeof f.q === 'string' && typeof f.a === 'string')
                    .map((f) => ({ q: String(f.q).slice(0, 200), a: String(f.a).slice(0, 1000) }))
                : null,
            endsAt: typeof s.endsAt === 'string' && !Number.isNaN(Date.parse(s.endsAt)) ? s.endsAt : null,
            cta: str(s.cta, 40),
            href: str(s.href, 300),
        }))
            .filter((s) => s.type !== landing_store_models_1.StoreSectionType.category_row || (s.categoryId !== null && catIds.has(s.categoryId)))
        : [];
    const socialsRaw = (r.socials && typeof r.socials === 'object' ? r.socials : {});
    return {
        announcement: str(r.announcement, 120),
        heroSlides: slides(r.heroSlides),
        features: Array.isArray(r.features)
            ? r.features
                .filter((f) => f && typeof f.title === 'string')
                .map((f) => ({ icon: String(f.icon ?? 'shield'), title: String(f.title), sub: String(f.sub ?? '') }))
            : [],
        sections,
        testimonials: Array.isArray(r.testimonials)
            ? r.testimonials
                .filter((x) => x && typeof x.name === 'string' && typeof x.text === 'string')
                .map((x) => ({
                name: String(x.name),
                text: String(x.text),
                rating: Math.min(5, Math.max(1, Number(x.rating) || 5)),
            }))
            : [],
        socials: {
            instagram: str(socialsRaw.instagram, 200),
            tiktok: str(socialsRaw.tiktok, 200),
            snapchat: str(socialsRaw.snapchat, 200),
            x: str(socialsRaw.x, 200),
            facebook: str(socialsRaw.facebook, 200),
            youtube: str(socialsRaw.youtube, 200),
        },
        buttonColor: typeof r.buttonColor === 'string' && HEX.test(r.buttonColor) ? r.buttonColor : exports.DEFAULT_BUTTON,
        accentColor: typeof r.accentColor === 'string' && HEX.test(r.accentColor) ? r.accentColor : exports.DEFAULT_ACCENT,
        generated: false,
    };
}
function assertLayout(input, storeSlug, categoryIds) {
    const image = (v, what) => {
        const s = v.trim();
        if (!s.startsWith('/uploads/') && !/^https:\/\/[^\s"'<>]+$/.test(s)) {
            throw new LayoutError(`The ${what} must be an uploaded image.`);
        }
        return s;
    };
    const link = (v) => {
        const s = (v ?? '').trim();
        if (!s)
            return null;
        const inStore = s === `/s/${storeSlug}` || s.startsWith(`/s/${storeSlug}/`);
        if (!inStore && !/^https:\/\/[^\s"'<>]+$/.test(s)) {
            throw new LayoutError(`A link must point inside your store (/s/${storeSlug}/…) or be a full https:// address.`);
        }
        return s;
    };
    const clean = (v) => (v?.trim() ? v.trim() : null);
    const slide = (s, what) => ({
        image: image(s.image, what),
        eyebrow: clean(s.eyebrow),
        title: clean(s.title),
        subtitle: clean(s.subtitle),
        cta: clean(s.cta),
        href: link(s.href),
    });
    const social = (v) => {
        const s = (v ?? '').trim();
        if (!s)
            return null;
        if (!/^https:\/\/[^\s"'<>]+$/.test(s)) {
            throw new LayoutError('Social links must be full https:// addresses.');
        }
        return s;
    };
    const sections = input.sections.map((s) => {
        if (s.type === landing_store_models_1.StoreSectionType.category_row) {
            if (!s.categoryId || !categoryIds.has(s.categoryId)) {
                throw new LayoutError('A category row points at a category none of your live products are in.');
            }
        }
        if (s.type === landing_store_models_1.StoreSectionType.banner && (s.banners?.length ?? 0) < 1) {
            throw new LayoutError('A banner section needs an image.');
        }
        if (s.type === landing_store_models_1.StoreSectionType.double_banner && (s.banners?.length ?? 0) < 2) {
            throw new LayoutError('A double banner needs two images.');
        }
        const IMAGES = {
            [landing_store_models_1.StoreSectionType.banner]: [1, 1],
            [landing_store_models_1.StoreSectionType.double_banner]: [2, 2],
            [landing_store_models_1.StoreSectionType.triple_banner]: [3, 3],
            [landing_store_models_1.StoreSectionType.slider]: [1, 6],
            [landing_store_models_1.StoreSectionType.brands]: [1, 20],
            [landing_store_models_1.StoreSectionType.image_tiles]: [1, 12],
            [landing_store_models_1.StoreSectionType.story]: [1, 1],
        };
        const range = IMAGES[s.type];
        const n = s.banners?.length ?? 0;
        if (range && (n < range[0] || n > range[1])) {
            throw new LayoutError(range[0] === range[1]
                ? `This block needs exactly ${range[0]} image${range[0] > 1 ? 's' : ''}.`
                : `This block takes ${range[0]} to ${range[1]} images.`);
        }
        if (!range && n > 0)
            throw new LayoutError('This block does not take images.');
        if (s.type === landing_store_models_1.StoreSectionType.rich_text && !clean(s.text) && !clean(s.title)) {
            throw new LayoutError('A text block needs a title or some text.');
        }
        if (s.type === landing_store_models_1.StoreSectionType.faq && !(s.faq ?? []).some((f) => f.q.trim() && f.a.trim())) {
            throw new LayoutError('An FAQ block needs at least one question with an answer.');
        }
        if (s.type === landing_store_models_1.StoreSectionType.countdown && !s.endsAt) {
            throw new LayoutError('A countdown needs an end date.');
        }
        const withText = s.type === landing_store_models_1.StoreSectionType.story || s.type === landing_store_models_1.StoreSectionType.rich_text;
        return {
            type: s.type,
            title: clean(s.title),
            subtitle: clean(s.subtitle),
            categoryId: s.type === landing_store_models_1.StoreSectionType.category_row ? s.categoryId : null,
            limit: s.limit ?? null,
            banners: (s.banners ?? []).map((b) => slide(b, 'banner image')),
            text: withText ? clean(s.text) : null,
            faq: s.type === landing_store_models_1.StoreSectionType.faq
                ? (s.faq ?? []).filter((f) => f.q.trim() && f.a.trim()).map((f) => ({ q: f.q.trim(), a: f.a.trim() }))
                : null,
            endsAt: s.type === landing_store_models_1.StoreSectionType.countdown && s.endsAt ? new Date(s.endsAt).toISOString() : null,
            cta: s.type === landing_store_models_1.StoreSectionType.countdown ? clean(s.cta) : null,
            href: s.type === landing_store_models_1.StoreSectionType.countdown ? link(s.href) : null,
        };
    });
    return {
        announcement: clean(input.announcement),
        heroSlides: input.heroSlides.map((s) => slide(s, 'slide image')),
        features: input.features.map((f) => ({ icon: f.icon.trim(), title: f.title.trim(), sub: f.sub.trim() })),
        sections,
        testimonials: input.testimonials.map((x) => ({
            name: x.name.trim(),
            text: x.text.trim(),
            rating: x.rating,
        })),
        socials: {
            instagram: social(input.socials.instagram),
            tiktok: social(input.socials.tiktok),
            snapchat: social(input.socials.snapchat),
            x: social(input.socials.x),
            facebook: social(input.socials.facebook),
            youtube: social(input.socials.youtube),
        },
        buttonColor: input.buttonColor.toLowerCase(),
        accentColor: input.accentColor.toLowerCase(),
    };
}
//# sourceMappingURL=landing.store.layout.js.map