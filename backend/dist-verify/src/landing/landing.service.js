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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
var LandingService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.LandingService = void 0;
exports.landingStatsKey = landingStatsKey;
const merchant_scope_service_1 = require("../scope/merchant-scope.service");
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const sanitize_html_1 = __importDefault(require("sanitize-html"));
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const prisma_service_1 = require("../prisma/prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const cache_service_1 = require("../cache/cache.service");
const activity_service_1 = require("../activity/activity.service");
const authz_service_1 = require("../authz/authz.service");
const storefront_publisher_service_1 = require("../cache-admin/storefront-publisher.service");
const sell_rules_service_1 = require("../pricing/sell-rules.service");
const app_exception_1 = require("../common/errors/app.exception");
const merchant_ref_1 = require("../common/merchant-ref");
const public_urls_1 = require("../common/public-urls");
const catalog_models_1 = require("../catalog/catalog.models");
const catalog_product_service_1 = require("../catalog/catalog.product.service");
const landing_slug_1 = require("./landing.slug");
const landing_pixels_1 = require("./landing.pixels");
const landing_content_1 = require("./landing.content");
const image_size_1 = require("./image-size");
const landing_offers_1 = require("./landing.offers");
const landing_models_1 = require("./landing.models");
function landingStatsKey(owner) {
    return `cat:lpstats:u${owner}`;
}
function catalogLocale(l) {
    return l === 'ar' ? catalog_models_1.Locale.ar : catalog_models_1.Locale.en;
}
let LandingService = class LandingService {
    static { LandingService_1 = this; }
    db;
    auth;
    cache;
    activity;
    authz;
    storefront;
    sellRules;
    scope;
    static logger = new common_1.Logger(LandingService_1.name);
    static NS = 'lp';
    static TTL_OWNER = 86_400;
    static TTL_REF = 30 * 24 * 60 * 60;
    static DS_SUGGEST_MULT = 2;
    static ID_ATTEMPTS = 12;
    static PICKER_LIMIT = 60;
    static PICKER_PAGE = 12;
    static visibleTo(owner, market) {
        return market === landing_models_1.LandingMarket.dropshipping
            ? { AND: [{ OR: [{ availability: true }, { ownerSellerId: owner }] }] }
            : {};
    }
    constructor(db, auth, cache, activity, authz, storefront, sellRules, scope) {
        this.db = db;
        this.auth = auth;
        this.cache = cache;
        this.activity = activity;
        this.authz = authz;
        this.storefront = storefront;
        this.sellRules = sellRules;
        this.scope = scope;
    }
    async agencyIds(actorId) {
        const held = await this.authz.getEffectivePermissions(actorId);
        if (held.has('landing-pages.viewAll') || !held.has('landing-pages.viewAgency'))
            return null;
        const sc = await this.scope.resolve(actorId, { all: 'landing-pages.viewAll', agency: 'landing-pages.viewAgency', self: 'landing-pages.view' }, held);
        return sc.kind === 'agency' ? sc.ids : null;
    }
    async scopeFor(actorId, requestedUserId) {
        const isStaff = await this.authz.hasAny(actorId, ['landing-pages.viewAll']);
        if (!isStaff) {
            if (requestedUserId && /^\d+$/.test(requestedUserId)) {
                const ag = await this.agencyIds(actorId);
                if (ag) {
                    const want = BigInt(requestedUserId);
                    if (!ag.some((i) => i === want)) {
                        throw app_exception_1.AppException.notFound('That merchant no longer exists.');
                    }
                    return want;
                }
            }
            return actorId;
        }
        if (requestedUserId) {
            try {
                return BigInt(requestedUserId);
            }
            catch {
                throw app_exception_1.AppException.validation('That merchant id is not valid.');
            }
        }
        return null;
    }
    async ownerFor(actorId, requested) {
        const isStaff = await this.authz.hasAny(actorId, ['landing-pages.viewAll']);
        if (!isStaff) {
            if (requested && /^\d+$/.test(requested)) {
                const ag = await this.agencyIds(actorId);
                if (ag) {
                    const want = BigInt(requested);
                    if (!ag.some((i) => i === want)) {
                        throw app_exception_1.AppException.notFound('That merchant no longer exists.');
                    }
                    return want;
                }
            }
            return actorId;
        }
        if (!requested) {
            throw app_exception_1.AppException.validation('Choose the merchant this page belongs to.');
        }
        let id;
        try {
            id = BigInt(requested);
        }
        catch {
            throw app_exception_1.AppException.validation('That merchant id is not valid.');
        }
        const exists = await this.auth.user.findUnique({
            where: { id },
            select: { id: true },
        });
        if (!exists)
            throw app_exception_1.AppException.validation('That merchant does not exist.');
        return id;
    }
    async list(args, actorId) {
        const owner = await this.scopeFor(actorId, args.userId);
        if (owner === actorId && !args.userId) {
            const ag = await this.agencyIds(actorId);
            if (ag) {
                const list = await this.listFromDb(args, ag, await this.authz.hasAll(actorId, ['users.viewPii']));
                list.rows = await this.withStats(list.rows, list.rows.map((r) => r.id), null);
                return list;
            }
        }
        if (owner !== null && !args.userId) {
            const all = await this.byOwner(owner);
            const paged = this.paginate(this.filterInMemory(all, args), args);
            paged.rows = await this.withStats(paged.rows, all.map((r) => r.id), landingStatsKey(owner));
            return paged;
        }
        const list = await this.listFromDb(args, owner, await this.authz.hasAll(actorId, ['users.viewPii']));
        list.rows = await this.withStats(list.rows, list.rows.map((r) => r.id), null);
        return list;
    }
    async withStats(rows, ids, cacheKey) {
        if (!rows.length || !ids.length)
            return rows;
        const load = async () => {
            const since = new Date(Date.now() - 30 * 86_400_000);
            since.setUTCHours(0, 0, 0, 0);
            const [stats, leads] = await Promise.all([
                this.db.landingPageStat.groupBy({
                    by: ['landingPageId'],
                    where: { landingPageId: { in: ids }, day: { gte: since } },
                    _sum: { views: true, leads: true, orders: true, revenue: true },
                }),
                this.db.landingLead.groupBy({
                    by: ['landingPageId'],
                    where: { landingPageId: { in: ids }, status: 'open' },
                    _count: { _all: true },
                }),
            ]);
            const out = {};
            for (const id of ids)
                out[id] = [0, 0, 0, '0.00', 0];
            for (const s of stats) {
                out[s.landingPageId] = [
                    s._sum.views ?? 0,
                    s._sum.leads ?? 0,
                    s._sum.orders ?? 0,
                    (s._sum.revenue ?? new generated_1.Prisma.Decimal(0)).toFixed(2),
                    0,
                ];
            }
            for (const l of leads)
                out[l.landingPageId][4] = l._count._all;
            return out;
        };
        const map = cacheKey
            ? await this.cache.getOrLoad(cacheKey, 60, load)
            : await load();
        return rows.map((r) => {
            const s = map[r.id] ?? [0, 0, 0, '0.00', 0];
            return {
                ...r,
                views30d: s[0],
                leads30d: s[1],
                orders30d: s[2],
                revenue30d: s[3],
                openLeads: s[4],
            };
        });
    }
    async byOwner(merchantId) {
        const v = await this.cache.version(LandingService_1.NS);
        return this.cache.getOrLoad(`cat:lp:v${v}:user:${merchantId}`, LandingService_1.TTL_OWNER, async () => {
            const rows = await this.db.landingPage.findMany({
                where: { merchantId, deletedAt: null },
                orderBy: { createdAt: 'desc' },
                include: this.rowInclude(),
            });
            return this.mapRows(rows, false);
        });
    }
    filterInMemory(rows, args) {
        const needle = args.search?.trim().toLowerCase();
        return rows.filter((r) => (!args.status || r.status === args.status) &&
            (!args.market || r.market === args.market) &&
            (!args.template || r.template === args.template) &&
            (!args.countryId || r.countryId === args.countryId) &&
            (!needle ||
                r.title.toLowerCase().includes(needle) ||
                r.slug.includes(needle) ||
                r.productTitle.toLowerCase().includes(needle)));
    }
    paginate(rows, args) {
        const perPage = args.perPage;
        const total = rows.length;
        const totalPages = Math.max(1, Math.ceil(total / perPage));
        const page = Math.min(Math.max(1, args.page), totalPages);
        const slice = rows.slice((page - 1) * perPage, page * perPage);
        const from = total === 0 ? 0 : (page - 1) * perPage + 1;
        return {
            rows: slice,
            pageInfo: {
                page,
                perPage,
                total,
                totalPages,
                from,
                to: total === 0 ? 0 : from + slice.length - 1,
                clamped: page !== args.page,
            },
        };
    }
    async listFromDb(args, owner, canViewPii) {
        const needle = args.search?.trim();
        const where = {
            deletedAt: null,
            ...(owner !== null
                ? { merchantId: Array.isArray(owner) ? { in: owner } : owner }
                : {}),
            ...(args.status ? { status: args.status } : {}),
            ...(args.market ? { market: args.market } : {}),
            ...(args.template ? { template: args.template } : {}),
            ...(args.countryId ? { countryId: args.countryId } : {}),
            ...(needle
                ? {
                    OR: [
                        { title: { contains: needle } },
                        { slug: { contains: needle } },
                        { product: { titleEn: { contains: needle } } },
                        { product: { titleAr: { contains: needle } } },
                    ],
                }
                : {}),
        };
        const total = await this.db.landingPage.count({ where });
        const totalPages = Math.max(1, Math.ceil(total / args.perPage));
        const page = Math.min(Math.max(1, args.page), totalPages);
        const rows = await this.db.landingPage.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            skip: (page - 1) * args.perPage,
            take: args.perPage,
            include: this.rowInclude(),
        });
        const from = total === 0 ? 0 : (page - 1) * args.perPage + 1;
        return {
            rows: await this.mapRows(rows, true, canViewPii),
            pageInfo: {
                page,
                perPage: args.perPage,
                total,
                totalPages,
                from,
                to: total === 0 ? 0 : from + rows.length - 1,
                clamped: page !== args.page,
            },
        };
    }
    rowInclude() {
        return {
            product: { select: { titleEn: true, titleAr: true, thumbnail: true } },
            country: {
                select: {
                    nameEn: true,
                    code: true,
                    flagSvg: true,
                    currencyCode: true,
                    currencySymbol: true,
                },
            },
            skus: { select: { price: true } },
        };
    }
    async mapRows(rows, withMerchant, canViewPii = false) {
        let nameById = new Map();
        if (withMerchant) {
            const ids = [...new Set(rows.map((r) => r.merchantId))];
            const users = ids.length
                ? await this.auth.user.findMany({
                    where: { id: { in: ids } },
                    select: { id: true, username: true },
                })
                : [];
            nameById = new Map(users.map((u) => [u.id.toString(), u.username]));
        }
        return rows.map((r) => this.mapRow(r, withMerchant ? nameById : null, canViewPii));
    }
    mapRow(r, nameById, canViewPii = false) {
        const prices = (r.skus ?? []).map((s) => s.price);
        const min = prices.length
            ? prices.reduce((a, b) => (a.lessThan(b) ? a : b))
            : null;
        return {
            id: r.id,
            slug: r.slug,
            title: r.title,
            status: r.status,
            template: r.template,
            locale: r.locale,
            market: r.market,
            productId: r.productId,
            productTitle: (r.product?.titleEn || r.product?.titleAr) ?? '',
            productThumbnail: (0, public_urls_1.absoluteMediaUrl)(r.product?.thumbnail) ?? null,
            countryId: r.countryId,
            countryName: r.country?.nameEn ?? '',
            countryCode: (r.country?.code ?? '').toUpperCase(),
            flagSvg: r.country?.flagSvg ?? null,
            merchantId: nameById ? String(r.merchantId) : null,
            merchantName: nameById
                ? (0, merchant_ref_1.merchantRef)(r.merchantId, nameById.get(String(r.merchantId)), canViewPii)
                : null,
            priceFrom: min
                ? {
                    amount: min.toFixed(2),
                    currencyCode: r.country?.currencyCode ?? '',
                    currencySymbol: r.country?.currencySymbol ?? undefined,
                }
                : null,
            ordersCount: r.ordersCount,
            lastOrderAt: r.lastOrderAt ? r.lastOrderAt.toISOString() : null,
            publishedAt: r.publishedAt ? r.publishedAt.toISOString() : null,
            rejectionReason: r.rejectionReason ?? null,
            publicUrl: r.status === 'approved' && public_urls_1.PUBLIC_CATALOG_URL
                ? `${public_urls_1.PUBLIC_CATALOG_URL}/lp/${r.slug}`
                : null,
            hasDraftPending: r.draftJson != null,
            draftRejectionReason: r.draftRejectionReason ?? null,
            createdAt: r.createdAt.toISOString(),
            updatedAt: r.updatedAt.toISOString(),
            views30d: 0,
            leads30d: 0,
            orders30d: 0,
            revenue30d: '0.00',
            openLeads: 0,
            storeVisible: r.storeVisible ?? true,
        };
    }
    async detail(id, actorId) {
        const row = await this.db.landingPage.findFirst({
            where: { id, deletedAt: null },
            include: {
                ...this.rowInclude(),
                skus: true,
                product: {
                    select: {
                        titleEn: true,
                        titleAr: true,
                        thumbnail: true,
                        varieties: true,
                    },
                },
            },
        });
        if (!row)
            throw app_exception_1.AppException.notFound('That landing page no longer exists.');
        await this.assertOwner(row.merchantId, actorId);
        const owner = await this.auth.user.findUnique({
            where: { id: row.merchantId },
            select: { username: true },
        });
        const draft = row.draftJson;
        const draftSkus = row.draftSkusJson;
        const priceMap = draft
            ? new Map((draftSkus ?? []).map((s) => [
                s.skuId,
                {
                    price: new generated_1.Prisma.Decimal(s.price),
                    compareAtPrice: s.compareAtPrice
                        ? new generated_1.Prisma.Decimal(s.compareAtPrice)
                        : null,
                    imageIndex: s.imageIndex,
                },
            ]))
            : new Map(row.skus.map((s) => [
                s.skuId.toString(),
                {
                    price: s.price,
                    compareAtPrice: s.compareAtPrice,
                    imageIndex: s.imageIndex,
                },
            ]));
        const [skus, varieties] = await Promise.all([
            this.editorSkus(row.productId, row.countryId, row.merchantKey, row.locale, priceMap),
            Promise.resolve((0, catalog_product_service_1.parseVarieties)(row.product.varieties, catalogLocale(row.locale), LandingService_1.logger)),
        ]);
        return {
            row: this.mapRow(row, new Map([[row.merchantId.toString(), owner?.username ?? null]]), await this.authz.hasAll(actorId, ['users.viewPii'])),
            draftSlug: draft && draft.slug !== row.slug ? draft.slug : null,
            theme: (draft?.theme ?? row.theme),
            badge: draft ? draft.badge : row.badge,
            merchantName: draft?.merchantName ?? row.merchantName,
            merchantMark: draft?.merchantMark ?? row.merchantMark,
            images: (draft?.images ?? row.images),
            trust: (draft?.trust ?? row.trust),
            payments: (draft?.payments ?? row.payments),
            details: (draft?.details ?? row.details),
            reviews: (draft ? draft.reviews : row.reviews) ?? null,
            editorial: (draft ? draft.editorial : row.editorial) ?? null,
            flags: (draft?.flags ?? row.flags),
            copy: (draft ? draft.copyOverrides : row.copyOverrides) ?? null,
            footerHtml: draft?.footerHtml ?? row.footerHtml,
            offerEndsAt: draft
                ? draft.offerEndsAt
                : row.offerEndsAt
                    ? row.offerEndsAt.toISOString()
                    : null,
            freeShipping: draft?.freeShipping ?? row.freeShipping,
            pixels: (0, landing_pixels_1.readPixels)((draft?.pixels ?? row.pixels)),
            feeProfileId: draft ? draft.feeProfileId : row.feeProfileId,
            currencyCode: row
                .country.currencyCode,
            currencySymbol: row.country
                .currencySymbol ?? null,
            skus,
            varieties,
            offers: draft ? (draft.offers ?? []) : (0, landing_offers_1.readOffers)(row.offers),
            whatsapp: draft ? (draft.whatsapp ?? null) : row.whatsapp,
            thankYouMessage: draft ? (draft.thankYouMessage ?? null) : row.thankYouMessage,
        };
    }
    async assertOwner(rowOwner, actorId) {
        if (rowOwner === actorId)
            return;
        if (await this.authz.hasAny(actorId, ['landing-pages.viewAll']))
            return;
        const ag = await this.agencyIds(actorId);
        if (ag?.some((i) => i === rowOwner))
            return;
        throw app_exception_1.AppException.notFound('That landing page no longer exists.');
    }
    async productSearch(args, actorId) {
        const owner = await this.ownerFor(actorId, args.merchantId);
        const merchantKey = args.market === landing_models_1.LandingMarket.dropshipping ? 0n : owner;
        const needle = args.search?.trim();
        const skuWhere = {
            deletedAt: null,
            active: true,
            merchantKey,
            saleType: args.market === landing_models_1.LandingMarket.dropshipping
                ? 'dropshipping'
                : 'wholesale',
            ...(args.countryId ? { countryId: args.countryId } : {}),
        };
        const size = args.page
            ? LandingService_1.PICKER_PAGE
            : LandingService_1.PICKER_LIMIT;
        const rows = await this.db.product.findMany({
            where: {
                ...LandingService_1.visibleTo(owner, args.market),
                deletedAt: null,
                status: 'accepted_admin',
                ...(args.categoryId ? { categoryId: args.categoryId } : {}),
                ...(args.market === landing_models_1.LandingMarket.dropshipping
                    ? { isDropshipping: true }
                    : { isWholesale: true }),
                ...(needle
                    ? {
                        OR: [
                            { titleEn: { contains: needle } },
                            { titleAr: { contains: needle } },
                            { descriptionEn: { contains: needle } },
                            { descriptionAr: { contains: needle } },
                            { product_skus: { some: { ...skuWhere, skuList: { code: { contains: needle } } } } },
                        ],
                    }
                    : {}),
                product_skus: { some: skuWhere },
            },
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            skip: ((args.page ?? 1) - 1) * size,
            take: size + 1,
            select: {
                id: true,
                slug: true,
                titleEn: true,
                titleAr: true,
                thumbnail: true,
                badge: true,
                showPrice: true,
                product_skus: {
                    where: skuWhere,
                    select: {
                        countryId: true,
                        traderPrice: true,
                        virtualStock: true,
                        onRequest: true,
                        showPrice: true,
                    },
                },
            },
        });
        const hasMore = rows.length > size;
        const products = rows.slice(0, size);
        const [fees, rules, countries] = await Promise.all([
            this.countryFees(),
            this.sellRules.all(),
            this.countryIndex(),
        ]);
        const cards = [];
        for (const p of products) {
            const byCountry = new Map();
            for (const s of p.product_skus) {
                const list = byCountry.get(s.countryId) ?? [];
                list.push(s);
                byCountry.set(s.countryId, list);
            }
            for (const [countryId, skus] of byCountry) {
                const country = countries.get(countryId);
                if (!country)
                    continue;
                const cheapest = skus.reduce((min, s) => s.traderPrice && (!min || s.traderPrice.lessThan(min))
                    ? s.traderPrice
                    : min, null);
                const inStock = skus.some((s) => !s.onRequest && s.virtualStock > 0);
                const hidden = skus.some((s) => s.showPrice === false) || p.showPrice === false;
                const money = (d) => ({
                    amount: d.toFixed(2),
                    currencyCode: country.currencyCode,
                    currencySymbol: country.currencySymbol ?? undefined,
                });
                let traderPrice = null;
                let suggested = null;
                let commission = null;
                if (cheapest && !hidden) {
                    traderPrice = money(cheapest);
                    const fee = fees.get(countryId);
                    const landed = fee ? cheapest.add(fee.total) : cheapest;
                    const auto = sell_rules_service_1.SellRulesService.derive(rules[countryId], cheapest)
                        .autoFill;
                    const band = fee
                        ? landed.times(fee.minBp).dividedBy(10000).toDecimalPlaces(2)
                        : null;
                    const suggestedDec = args.market === landing_models_1.LandingMarket.dropshipping && fee
                        ? landed.times(LandingService_1.DS_SUGGEST_MULT)
                        : (auto ?? band);
                    if (suggestedDec) {
                        suggested = money(suggestedDec);
                        if (args.market === landing_models_1.LandingMarket.dropshipping) {
                            const keep = suggestedDec.minus(landed);
                            if (keep.greaterThan(0)) {
                                commission = money(keep);
                            }
                            else {
                                LandingService_1.logger.warn(`Suggested price is at or below cost to door for product ${p.id} in country ${countryId}`);
                            }
                        }
                    }
                }
                cards.push({
                    id: p.id,
                    slug: p.slug,
                    title: p.titleEn || p.titleAr,
                    thumbnail: (0, public_urls_1.absoluteMediaUrl)(p.thumbnail) ?? null,
                    badge: p.badge ?? null,
                    countryId,
                    countryCode: country.code.toUpperCase(),
                    countryName: country.nameEn,
                    flagSvg: country.flagSvg,
                    skuCount: skus.length,
                    inStock,
                    traderPrice,
                    suggestedPrice: suggested,
                    commission,
                    priceOnRequest: hidden,
                    hasMore,
                });
            }
        }
        return args.page ? cards : cards.slice(0, LandingService_1.PICKER_LIMIT);
    }
    async seed(args, actorId) {
        const owner = await this.ownerFor(actorId, args.merchantId);
        const merchantKey = args.market === landing_models_1.LandingMarket.dropshipping ? 0n : owner;
        const locale = args.locale;
        const product = await this.db.product.findFirst({
            where: {
                id: args.productId,
                deletedAt: null,
                status: 'accepted_admin',
                ...LandingService_1.visibleTo(owner, args.market),
            },
            select: {
                id: true,
                slug: true,
                titleAr: true,
                titleEn: true,
                descriptionAr: true,
                descriptionEn: true,
                details: true,
                varieties: true,
                thumbnail: true,
                images: true,
                badge: true,
            },
        });
        if (!product) {
            throw app_exception_1.AppException.validation('That product is not available to sell.');
        }
        const countries = await this.offeredCountries(args.productId, merchantKey, args.market);
        if (!countries.length) {
            throw app_exception_1.AppException.validation('This product has no sellable stock in any country you can sell into.');
        }
        const country = countries.find((c) => c.id === args.countryId) ?? countries[0];
        const [profile, lane, skus] = await Promise.all([
            this.auth.user.findUnique({
                where: { id: owner },
                select: { username: true },
            }),
            this.laneFor(args.productId, country.id),
            this.editorSkus(args.productId, country.id, merchantKey, locale, null),
        ]);
        const merchantName = (profile?.username ?? '').trim() || 'Store';
        const freeShipping = true;
        const title = locale === 'ar' ? product.titleAr : product.titleEn;
        const description = locale === 'ar' ? product.descriptionAr : product.descriptionEn;
        const images = await this.measureImages((0, catalog_product_service_1.parseImages)(product.images, product.thumbnail).map((url) => ({
            url,
            alt: title,
        })), false);
        return {
            slug: (0, landing_slug_1.slugify)(title) || product.slug,
            title,
            badge: product.badge ?? null,
            merchantName,
            merchantMark: (0, landing_content_1.markFrom)(merchantName),
            theme: landing_content_1.DEFAULT_THEME,
            images,
            trust: (0, landing_content_1.defaultTrust)(locale, lane, freeShipping),
            payments: (0, landing_content_1.defaultPayments)(locale),
            details: (0, landing_content_1.defaultDetails)(locale, description, (0, catalog_product_service_1.parseSpecs)(product.details, catalogLocale(locale), LandingService_1.logger)),
            editorial: null,
            flags: (0, landing_content_1.defaultFlags)(args.template),
            footerHtml: '',
            freeShipping,
            currencyCode: country.currencyCode,
            currencySymbol: country.currencySymbol,
            feeProfileId: null,
            skus,
            varieties: (0, catalog_product_service_1.parseVarieties)(product.varieties, catalogLocale(locale), LandingService_1.logger),
            countries: countries.map((c) => ({
                id: c.id,
                name: c.nameEn,
                code: c.code.toUpperCase(),
                flagSvg: c.flagSvg,
                currencyCode: c.currencyCode,
            })),
        };
    }
    async editorSkus(productId, countryId, merchantKey, locale, existing) {
        const rows = await this.db.productSku.findMany({
            where: {
                productId,
                countryId,
                merchantKey,
                active: true,
                deletedAt: null,
            },
            orderBy: { id: 'asc' },
            select: {
                id: true,
                skuList: { select: { code: true } },
                varietyKey: true,
                traderPrice: true,
                virtualStock: true,
                onRequest: true,
            },
        });
        const [fees, rules] = await Promise.all([
            this.countryFees(),
            this.sellRules.all(),
        ]);
        const fee = fees.get(countryId);
        const isDropshipPool = merchantKey === 0n;
        return rows.map((s) => {
            const saved = existing?.get(s.id.toString());
            const trader = s.traderPrice;
            const dsFloor = isDropshipPool && trader && fee ? trader.add(fee.total) : null;
            const bounds = dsFloor
                ? {
                    floor: dsFloor,
                    autoFill: dsFloor.times(LandingService_1.DS_SUGGEST_MULT),
                }
                : trader
                    ? sell_rules_service_1.SellRulesService.derive(rules[countryId], trader)
                    : { floor: null, autoFill: null };
            const landed = trader && fee ? trader.add(fee.total) : trader;
            const bandMin = landed && fee
                ? landed.times(fee.minBp).dividedBy(10000).toDecimalPlaces(2)
                : null;
            const bandMax = landed && fee
                ? landed.times(fee.maxBp).dividedBy(10000).toDecimalPlaces(2)
                : null;
            const start = saved?.price ?? bounds.autoFill ?? bandMin ?? null;
            return {
                skuId: s.id.toString(),
                code: s.skuList.code,
                varietyKey: s.varietyKey,
                varietyLabel: (0, catalog_product_service_1.parseVarietyKey)(s.varietyKey)
                    .map((sel) => sel.value)
                    .join(' · '),
                price: start ? start.toFixed(2) : '',
                compareAtPrice: saved?.compareAtPrice
                    ? saved.compareAtPrice.toFixed(2)
                    : null,
                imageIndex: saved?.imageIndex ?? null,
                stock: s.onRequest ? 0 : s.virtualStock,
                inStock: !s.onRequest && s.virtualStock > 0,
                suggestedMin: bounds.autoFill
                    ? bounds.autoFill.toFixed(2)
                    : (bandMin?.toFixed(2) ?? null),
                suggestedMax: bandMax ? bandMax.toFixed(2) : null,
                floor: bounds.floor ? bounds.floor.toFixed(2) : null,
            };
        });
    }
    async pickerFilters() {
        return this.cache.getOrLoad('cat:lp:picker-filters', LandingService_1.TTL_REF, async () => {
            const [countries, categories] = await Promise.all([
                this.db.country.findMany({
                    where: { active: true, deletedAt: null },
                    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                    select: { id: true, nameEn: true, nameAr: true },
                }),
                this.db.category.findMany({
                    where: { active: true, deletedAt: null },
                    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                    select: { id: true, nameEn: true, nameAr: true },
                }),
            ]);
            const pick = (r) => ({
                id: r.id,
                name: r.nameEn || r.nameAr,
            });
            return { countries: countries.map(pick), categories: categories.map(pick) };
        });
    }
    async countryFees() {
        const raw = await this.cache.getOrLoad('cat:lp:fees', LandingService_1.TTL_REF, async () => {
            const rows = await this.db.countryFee.findMany({
                where: { deletedAt: null },
                select: {
                    countryId: true,
                    deliveryFee: true,
                    callcenterFee: true,
                    markupMinBp: true,
                    markupMaxBp: true,
                },
            });
            return rows.map((r) => ({
                countryId: r.countryId,
                total: r.deliveryFee.add(r.callcenterFee).toFixed(2),
                minBp: r.markupMinBp,
                maxBp: r.markupMaxBp,
            }));
        });
        return new Map(raw.map((r) => [
            r.countryId,
            {
                total: new generated_1.Prisma.Decimal(r.total),
                minBp: r.minBp,
                maxBp: r.maxBp,
            },
        ]));
    }
    async countryIndex() {
        const rows = await this.cache.getOrLoad('cat:lp:countries', LandingService_1.TTL_REF, () => this.db.country.findMany({
            where: { deletedAt: null },
            select: {
                id: true,
                code: true,
                nameEn: true,
                flagSvg: true,
                currencyCode: true,
                currencySymbol: true,
            },
        }));
        return new Map(rows.map((c) => [c.id, c]));
    }
    async laneFor(productId, countryId) {
        const offer = await this.db.productCountryOffer.findFirst({
            where: { productId, countryId, deletedAt: null },
            select: { shipsFromCountryId: true },
        });
        if (!offer)
            return { dispatchDays: null, deliveryDays: null };
        const lane = await this.db.shippingLane.findFirst({
            where: {
                fromCountryId: offer.shipsFromCountryId,
                toCountryId: countryId,
                active: true,
                deletedAt: null,
            },
            select: {
                dispatchMinDays: true,
                dispatchMaxDays: true,
                deliveryMinDays: true,
                deliveryMaxDays: true,
            },
        });
        if (!lane)
            return { dispatchDays: null, deliveryDays: null };
        const range = (min, max) => min === max ? String(max) : `${min}–${max}`;
        return {
            dispatchDays: range(lane.dispatchMinDays, lane.dispatchMaxDays),
            deliveryDays: range(lane.deliveryMinDays, lane.deliveryMaxDays),
        };
    }
    async offeredCountries(productId, merchantKey, market) {
        const rows = await this.db.productSku.findMany({
            where: {
                productId,
                merchantKey,
                active: true,
                deletedAt: null,
                saleType: market === landing_models_1.LandingMarket.dropshipping ? 'dropshipping' : 'wholesale',
            },
            select: { countryId: true },
            distinct: ['countryId'],
        });
        const index = await this.countryIndex();
        return rows
            .map((r) => index.get(r.countryId))
            .filter((c) => Boolean(c))
            .sort((a, b) => a.nameEn.localeCompare(b.nameEn));
    }
    async save(input, actorId) {
        const owner = await this.ownerFor(actorId, input.merchantId);
        const merchantKey = input.market === landing_models_1.LandingMarket.dropshipping ? 0n : owner;
        const existing = input.id
            ? await this.db.landingPage.findFirst({
                where: { id: input.id, deletedAt: null },
                select: {
                    id: true,
                    merchantId: true,
                    status: true,
                    slug: true,
                    publishedAt: true,
                    title: true,
                },
            })
            : null;
        if (input.id && !existing) {
            throw app_exception_1.AppException.notFound('That landing page no longer exists.');
        }
        if (existing)
            await this.assertOwner(existing.merchantId, actorId);
        let slug;
        try {
            slug = (0, landing_slug_1.assertSlug)(input.slug);
        }
        catch (e) {
            if (e instanceof landing_slug_1.SlugError)
                throw app_exception_1.AppException.validation(e.message);
            throw e;
        }
        if (existing) {
            await this.assertSlugFree(slug, existing.id);
        }
        else {
            slug = await this.firstFreeSlug(slug);
        }
        const product = await this.db.product.findFirst({
            where: {
                id: input.productId,
                deletedAt: null,
                status: 'accepted_admin',
                ...LandingService_1.visibleTo(owner, input.market),
            },
            select: { id: true, titleEn: true, titleAr: true },
        });
        if (!product) {
            throw app_exception_1.AppException.validation('That product is not available to sell.');
        }
        const allowed = await this.db.productSku.findMany({
            where: {
                productId: input.productId,
                countryId: input.countryId,
                merchantKey,
                active: true,
                deletedAt: null,
                saleType: input.market === landing_models_1.LandingMarket.dropshipping
                    ? 'dropshipping'
                    : 'wholesale',
            },
            select: { id: true, traderPrice: true },
        });
        if (!allowed.length) {
            throw app_exception_1.AppException.validation('This product has no sellable stock in that country.');
        }
        const feeProfileId = await this.resolveFeeProfile(input.market, input.feeProfileId ?? null, input.countryId);
        const images = await this.measureImages(input.images, true);
        if (!images.length) {
            throw app_exception_1.AppException.validation('A landing page needs at least one photo.');
        }
        const { rows: priced, maxFloor } = await this.buildSkuRows(input, allowed, images.length, merchantKey, input.countryId);
        let offers;
        let whatsapp;
        try {
            offers = (0, landing_offers_1.assertOffers)(input.offers, priced.map((p) => p.price), maxFloor);
            whatsapp = (0, landing_offers_1.normaliseWhatsapp)(input.whatsapp);
        }
        catch (e) {
            if (e instanceof landing_offers_1.OfferError)
                throw app_exception_1.AppException.validation(e.message);
            throw e;
        }
        const thankYouMessage = input.thankYouMessage?.trim() || null;
        let pixels;
        try {
            pixels = (0, landing_pixels_1.assertPixels)(input.pixels);
        }
        catch (e) {
            if (e instanceof landing_pixels_1.PixelError)
                throw app_exception_1.AppException.validation(e.message);
            throw e;
        }
        const trust = input.trust.map((t) => {
            if (!(0, landing_content_1.isLandingIcon)(t.icon)) {
                throw app_exception_1.AppException.validation(`Unknown icon: ${t.icon}`);
            }
            return { icon: t.icon, title: t.title, sub: t.sub };
        });
        const details = input.details.map((d) => {
            if (!(0, landing_content_1.isLandingIcon)(d.icon)) {
                throw app_exception_1.AppException.validation(`Unknown icon: ${d.icon}`);
            }
            return { icon: d.icon, title: d.title, html: this.clean(d.html) };
        });
        const store = await this.db.merchantStore.findFirst({
            where: { merchantId: owner, OR: [{ countryId: input.countryId }, { countryId: null }] },
            select: { trusted: true, active: true },
        });
        const mayPublish = (await this.authz.hasAny(actorId, ['landing-pages.publish'])) ||
            Boolean(store?.trusted && store.active);
        if (input.publish && !mayPublish) {
            throw app_exception_1.AppException.forbidden('You can send a landing page for review, but not publish it yourself.');
        }
        const now = new Date();
        if (existing && existing.status === 'approved' && !(input.publish && mayPublish)) {
            const draft = {
                slug,
                title: input.title.trim(),
                badge: input.badge?.trim() || null,
                merchantName: input.merchantName.trim(),
                merchantMark: input.merchantMark.trim() || (0, landing_content_1.markFrom)(input.merchantName),
                theme: input.theme,
                images,
                trust,
                payments: input.payments,
                details,
                reviews: input.reviews ?? null,
                editorial: input.template === landing_models_1.LandingTemplateGql.editorial
                    ? (input.editorial ?? null)
                    : null,
                flags: input.flags,
                copyOverrides: input.copy ?? null,
                footerHtml: this.clean(input.footerHtml ?? ''),
                offerEndsAt: input.offerEndsAt ?? null,
                freeShipping: input.freeShipping,
                pixels,
                feeProfileId,
                offers,
                whatsapp,
                thankYouMessage,
            };
            if (draft.offerEndsAt && new Date(draft.offerEndsAt).getTime() <= now.getTime()) {
                throw app_exception_1.AppException.validation('The offer countdown has to end in the future.');
            }
            const draftSkus = priced.map((p) => ({
                skuId: p.skuId.toString(),
                merchantKey: p.merchantKey.toString(),
                countryId: p.countryId,
                price: p.price.toFixed(2),
                compareAtPrice: p.compareAtPrice ? p.compareAtPrice.toFixed(2) : null,
                imageIndex: p.imageIndex,
                sortOrder: p.sortOrder,
            }));
            await this.db.landingPage.update({
                where: { id: existing.id },
                data: {
                    draftJson: draft,
                    draftSkusJson: draftSkus,
                    draftSubmittedAt: now,
                    draftRejectionReason: null,
                },
            });
            await this.cache.bumpVersion(LandingService_1.NS);
            this.activity.record({
                action: 'landing_page.draft_submitted',
                entityType: 'landingPage',
                entityId: existing.id,
                entityLabel: draft.title,
                summary: `Submitted an edit to /lp/${existing.slug} for review — the page stays live`,
                actorId,
            });
            return this.freshRow(existing.id);
        }
        const status = input.publish ? 'approved' : 'pending';
        const data = {
            merchantId: owner,
            merchantKey,
            createdBy: actorId,
            market: input.market,
            productId: input.productId,
            countryId: input.countryId,
            feeProfileId,
            slug,
            template: input.template,
            locale: input.locale,
            status: status,
            title: input.title.trim(),
            badge: input.badge?.trim() || null,
            merchantName: input.merchantName.trim(),
            merchantMark: input.merchantMark.trim() || (0, landing_content_1.markFrom)(input.merchantName),
            theme: input.theme,
            images: images,
            trust: trust,
            payments: input.payments,
            details: details,
            reviews: (input.reviews ?? null),
            editorial: input.template === landing_models_1.LandingTemplateGql.editorial
                ? (input.editorial ?? null)
                :
                    null,
            flags: input.flags,
            copyOverrides: (input.copy ?? null),
            footerHtml: this.clean(input.footerHtml ?? ''),
            offerEndsAt: input.offerEndsAt ? new Date(input.offerEndsAt) : null,
            freeShipping: input.freeShipping,
            pixels: pixels,
            offers: (offers.length ? offers : null),
            whatsapp,
            thankYouMessage,
            submittedAt: now,
            rejectionReason: null,
            draftJson: null,
            draftSkusJson: null,
            draftSubmittedAt: null,
            draftRejectionReason: null,
            ...(status === 'approved'
                ? {
                    reviewedBy: actorId,
                    reviewedAt: now,
                    publishedAt: existing?.publishedAt ?? now,
                }
                : { reviewedBy: null, reviewedAt: null }),
        };
        if (data.offerEndsAt && data.offerEndsAt.getTime() <= now.getTime()) {
            throw app_exception_1.AppException.validation('The offer countdown has to end in the future.');
        }
        const id = existing?.id ?? (await this.newId());
        await this.db.$transaction(async (tx) => {
            if (existing) {
                await tx.landingPage.update({ where: { id }, data });
                await tx.landingPageSku.deleteMany({ where: { landingPageId: id } });
            }
            else {
                await tx.landingPage.create({ data: { id, ...data } });
            }
            await tx.landingPageSku.createMany({
                data: priced.map((p) => ({ ...p, landingPageId: id })),
            });
        });
        await this.afterWrite();
        this.activity.record({
            action: existing ? 'landing_page.updated' : 'landing_page.created',
            entityType: 'landingPage',
            entityId: id,
            entityLabel: data.title,
            summary: existing
                ? status === 'approved'
                    ? `Published landing page /lp/${slug}`
                    : `Edited landing page /lp/${slug} — back to review`
                : `Created landing page /lp/${slug}`,
            actorId,
        });
        return this.freshRow(id);
    }
    async duplicate(id, actorId) {
        const src = await this.db.landingPage.findFirst({
            where: { id, deletedAt: null },
            include: { skus: true },
        });
        if (!src)
            throw app_exception_1.AppException.notFound('That landing page no longer exists.');
        await this.assertOwner(src.merchantId, actorId);
        const base = `${src.slug.slice(0, 140)}-copy`;
        let slug = base;
        for (let n = 2;; n++) {
            const clash = await this.db.landingPage.findFirst({
                where: { slug, deletedAt: null },
                select: { id: true },
            });
            if (!clash)
                break;
            if (n > 50)
                throw app_exception_1.AppException.conflict('Could not find a free address for the copy.');
            slug = `${base}-${n}`;
        }
        const newId = await this.newId();
        const now = new Date();
        const { id: _id, skus, slug: _slug, status: _status, createdAt: _c, updatedAt: _u, deletedKey: _dk, ...rest } = src;
        await this.db.$transaction(async (tx) => {
            await tx.landingPage.create({
                data: {
                    ...rest,
                    id: newId,
                    slug,
                    title: `${src.title.slice(0, 190)} (2)`,
                    status: 'pending',
                    createdBy: actorId,
                    submittedAt: now,
                    reviewedBy: null,
                    reviewedAt: null,
                    rejectionReason: null,
                    publishedAt: null,
                    ordersCount: 0,
                    lastOrderAt: null,
                    draftJson: generated_1.Prisma.DbNull,
                    draftSkusJson: generated_1.Prisma.DbNull,
                    draftSubmittedAt: null,
                    draftRejectionReason: null,
                    deletedAt: null,
                    deletedBy: null,
                    deletedBatch: null,
                    reviews: src.reviews ?? generated_1.Prisma.DbNull,
                    editorial: src.editorial ?? generated_1.Prisma.DbNull,
                    copyOverrides: src.copyOverrides ?? generated_1.Prisma.DbNull,
                    offers: src.offers ?? generated_1.Prisma.DbNull,
                },
            });
            await tx.landingPageSku.createMany({
                data: skus.map(({ createdAt: _sc, ...s }) => ({ ...s, landingPageId: newId })),
            });
        });
        await this.afterWrite();
        this.activity.record({
            action: 'landing_page.created',
            entityType: 'landingPage',
            entityId: newId,
            entityLabel: src.title,
            summary: `Duplicated /lp/${src.slug} as /lp/${slug}`,
            actorId,
        });
        return this.freshRow(newId);
    }
    async freshRow(id) {
        const row = await this.db.landingPage.findUniqueOrThrow({
            where: { id },
            include: this.rowInclude(),
        });
        return this.mapRow(row, null);
    }
    async review(input, actorId) {
        if (input.status === landing_models_1.LandingStatusGql.pending) {
            throw app_exception_1.AppException.validation('Use “Send back to review” to move a page to pending.');
        }
        const reason = input.reason?.trim() || null;
        if (input.status === landing_models_1.LandingStatusGql.rejected && !reason) {
            throw app_exception_1.AppException.validation('Tell the seller why it was rejected.');
        }
        const row = await this.db.landingPage.findFirst({
            where: { id: input.id, deletedAt: null },
            select: {
                id: true,
                title: true,
                slug: true,
                status: true,
                publishedAt: true,
                draftJson: true,
                draftSkusJson: true,
            },
        });
        if (!row)
            throw app_exception_1.AppException.notFound('That landing page no longer exists.');
        if (row.status === 'approved') {
            return this.reviewDraft(row, input.status, reason, actorId);
        }
        const now = new Date();
        await this.db.landingPage.update({
            where: { id: row.id },
            data: {
                status: input.status,
                rejectionReason: input.status === landing_models_1.LandingStatusGql.rejected ? reason : null,
                reviewedBy: actorId,
                reviewedAt: now,
                ...(input.status === landing_models_1.LandingStatusGql.approved
                    ? { publishedAt: row.publishedAt ?? now }
                    : {}),
            },
        });
        await this.afterWrite();
        this.activity.record({
            action: input.status === landing_models_1.LandingStatusGql.approved
                ? 'landing_page.approved'
                : 'landing_page.rejected',
            entityType: 'landingPage',
            entityId: row.id,
            entityLabel: row.title,
            summary: input.status === landing_models_1.LandingStatusGql.approved
                ? `Approved /lp/${row.slug}`
                : `Rejected /lp/${row.slug} — ${reason ?? ''}`,
            actorId,
        });
        return this.freshRow(row.id);
    }
    async reviewDraft(row, status, reason, actorId) {
        const draft = row.draftJson;
        if (!draft) {
            throw app_exception_1.AppException.validation('This page has no pending changes to review.');
        }
        const now = new Date();
        if (status === landing_models_1.LandingStatusGql.rejected) {
            await this.db.landingPage.update({
                where: { id: row.id },
                data: { draftRejectionReason: reason, reviewedBy: actorId, reviewedAt: now },
            });
            this.activity.record({
                action: 'landing_page.draft_rejected',
                entityType: 'landingPage',
                entityId: row.id,
                entityLabel: row.title,
                summary: `Rejected pending changes to /lp/${row.slug} — the page keeps running as it was`,
                actorId,
            });
            return this.freshRow(row.id);
        }
        if (draft.slug !== row.slug) {
            await this.assertSlugFree(draft.slug, row.id);
        }
        const draftSkus = row.draftSkusJson ?? [];
        await this.db.$transaction(async (tx) => {
            await tx.landingPage.update({
                where: { id: row.id },
                data: {
                    slug: draft.slug,
                    title: draft.title,
                    badge: draft.badge,
                    merchantName: draft.merchantName,
                    merchantMark: draft.merchantMark,
                    theme: draft.theme,
                    images: draft.images,
                    trust: draft.trust,
                    payments: draft.payments,
                    details: draft.details,
                    reviews: draft.reviews,
                    editorial: draft.editorial,
                    flags: draft.flags,
                    copyOverrides: draft.copyOverrides,
                    footerHtml: draft.footerHtml,
                    offerEndsAt: draft.offerEndsAt ? new Date(draft.offerEndsAt) : null,
                    freeShipping: draft.freeShipping,
                    pixels: draft.pixels,
                    feeProfileId: draft.feeProfileId,
                    offers: (draft.offers?.length ? draft.offers : null),
                    whatsapp: draft.whatsapp ?? null,
                    thankYouMessage: draft.thankYouMessage ?? null,
                    reviewedBy: actorId,
                    reviewedAt: now,
                    draftJson: null,
                    draftSkusJson: null,
                    draftSubmittedAt: null,
                    draftRejectionReason: null,
                },
            });
            await tx.landingPageSku.deleteMany({ where: { landingPageId: row.id } });
            await tx.landingPageSku.createMany({
                data: draftSkus.map((s) => ({
                    landingPageId: row.id,
                    skuId: BigInt(s.skuId),
                    merchantKey: BigInt(s.merchantKey),
                    countryId: s.countryId,
                    price: new generated_1.Prisma.Decimal(s.price),
                    compareAtPrice: s.compareAtPrice
                        ? new generated_1.Prisma.Decimal(s.compareAtPrice)
                        : null,
                    imageIndex: s.imageIndex,
                    sortOrder: s.sortOrder,
                })),
            });
        });
        await this.afterWrite();
        this.activity.record({
            action: 'landing_page.draft_approved',
            entityType: 'landingPage',
            entityId: row.id,
            entityLabel: draft.title,
            summary: `Approved pending changes to /lp/${draft.slug}`,
            actorId,
        });
        return this.freshRow(row.id);
    }
    async reopen(id, actorId) {
        const row = await this.db.landingPage.findFirst({
            where: { id, deletedAt: null },
            select: {
                id: true,
                status: true,
                title: true,
                slug: true,
                draftJson: true,
                draftSkusJson: true,
            },
        });
        if (!row)
            throw app_exception_1.AppException.notFound('That landing page no longer exists.');
        if (row.status !== 'approved') {
            throw app_exception_1.AppException.validation('That page is already in review.');
        }
        const draft = row.draftJson;
        if (draft && draft.slug !== row.slug) {
            await this.assertSlugFree(draft.slug, row.id);
        }
        const draftSkus = draft
            ? (row.draftSkusJson ?? [])
            : null;
        const now = new Date();
        await this.db.$transaction(async (tx) => {
            await tx.landingPage.update({
                where: { id: row.id },
                data: {
                    status: 'pending',
                    rejectionReason: null,
                    reviewedBy: actorId,
                    reviewedAt: now,
                    slug: draft?.slug,
                    title: draft?.title,
                    badge: draft?.badge,
                    merchantName: draft?.merchantName,
                    merchantMark: draft?.merchantMark,
                    theme: draft?.theme,
                    images: draft?.images,
                    trust: draft?.trust,
                    payments: draft?.payments,
                    details: draft?.details,
                    reviews: draft?.reviews,
                    editorial: draft?.editorial,
                    flags: draft?.flags,
                    copyOverrides: draft?.copyOverrides,
                    footerHtml: draft?.footerHtml,
                    offerEndsAt: draft
                        ? draft.offerEndsAt
                            ? new Date(draft.offerEndsAt)
                            : null
                        : undefined,
                    freeShipping: draft?.freeShipping,
                    pixels: draft?.pixels,
                    feeProfileId: draft?.feeProfileId,
                    ...(draft
                        ? {
                            draftJson: null,
                            draftSkusJson: null,
                            draftSubmittedAt: null,
                            draftRejectionReason: null,
                        }
                        : {}),
                },
            });
            if (draftSkus) {
                await tx.landingPageSku.deleteMany({ where: { landingPageId: row.id } });
                await tx.landingPageSku.createMany({
                    data: draftSkus.map((s) => ({
                        landingPageId: row.id,
                        skuId: BigInt(s.skuId),
                        merchantKey: BigInt(s.merchantKey),
                        countryId: s.countryId,
                        price: new generated_1.Prisma.Decimal(s.price),
                        compareAtPrice: s.compareAtPrice
                            ? new generated_1.Prisma.Decimal(s.compareAtPrice)
                            : null,
                        imageIndex: s.imageIndex,
                        sortOrder: s.sortOrder,
                    })),
                });
            }
        });
        await this.afterWrite();
        this.activity.record({
            action: 'landing_page.reopened',
            entityType: 'landingPage',
            entityId: row.id,
            entityLabel: row.title,
            summary: `Sent /lp/${row.slug} back to review — it is no longer public`,
            actorId,
        });
        return this.freshRow(row.id);
    }
    async afterWrite() {
        await this.cache.bumpVersion(LandingService_1.NS);
        this.storefront.publish(['landing:page']);
    }
    clean(html) {
        return (0, sanitize_html_1.default)(html, {
            allowedTags: [
                'b', 'i', 'u', 'strong', 'em', 'ul', 'ol', 'li', 'br', 'p', 'a',
                'h2', 'h3', 'h4', 'span',
            ],
            allowedAttributes: { a: ['href'] },
            allowedSchemes: ['http', 'https'],
            allowProtocolRelative: false,
        });
    }
    async firstFreeSlug(slug) {
        const candidates = [slug];
        for (let n = 2; n <= 30; n++) {
            const suffix = `-${n}`;
            candidates.push(`${slug.slice(0, 160 - suffix.length)}${suffix}`);
        }
        const taken = await this.db.landingPage.findMany({
            where: { slug: { in: candidates }, deletedAt: null },
            select: { slug: true },
        });
        const used = new Set(taken.map((t) => t.slug));
        const free = candidates.find((c) => !used.has(c));
        if (!free) {
            throw app_exception_1.AppException.conflict('That link is already taken. Try adding your brand or the country to it.');
        }
        return free;
    }
    async assertSlugFree(slug, selfId) {
        const clash = await this.db.landingPage.findFirst({
            where: { slug, deletedAt: null, ...(selfId ? { NOT: { id: selfId } } : {}) },
            select: { id: true },
        });
        if (clash) {
            throw app_exception_1.AppException.conflict('That link is already taken. Try adding your brand or the country to it.');
        }
    }
    async resolveFeeProfile(market, id, countryId) {
        if (market === landing_models_1.LandingMarket.dropshipping) {
            if (id) {
                throw app_exception_1.AppException.validation('A Marketplace page is billed by us and cannot carry a price list.');
            }
            return null;
        }
        if (!id) {
            throw app_exception_1.AppException.validation('Choose the price list this page’s orders are billed on.');
        }
        const row = await this.db.profileFee.findFirst({
            where: { id, countryId, agencyId: null },
            select: { id: true, operation: true },
        });
        if (!row) {
            throw app_exception_1.AppException.validation('That price list is not configured for this country.');
        }
        if (row.operation === 'dropshipping') {
            throw app_exception_1.AppException.validation('That is a drop-shipping price list. Pick one priced for call centre, logistics or full operation.');
        }
        return row.id;
    }
    async measureImages(images, strict) {
        const out = [];
        for (const img of images) {
            const size = await (0, image_size_1.imageSize)(img.url);
            if (!size || size.width <= 0 || size.height <= 0) {
                if (strict) {
                    throw app_exception_1.AppException.validation(`We could not read the size of one of your photos (${img.url.split('/').pop()}). Re-upload it and try again.`);
                }
                LandingService_1.logger.warn(`Unmeasurable image dropped: ${img.url}`);
                continue;
            }
            out.push({
                url: img.url,
                alt: img.alt.trim() || 'Product photo',
                width: size.width,
                height: size.height,
                blurDataURL: null,
            });
        }
        return out;
    }
    async buildSkuRows(input, allowed, imageCount, merchantKey, countryId) {
        if (!input.skus.length) {
            throw app_exception_1.AppException.validation('Set a selling price before you continue.');
        }
        const allowedById = new Map(allowed.map((a) => [a.id.toString(), a]));
        const [rules, fees] = await Promise.all([
            this.sellRules.all(),
            this.countryFees(),
        ]);
        const seen = new Set();
        let maxFloor = null;
        const rows = input.skus.map((s, i) => {
            const sku = allowedById.get(s.skuId);
            if (!sku) {
                throw app_exception_1.AppException.validation('One of the selected varieties is not available.');
            }
            if (seen.has(s.skuId)) {
                throw app_exception_1.AppException.validation('The same variety was priced twice.');
            }
            seen.add(s.skuId);
            const price = this.decimal(s.price, 'selling price');
            if (price.lessThanOrEqualTo(0)) {
                throw app_exception_1.AppException.validation('A selling price has to be above zero.');
            }
            if (sku.traderPrice) {
                const fee = fees.get(countryId);
                const { floor } = merchantKey === 0n && fee
                    ? { floor: sku.traderPrice.add(fee.total) }
                    : sell_rules_service_1.SellRulesService.derive(rules[countryId], sku.traderPrice);
                if (floor && price.lessThan(floor)) {
                    throw app_exception_1.AppException.validation(`The selling price cannot be below ${floor.toFixed(2)}.`);
                }
                if (floor && (!maxFloor || floor.greaterThan(maxFloor)))
                    maxFloor = floor;
            }
            let compareAt = null;
            if (s.compareAtPrice) {
                compareAt = this.decimal(s.compareAtPrice, 'compare-at price');
                if (compareAt.lessThanOrEqualTo(price)) {
                    throw app_exception_1.AppException.validation('The “was” price has to be higher than the selling price.');
                }
            }
            if (s.imageIndex !== undefined && s.imageIndex !== null) {
                if (s.imageIndex >= imageCount) {
                    throw app_exception_1.AppException.validation('A variety points at a photo that is not on the page.');
                }
            }
            return {
                skuId: BigInt(s.skuId),
                merchantKey,
                countryId,
                price,
                compareAtPrice: compareAt,
                imageIndex: s.imageIndex ?? null,
                sortOrder: i,
            };
        });
        return { rows, maxFloor: maxFloor };
    }
    decimal(raw, what) {
        try {
            const d = new generated_1.Prisma.Decimal(raw);
            if (!d.isFinite())
                throw new Error('not finite');
            return d.toDecimalPlaces(2, generated_1.Prisma.Decimal.ROUND_HALF_UP);
        }
        catch {
            throw app_exception_1.AppException.validation(`That ${what} is not a number.`);
        }
    }
    async newId() {
        for (let i = 0; i < LandingService_1.ID_ATTEMPTS; i++) {
            const id = String((0, node_crypto_1.randomInt)(1_000_000, 10_000_000));
            const clash = await this.db.landingPage.findUnique({
                where: { id },
                select: { id: true },
            });
            if (!clash)
                return id;
        }
        throw app_exception_1.AppException.conflict('Could not allocate a landing page id. This table has outgrown its 7-digit id scheme.');
    }
};
exports.LandingService = LandingService;
exports.LandingService = LandingService = LandingService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        prisma_service_1.PrismaService,
        cache_service_1.CacheService,
        activity_service_1.ActivityService,
        authz_service_1.AuthzService,
        storefront_publisher_service_1.StorefrontPublisherService,
        sell_rules_service_1.SellRulesService,
        merchant_scope_service_1.MerchantScopeService])
], LandingService);
//# sourceMappingURL=landing.service.js.map