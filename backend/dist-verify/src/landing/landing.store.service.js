"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var LandingStoreService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.LandingStoreService = void 0;
exports.visibleInStore = visibleInStore;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const cache_service_1 = require("../cache/cache.service");
const activity_service_1 = require("../activity/activity.service");
const authz_service_1 = require("../authz/authz.service");
const storefront_publisher_service_1 = require("../cache-admin/storefront-publisher.service");
const app_exception_1 = require("../common/errors/app.exception");
const public_urls_1 = require("../common/public-urls");
const landing_service_1 = require("./landing.service");
const prisma_service_1 = require("../prisma/prisma.service");
const merchant_ref_1 = require("../common/merchant-ref");
const landing_offers_1 = require("./landing.offers");
const landing_content_1 = require("./landing.content");
const landing_pixels_1 = require("./landing.pixels");
const landing_store_themes_1 = require("./landing.store.themes");
const store_domain_host_1 = require("./store-domain.host");
const landing_models_1 = require("./landing.models");
const landing_store_layout_1 = require("./landing.store.layout");
const RESERVED = new Set([
    'admin', 'api', 'app', 'blog', 'dashboard', 'help', 'login', 'lp', 'shop',
    'store', 'stores', 'support', 'www', 'yallahsell', 'clickshare',
    'preview',
    'connect', 'origin', 'mail', 'smtp', 'cdn', 'static', 'assets', 'media', 'ns1', 'ns2',
]);
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,58})[a-z0-9]$/;
function visibleInStore(merchantId) {
    return {
        OR: [
            { market: 'wholesale' },
            { product: { availability: true } },
            { product: { ownerSellerId: merchantId } },
        ],
    };
}
let LandingStoreService = class LandingStoreService {
    static { LandingStoreService_1 = this; }
    db;
    cache;
    authz;
    activity;
    storefront;
    landing;
    auth;
    static logger = new common_1.Logger(LandingStoreService_1.name);
    static NS = 'lp';
    static TTL = 6 * 60 * 60;
    static MAX_PRODUCTS = 200;
    constructor(db, cache, authz, activity, storefront, landing, auth) {
        this.db = db;
        this.cache = cache;
        this.authz = authz;
        this.activity = activity;
        this.storefront = storefront;
        this.landing = landing;
        this.auth = auth;
    }
    async publicStore(slug) {
        const key = slug.trim().toLowerCase();
        if (!SLUG_RE.test(key))
            return null;
        const v = await this.cache.version(LandingStoreService_1.NS);
        return this.cache.getOrLoad(`cat:lp:v${v}:store:${key}`, LandingStoreService_1.TTL, () => this.compose(key));
    }
    async compose(slug) {
        const store = await this.db.merchantStore.findFirst({
            where: { slug, active: true },
            include: { domain: { select: { hostname: true, status: true } } },
        });
        if (!store)
            return null;
        return { ...(await this.composeFrom(store)), homeUrl: (0, store_domain_host_1.storeHomeUrl)(store.slug, store.domain) };
    }
    async preview(actorId, merchantId, storeId) {
        const owner = await this.scopeFor(actorId, merchantId);
        const row = await this.storeOf(owner, storeId);
        return this.composeFrom(row ?? {
            merchantId: owner,
            countryId: null,
            slug: 'store',
            name: '',
            mark: '',
            tagline: null,
            about: null,
            logoUrl: null,
            bannerUrl: null,
            brandColor: landing_store_layout_1.DEFAULT_BUTTON,
            theme: 'classic',
            locale: 'ar',
            whatsapp: null,
            layout: null,
            pixels: null,
            categoryPrefs: null,
        });
    }
    async composeFrom(store) {
        const locale = (store.locale === 'en' ? 'en' : 'ar');
        const catalog = await this.catalogFor(store.merchantId, store.countryId, locale, store.categoryPrefs);
        const products = catalog.products;
        const categories = catalog.categories.filter((c) => c.visible);
        return {
            landingMode: store.landingMode ?? false,
            slug: store.slug,
            name: store.name,
            mark: store.mark,
            tagline: store.tagline,
            about: store.about,
            logoUrl: store.logoUrl,
            bannerUrl: store.bannerUrl,
            brandColor: store.brandColor,
            theme: (0, landing_store_themes_1.readTheme)(store.theme),
            locale: store.locale,
            whatsapp: store.whatsapp,
            products,
            categories,
            pixels: (0, landing_pixels_1.readPixels)(store.pixels),
            layout: (0, landing_store_layout_1.readLayout)(store.layout, {
                slug: store.slug,
                name: store.name,
                tagline: store.tagline,
                bannerUrl: store.bannerUrl,
                locale,
                brandColor: store.brandColor,
                categories,
                productCount: products.length,
                productImages: products.flatMap((p) => (p.image ? [p.image.url] : [])),
            }),
        };
    }
    async catalogFor(merchantId, countryId, locale, prefsRaw = null) {
        const pages = await this.db.landingPage.findMany({
            where: {
                merchantId,
                ...(countryId ? { countryId } : {}),
                ...visibleInStore(merchantId),
                status: 'approved',
                deletedAt: null,
                storeVisible: true,
            },
            orderBy: [{ storeSort: 'asc' }, { createdAt: 'desc' }],
            take: LandingStoreService_1.MAX_PRODUCTS,
            select: {
                id: true,
                slug: true,
                title: true,
                badge: true,
                images: true,
                offers: true,
                freeShipping: true,
                ordersCount: true,
                createdAt: true,
                product: { select: { categoryId: true } },
                skus: { select: { skuId: true, price: true, compareAtPrice: true } },
                country: { select: { code: true, currencyCode: true, currencySymbol: true } },
            },
        });
        const skuIds = pages.flatMap((p) => p.skus.map((s) => s.skuId));
        const live = skuIds.length
            ? await this.db.productSku.findMany({
                where: { id: { in: skuIds }, active: true, deletedAt: null },
                select: {
                    id: true,
                    virtualStock: true,
                    onRequest: true,
                    skuList: { select: { code: true } },
                },
            })
            : [];
        const liveById = new Map(live.map((s) => [s.id.toString(), s]));
        const image = (img, title) => img
            ? {
                url: String(img.url ?? ''),
                alt: String(img.alt ?? title),
                width: Number(img.width) || 800,
                height: Number(img.height) || 800,
                blurDataURL: img.blurDataURL ?? null,
            }
            : null;
        const products = pages.flatMap((p) => {
            const sellable = p.skus.filter((s) => liveById.has(s.skuId.toString()));
            if (!sellable.length)
                return [];
            const cheapest = sellable.reduce((a, b) => (b.price.lessThan(a.price) ? b : a));
            const money = (d) => ({
                amount: d.toFixed(2),
                currencyCode: p.country.currencyCode,
                currencySymbol: p.country.currencySymbol ?? undefined,
            });
            const offers = (0, landing_offers_1.readOffers)(p.offers);
            const best = offers[offers.length - 1] ?? null;
            const images = Array.isArray(p.images) ? p.images : [];
            return [
                {
                    pageId: p.id,
                    slug: p.slug,
                    title: p.title,
                    badge: p.badge,
                    image: image(images[0], p.title),
                    hoverImage: image(images[1], p.title),
                    price: money(cheapest.price),
                    compareAtPrice: cheapest.compareAtPrice ? money(cheapest.compareAtPrice) : null,
                    inStock: sellable.some((s) => {
                        const l = liveById.get(s.skuId.toString());
                        return l.onRequest || l.virtualStock > 0;
                    }),
                    countryCode: (p.country.code ?? '').toUpperCase(),
                    offerQty: best?.qty ?? null,
                    offerTotal: best ? money(new generated_1.Prisma.Decimal(best.total)) : null,
                    offers,
                    freeShipping: p.freeShipping,
                    categoryId: p.product.categoryId ?? null,
                    skuCount: sellable.length,
                    defaultSkuCode: sellable.length === 1 ? liveById.get(sellable[0].skuId.toString()).skuList.code : null,
                    ordersCount: p.ordersCount,
                    createdAt: p.createdAt.toISOString(),
                },
            ];
        });
        const counts = new Map();
        for (const p of products) {
            if (p.categoryId)
                counts.set(p.categoryId, (counts.get(p.categoryId) ?? 0) + 1);
        }
        const cats = counts.size
            ? await this.db.category.findMany({
                where: { id: { in: [...counts.keys()] }, active: true, deletedAt: null },
                orderBy: { sortOrder: 'asc' },
                select: { id: true, slug: true, nameAr: true, nameEn: true, image: true },
            })
            : [];
        const categories = cats.map((c) => {
            const original = (locale === 'ar' ? c.nameAr : c.nameEn) || c.nameEn || c.nameAr;
            return {
                id: c.id,
                slug: c.slug,
                name: original,
                originalName: original,
                customName: null,
                image: (0, public_urls_1.absoluteMediaUrl)(c.image) ?? null,
                count: counts.get(c.id) ?? 0,
                visible: true,
            };
        });
        const prefs = Array.isArray(prefsRaw)
            ? prefsRaw.filter((p) => typeof p?.id === 'number')
            : [];
        if (prefs.length) {
            const rank = new Map(prefs.map((p, i) => [p.id, i]));
            const hidden = new Set(prefs.filter((p) => p.visible === false).map((p) => p.id));
            const custom = new Map(prefs
                .filter((p) => typeof p.name === 'string' && p.name.trim())
                .map((p) => [p.id, p.name.trim()]));
            categories.sort((a, b) => (rank.get(a.id) ?? 1e6) - (rank.get(b.id) ?? 1e6));
            for (const c of categories) {
                c.visible = !hidden.has(c.id);
                const own = custom.get(c.id);
                if (own) {
                    c.customName = own;
                    c.name = own;
                }
            }
        }
        return { products, categories };
    }
    async sitemap() {
        const v = await this.cache.version(LandingStoreService_1.NS);
        return this.cache.getOrLoad(`cat:lp:v${v}:sitemap`, LandingStoreService_1.TTL, async () => {
            const stores = await this.db.merchantStore.findMany({
                where: { active: true },
                select: { slug: true, merchantId: true, countryId: true, updatedAt: true },
                take: 5_000,
            });
            if (!stores.length)
                return [];
            const pages = await this.db.landingPage.findMany({
                where: {
                    merchantId: { in: stores.map((s) => s.merchantId) },
                    status: 'approved',
                    deletedAt: null,
                    storeVisible: true,
                },
                select: {
                    slug: true,
                    merchantId: true,
                    countryId: true,
                    market: true,
                    updatedAt: true,
                    product: { select: { availability: true, ownerSellerId: true, category: { select: { slug: true, active: true, deletedAt: true } } } },
                },
                take: 20_000,
            });
            const slugs = new Map(stores.map((s) => [`${s.merchantId}:${s.countryId ?? ''}`, s.slug]));
            const slugFor = (p) => slugs.get(`${p.merchantId}:${p.countryId}`) ?? slugs.get(`${p.merchantId}:`);
            const listed = pages.filter((p) => slugFor(p) &&
                (p.market === 'wholesale' || p.product.availability || p.product.ownerSellerId === p.merchantId));
            const catPaths = new Map();
            for (const p of listed) {
                const cat = p.product.category;
                const store = slugFor(p);
                if (store && cat && cat.active && !cat.deletedAt) {
                    catPaths.set(`/s/${store}/c/${cat.slug}`, p.updatedAt.toISOString());
                }
            }
            return [
                ...stores.flatMap((s) => [
                    { path: `/s/${s.slug}`, updatedAt: s.updatedAt.toISOString() },
                    { path: `/s/${s.slug}/c/all`, updatedAt: s.updatedAt.toISOString() },
                ]),
                ...[...catPaths].map(([path, updatedAt]) => ({ path, updatedAt })),
                ...listed.map((p) => ({
                    path: `/s/${slugFor(p)}/p/${p.slug}`,
                    updatedAt: p.updatedAt.toISOString(),
                })),
            ];
        });
    }
    async settings(actorId, merchantId, storeId) {
        const owner = await this.scopeFor(actorId, merchantId);
        const [store, all, countries] = await Promise.all([
            this.storeOf(owner, storeId),
            this.db.merchantStore.findMany({
                where: { merchantId: owner },
                orderBy: { id: 'asc' },
                select: { id: true, name: true, slug: true, countryId: true },
            }),
            this.db.country.findMany({
                where: { active: true, deletedAt: null },
                orderBy: { sortOrder: 'asc' },
                select: { id: true, nameEn: true, code: true },
            }),
        ]);
        const countryId = store?.countryId ?? null;
        const countryName = new Map(countries.map((c) => [c.id, c.nameEn]));
        const taken = new Set(all.map((x) => x.countryId));
        const [pages, catalog] = await Promise.all([
            this.db.landingPage.findMany({
                where: { merchantId: owner, deletedAt: null, ...(countryId ? { countryId } : {}) },
                orderBy: [{ storeSort: 'asc' }, { createdAt: 'desc' }],
                take: 500,
                select: {
                    id: true,
                    slug: true,
                    title: true,
                    status: true,
                    images: true,
                    storeVisible: true,
                    storeSort: true,
                    skus: { select: { price: true } },
                    country: { select: { code: true, currencyCode: true, currencySymbol: true } },
                },
            }),
            this.catalogFor(owner, countryId, store?.locale === 'en' ? 'en' : 'ar', store?.categoryPrefs ?? null),
        ]);
        const stats = await this.stats(owner, pages.map((p) => p.id));
        const locale = (store?.locale === 'en' ? 'en' : 'ar');
        return {
            id: store ? String(store.id) : null,
            countryId,
            stores: all.map((x) => ({
                id: String(x.id),
                name: x.name,
                slug: x.slug,
                countryName: x.countryId ? (countryName.get(x.countryId) ?? null) : null,
            })),
            freeCountries: countries.filter((c) => !taken.has(c.id)).map((c) => ({ id: c.id, name: c.nameEn, code: c.code.toUpperCase() })),
            slug: store?.slug ?? null,
            name: store?.name ?? null,
            mark: store?.mark ?? null,
            tagline: store?.tagline ?? null,
            about: store?.about ?? null,
            logoUrl: store?.logoUrl ?? null,
            bannerUrl: store?.bannerUrl ?? null,
            brandColor: store?.brandColor ?? landing_store_layout_1.DEFAULT_BUTTON,
            theme: (0, landing_store_themes_1.readTheme)(store?.theme),
            categories: catalog.categories,
            pixels: (0, landing_pixels_1.readPixels)((store?.pixels ?? [])),
            stats,
            layout: (0, landing_store_layout_1.readLayout)(store?.layout ?? null, {
                slug: store?.slug ?? 'store',
                name: store?.name ?? '',
                tagline: store?.tagline ?? null,
                bannerUrl: store?.bannerUrl ?? null,
                locale,
                brandColor: store?.brandColor ?? landing_store_layout_1.DEFAULT_BUTTON,
                categories: catalog.categories.filter((c) => c.visible),
                productCount: catalog.products.length,
                productImages: catalog.products.flatMap((p) => (p.image ? [p.image.url] : [])),
            }),
            locale: (store?.locale ?? 'ar'),
            whatsapp: store?.whatsapp ?? null,
            active: store?.active ?? true,
            trusted: store?.trusted ?? false,
            landingMode: store?.landingMode ?? true,
            allowedCountries: readCountries(store?.allowedCountries),
            exists: Boolean(store),
            publicUrl: store && store.active && public_urls_1.PUBLIC_CATALOG_URL
                ? (0, store_domain_host_1.storeHomeUrl)(store.slug, store.domain)
                : null,
            pages: pages.map((p) => {
                const min = p.skus.length
                    ? p.skus.reduce((a, b) => (b.price.lessThan(a.price) ? b : a)).price
                    : null;
                const img = Array.isArray(p.images)
                    ? p.images[0]?.url
                    : undefined;
                return {
                    id: p.id,
                    slug: p.slug,
                    title: p.title,
                    status: p.status,
                    thumbnail: (0, public_urls_1.absoluteMediaUrl)(img) ?? null,
                    priceFrom: min
                        ? {
                            amount: min.toFixed(2),
                            currencyCode: p.country.currencyCode,
                            currencySymbol: p.country.currencySymbol ?? undefined,
                        }
                        : null,
                    countryCode: (p.country.code ?? '').toUpperCase(),
                    storeVisible: p.storeVisible,
                    storeSort: p.storeSort,
                };
            }),
        };
    }
    async save(input, actorId) {
        const owner = await this.landing.ownerFor(actorId, input.merchantId);
        const slug = input.slug.trim().toLowerCase();
        if (!SLUG_RE.test(slug) || slug.includes('--')) {
            throw app_exception_1.AppException.validation('The store address can use lowercase letters, numbers and single dashes (3–60 characters).');
        }
        if (RESERVED.has(slug)) {
            throw app_exception_1.AppException.validation('That store address is reserved. Pick another.');
        }
        const current = await this.storeOf(owner, input.storeId);
        const countryId = current?.countryId ?? input.countryId;
        if (!countryId && !current)
            throw app_exception_1.AppException.validation('Choose the country this store sells in.');
        if (countryId && !current?.countryId) {
            const [country, other] = await Promise.all([
                this.db.country.findFirst({ where: { id: countryId, active: true, deletedAt: null }, select: { id: true } }),
                this.db.merchantStore.findFirst({ where: { merchantId: owner, countryId }, select: { id: true } }),
            ]);
            if (!country)
                throw app_exception_1.AppException.validation('That country is not available.');
            if (other)
                throw app_exception_1.AppException.conflict('You already have a store for that country.');
        }
        const clash = await this.db.merchantStore.findFirst({
            where: { slug, ...(current ? { NOT: { id: current.id } } : {}) },
            select: { id: true },
        });
        if (clash)
            throw app_exception_1.AppException.conflict('That store address is already taken.');
        let whatsapp;
        try {
            whatsapp = (0, landing_offers_1.normaliseWhatsapp)(input.whatsapp);
        }
        catch (e) {
            if (e instanceof landing_offers_1.OfferError)
                throw app_exception_1.AppException.validation(e.message);
            throw e;
        }
        const media = (v, what) => {
            const s = (v ?? '').trim();
            if (!s)
                return null;
            if (!s.startsWith('/uploads/') && !/^https:\/\/[^\s"'<>]+$/.test(s)) {
                throw app_exception_1.AppException.validation(`The ${what} must be an uploaded image.`);
            }
            return s;
        };
        const name = input.name.trim();
        let layout;
        if (input.resetLayout) {
            layout = null;
        }
        else if (input.layout) {
            const { categories } = await this.catalogFor(owner, countryId ?? null, input.locale === 'en' ? 'en' : 'ar');
            try {
                layout = (0, landing_store_layout_1.assertLayout)(input.layout, slug, new Set(categories.map((c) => c.id)));
            }
            catch (e) {
                if (e instanceof landing_store_layout_1.LayoutError)
                    throw app_exception_1.AppException.validation(e.message);
                throw e;
            }
        }
        let pixels;
        if (input.pixels) {
            try {
                pixels = (0, landing_pixels_1.assertPixels)(input.pixels);
            }
            catch (e) {
                if (e instanceof landing_pixels_1.PixelError)
                    throw app_exception_1.AppException.validation(e.message);
                throw e;
            }
        }
        const data = {
            slug,
            name,
            mark: input.mark?.trim() || (0, landing_content_1.markFrom)(name),
            tagline: input.tagline?.trim() || null,
            about: input.about?.trim() || null,
            logoUrl: media(input.logoUrl, 'logo'),
            bannerUrl: media(input.bannerUrl, 'banner'),
            brandColor: input.brandColor.toLowerCase(),
            ...(input.theme ? { theme: (0, landing_store_themes_1.readTheme)(input.theme) } : {}),
            locale: input.locale,
            whatsapp,
            ...(pixels === undefined ? {} : { pixels: pixels }),
            ...(input.landingMode === undefined ? {} : { landingMode: input.landingMode }),
            ...(layout === undefined
                ? {}
                : { layout: (layout ?? generated_1.Prisma.DbNull) }),
        };
        const seen = new Set();
        const order = input.pages.filter((p) => !seen.has(p.id) && seen.add(p.id));
        const mayPublish = await this.authz.hasAny(actorId, ['landing-pages.publish']);
        let savedId = current?.id;
        try {
            await this.db.$transaction(async (tx) => {
                const row = current
                    ? await tx.merchantStore.update({ where: { id: current.id }, data: { ...data, countryId } })
                    : await tx.merchantStore.create({
                        data: { merchantId: owner, countryId, ...data, active: mayPublish },
                    });
                savedId = row.id;
                for (let i = 0; i < order.length; i++) {
                    await tx.landingPage.updateMany({
                        where: { id: order[i].id, merchantId: owner, ...(countryId ? { countryId } : {}), deletedAt: null },
                        data: { storeVisible: order[i].visible, storeSort: i },
                    });
                }
            });
        }
        catch (e) {
            if (e instanceof generated_1.Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
                throw app_exception_1.AppException.conflict(String(JSON.stringify(e.meta)).includes('country')
                    ? 'You already have a store for that country.'
                    : 'That store address is already taken.');
            }
            throw e;
        }
        await this.afterWrite();
        this.activity.record({
            action: 'store.updated',
            entityType: 'store',
            entityId: owner.toString(),
            entityLabel: name,
            summary: `Saved store /s/${slug}`,
            actorId,
        });
        return this.settings(actorId, owner.toString(), String(savedId));
    }
    async access(store, landing) {
        const s = (store ?? '').trim().toLowerCase().replace(/^~/, '');
        const l = (landing ?? '').trim().toLowerCase();
        if (!s && !l)
            return { countries: [] };
        const v = await this.cache.version(LandingStoreService_1.NS);
        return this.cache.getOrLoad(`cat:lp:v${v}:access:${s ? 's:' + s : 'l:' + l}`, LandingStoreService_1.TTL, async () => {
            let merchantId = null;
            if (s) {
                const row = await this.db.merchantStore.findFirst({
                    where: { slug: s },
                    select: { allowedCountries: true },
                });
                return { countries: readCountries(row?.allowedCountries) };
            }
            const page = await this.db.landingPage.findFirst({
                where: { slug: l, deletedAt: null },
                select: { merchantId: true, countryId: true },
            });
            merchantId = page?.merchantId ?? null;
            if (!page || !merchantId)
                return { countries: [] };
            const row = await this.db.merchantStore.findFirst({
                where: { merchantId, OR: [{ countryId: page.countryId }, { countryId: null }] },
                select: { allowedCountries: true },
            });
            return { countries: readCountries(row?.allowedCountries) };
        });
    }
    async setProtection(input, actorId) {
        const owner = await this.landing.ownerFor(actorId, input.merchantId);
        const countries = [...new Set(input.allowedCountries.map((c) => c.toUpperCase()))].sort();
        const store = await this.storeOf(owner, input.storeId);
        const res = await this.db.merchantStore.updateMany({
            where: { id: store?.id ?? 0n, merchantId: owner },
            data: {
                landingMode: input.landingMode,
                allowedCountries: countries.length ? countries : generated_1.Prisma.DbNull,
            },
        });
        if (!res.count)
            throw app_exception_1.AppException.validation('Set up your store first.');
        await this.afterWrite();
        this.activity.record({
            action: 'store.updated',
            entityType: 'store',
            entityId: owner.toString(),
            entityLabel: owner.toString(),
            summary: `Store protection: landing mode ${input.landingMode ? 'on' : 'off'}, countries ${countries.join(',') || 'all'}`,
            actorId,
        });
        return this.settings(actorId, owner.toString(), String(store.id));
    }
    async list(args, actorId) {
        const needle = args.search?.trim();
        const where = {
            ...(args.active === undefined ? {} : { active: args.active }),
            ...(needle ? { OR: [{ name: { contains: needle } }, { slug: { contains: needle } }] } : {}),
        };
        const total = await this.db.merchantStore.count({ where });
        const totalPages = Math.max(1, Math.ceil(total / args.perPage));
        const page = Math.min(Math.max(1, args.page), totalPages);
        const stores = await this.db.merchantStore.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            skip: (page - 1) * args.perPage,
            take: args.perPage,
        });
        const ids = stores.map((s) => s.merchantId);
        const countries = new Map((await this.db.country.findMany({ select: { id: true, nameEn: true } })).map((c) => [c.id, c.nameEn]));
        const [counts, users, canViewPii] = await Promise.all([
            this.db.landingPage.groupBy({
                by: ['merchantId', 'countryId', 'status'],
                where: { merchantId: { in: ids }, deletedAt: null },
                _count: { _all: true },
            }),
            ids.length
                ? this.auth.user.findMany({ where: { id: { in: ids } }, select: { id: true, username: true } })
                : [],
            this.authz.hasAll(actorId, ['users.viewPii']),
        ]);
        const name = new Map(users.map((u) => [u.id.toString(), u.username]));
        const n = (m, country, st) => counts
            .filter((c) => c.merchantId === m && c.status === st && (!country || c.countryId === country))
            .reduce((sum, c) => sum + c._count._all, 0);
        const from = total === 0 ? 0 : (page - 1) * args.perPage + 1;
        return {
            rows: stores.map((s) => ({
                id: String(s.id),
                countryName: s.countryId ? (countries.get(s.countryId) ?? null) : null,
                merchantId: s.merchantId.toString(),
                merchantName: (0, merchant_ref_1.merchantRef)(s.merchantId, name.get(s.merchantId.toString()), canViewPii),
                slug: s.slug,
                name: s.name,
                logoUrl: s.logoUrl,
                brandColor: s.brandColor,
                active: s.active,
                trusted: s.trusted,
                publicUrl: s.active ? (0, store_domain_host_1.subdomainUrl)(s.slug) ?? (public_urls_1.PUBLIC_CATALOG_URL ? `${public_urls_1.PUBLIC_CATALOG_URL}/s/${s.slug}` : null) : null,
                livePages: n(s.merchantId, s.countryId, 'approved'),
                pendingPages: n(s.merchantId, s.countryId, 'pending'),
                createdAt: s.createdAt.toISOString(),
            })),
            pageInfo: {
                page,
                perPage: args.perPage,
                total,
                totalPages,
                from,
                to: total === 0 ? 0 : from + stores.length - 1,
                clamped: page !== args.page,
            },
        };
    }
    async setActive(merchantId, active, actorId, storeId) {
        let id;
        try {
            id = BigInt(merchantId);
        }
        catch {
            throw app_exception_1.AppException.validation('That merchant id is not valid.');
        }
        const res = await this.db.merchantStore.updateMany({
            where: { id: (await this.storeOf(id, storeId))?.id ?? 0n },
            data: { active },
        });
        if (!res.count)
            throw app_exception_1.AppException.notFound('That merchant has no store.');
        await this.afterWrite();
        this.activity.record({
            action: active ? 'store.enabled' : 'store.disabled',
            entityType: 'store',
            entityId: merchantId,
            entityLabel: merchantId,
            summary: `${active ? 'Enabled' : 'Disabled'} the store of merchant ${merchantId}`,
            actorId,
        });
        return true;
    }
    async deleteStore(actorId, merchantId, storeId) {
        const owner = await this.landing.ownerFor(actorId, merchantId);
        const store = await this.storeOf(owner, storeId);
        if (!store)
            throw app_exception_1.AppException.notFound('That merchant has no store.');
        await this.db.merchantStore.deleteMany({ where: { id: store.id } });
        await this.afterWrite();
        this.activity.record({
            action: 'store.deleted',
            entityType: 'store',
            entityId: String(owner),
            entityLabel: store.slug,
            summary: `Deleted store ${store.slug} of merchant ${owner}`,
            actorId,
        });
        return true;
    }
    async setTrusted(merchantId, trusted, actorId, storeId) {
        let id;
        try {
            id = BigInt(merchantId);
        }
        catch {
            throw app_exception_1.AppException.validation('That merchant id is not valid.');
        }
        const target = await this.storeOf(id, storeId);
        const res = await this.db.merchantStore.updateMany({
            where: { id: target?.id ?? 0n },
            data: { trusted },
        });
        if (!res.count)
            throw app_exception_1.AppException.notFound('That merchant has no store.');
        if (trusted) {
            const waiting = await this.db.landingPage.findMany({
                where: {
                    merchantId: id,
                    ...(target?.countryId ? { countryId: target.countryId } : {}),
                    deletedAt: null,
                    OR: [{ status: 'pending' }, { status: 'approved', draftJson: { not: generated_1.Prisma.DbNull } }],
                },
                select: { id: true },
                take: 500,
            });
            for (const w of waiting) {
                try {
                    await this.landing.review({ id: w.id, status: landing_models_1.LandingStatusGql.approved }, actorId);
                }
                catch (e) {
                    LandingStoreService_1.logger.warn(`auto-approve ${w.id} failed: ${String(e)}`);
                }
            }
        }
        await this.afterWrite();
        this.activity.record({
            action: trusted ? 'store.trusted' : 'store.untrusted',
            entityType: 'store',
            entityId: merchantId,
            entityLabel: merchantId,
            summary: `${trusted ? 'Granted full access to' : 'Required review for'} the store of merchant ${merchantId}`,
            actorId,
        });
        return true;
    }
    async storeOf(merchantId, storeId) {
        if (storeId === 'new')
            return null;
        const store = await this.db.merchantStore.findFirst({
            where: { merchantId, ...(storeId ? { id: BigInt(storeId) } : {}) },
            orderBy: { id: 'asc' },
            include: { domain: { select: { hostname: true, status: true } } },
        });
        if (!store && storeId)
            throw app_exception_1.AppException.notFound('That store does not exist.');
        return store;
    }
    async stats(owner, pageIds) {
        const since = new Date(Date.now() - 30 * 86_400_000);
        since.setUTCHours(0, 0, 0, 0);
        const [agg, perPage, openLeads, statusCounts] = await Promise.all([
            pageIds.length
                ? this.db.landingPageStat.aggregate({
                    where: { landingPageId: { in: pageIds }, day: { gte: since } },
                    _sum: { views: true, leads: true, orders: true },
                })
                : null,
            pageIds.length
                ? this.db.landingPageStat.groupBy({
                    by: ['landingPageId'],
                    where: { landingPageId: { in: pageIds }, day: { gte: since } },
                    _sum: { revenue: true },
                })
                : [],
            this.db.landingLead.count({ where: { merchantId: owner, status: 'open' } }),
            this.db.landingPage.groupBy({
                by: ['status'],
                where: { merchantId: owner, deletedAt: null },
                _count: { _all: true },
            }),
        ]);
        const pages = perPage.length
            ? await this.db.landingPage.findMany({
                where: { id: { in: perPage.map((p) => p.landingPageId) } },
                select: { id: true, country: { select: { currencyCode: true, currencySymbol: true } } },
            })
            : [];
        const cur = new Map(pages.map((p) => [p.id, p.country]));
        const byCur = new Map();
        for (const r of perPage) {
            const c = cur.get(r.landingPageId);
            if (!c)
                continue;
            const prev = byCur.get(c.currencyCode);
            byCur.set(c.currencyCode, {
                amount: (prev?.amount ?? new generated_1.Prisma.Decimal(0)).add(r._sum.revenue ?? 0),
                symbol: c.currencySymbol,
            });
        }
        const count = (st) => statusCounts.find((x) => x.status === st)?._count._all ?? 0;
        return {
            views30d: agg?._sum.views ?? 0,
            leads30d: agg?._sum.leads ?? 0,
            orders30d: agg?._sum.orders ?? 0,
            openLeads,
            revenue30d: [...byCur].map(([currencyCode, v]) => ({
                amount: v.amount.toFixed(2),
                currencyCode,
                currencySymbol: v.symbol ?? undefined,
            })),
            livePages: count('approved'),
            pendingPages: count('pending'),
        };
    }
    async setPages(input, actorId) {
        const owner = await this.landing.ownerFor(actorId, input.merchantId);
        const seen = new Set();
        const order = input.pages.filter((p) => !seen.has(p.id) && seen.add(p.id));
        const countryId = (await this.storeOf(owner, input.storeId))?.countryId;
        await this.db.$transaction(order.map((p, i) => this.db.landingPage.updateMany({
            where: { id: p.id, merchantId: owner, deletedAt: null, ...(countryId ? { countryId } : {}) },
            data: { storeVisible: p.visible, storeSort: i },
        })));
        await this.afterWrite();
        return true;
    }
    async setCategories(input, actorId) {
        const owner = await this.landing.ownerFor(actorId, input.merchantId);
        const res = await this.db.merchantStore.updateMany({
            where: { id: (await this.storeOf(owner, input.storeId))?.id ?? 0n, merchantId: owner },
            data: {
                categoryPrefs: input.categories.map((c) => {
                    const name = c.name?.replace(/\s+/g, ' ').trim();
                    return name ? { id: c.id, visible: c.visible, name } : { id: c.id, visible: c.visible };
                }),
            },
        });
        if (!res.count)
            throw app_exception_1.AppException.validation('Set up your store first.');
        await this.afterWrite();
        return true;
    }
    async scopeFor(actorId, requested) {
        if (!requested)
            return actorId;
        return this.landing.ownerFor(actorId, requested);
    }
    async afterWrite() {
        await this.cache.bumpVersion(LandingStoreService_1.NS);
        this.storefront.publish(['landing:page']);
    }
};
exports.LandingStoreService = LandingStoreService;
exports.LandingStoreService = LandingStoreService = LandingStoreService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        authz_service_1.AuthzService,
        activity_service_1.ActivityService,
        storefront_publisher_service_1.StorefrontPublisherService,
        landing_service_1.LandingService,
        prisma_service_1.PrismaService])
], LandingStoreService);
function readCountries(raw) {
    if (!Array.isArray(raw))
        return [];
    return raw.filter((c) => typeof c === 'string' && /^[A-Za-z]{2}$/.test(c)).map((c) => c.toUpperCase());
}
//# sourceMappingURL=landing.store.service.js.map