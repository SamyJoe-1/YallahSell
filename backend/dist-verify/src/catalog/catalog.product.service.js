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
var CatalogProductService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.CatalogProductService = void 0;
exports.parseVarieties = parseVarieties;
exports.parseVarietyKey = parseVarietyKey;
exports.parseSpecs = parseSpecs;
exports.parseImages = parseImages;
const common_1 = require("@nestjs/common");
const public_urls_1 = require("../common/public-urls");
const generated_1 = require("../prisma/catalog/generated");
const product_status_1 = require("./product-status");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
const catalog_models_1 = require("./catalog.models");
const catalog_mappers_1 = require("./catalog.mappers");
const private_link_1 = require("./private-link");
let CatalogProductService = class CatalogProductService {
    static { CatalogProductService_1 = this; }
    db;
    cache;
    logger = new common_1.Logger(CatalogProductService_1.name);
    static NS = 'catalog';
    static DETAIL_TTL = 604_800;
    static PRIVATE_TTL = 300;
    static LOOKUP_TTL = 2_592_000;
    constructor(db, cache) {
        this.db = db;
        this.cache = cache;
    }
    async key(suffix) {
        const v = await this.cache.version(CatalogProductService_1.NS);
        return `catalog:v${v}:${suffix}`;
    }
    async bySlug(slug, locale) {
        return this.cache.getOrLoad(await this.key(`product:${slug}:${locale}`), CatalogProductService_1.DETAIL_TTL, () => this.build(slug, locale));
    }
    async byPrivateToken(token, slug, locale) {
        const claims = (0, private_link_1.verifyPrivateLinkToken)(token, slug);
        if (!claims)
            return null;
        return this.cache.getOrLoad(await this.key(`product-private:${claims.slug}:${claims.merchantId}:${locale}`), CatalogProductService_1.PRIVATE_TTL, () => this.build(claims.slug, locale, { merchantId: claims.merchantId }));
    }
    async fees() {
        return this.cache.getOrLoad(await this.key('fees:all'), CatalogProductService_1.LOOKUP_TTL, async () => {
            const rows = await this.db.countryFee.findMany({
                where: { active: true, deletedAt: null },
            });
            const out = {};
            for (const r of rows) {
                out[r.countryId] = {
                    fee: r.deliveryFee.plus(r.callcenterFee).toFixed(2),
                    minBp: r.markupMinBp,
                    maxBp: r.markupMaxBp,
                };
            }
            return out;
        });
    }
    async lanes() {
        return this.cache.getOrLoad(await this.key('lanes:all'), CatalogProductService_1.LOOKUP_TTL, async () => {
            const rows = await this.db.shippingLane.findMany({
                where: { active: true, deletedAt: null },
                include: {
                    fromCountry: {
                        select: { code: true, nameAr: true, nameEn: true, nameRu: true },
                    },
                },
            });
            const byId = {};
            const byRoute = {};
            for (const r of rows) {
                const info = {
                    fromCountryId: r.fromCountryId,
                    toCountryId: r.toCountryId,
                    fromCode: r.fromCountry.code,
                    fromNameAr: r.fromCountry.nameAr,
                    fromNameEn: r.fromCountry.nameEn,
                    fromNameRu: r.fromCountry.nameRu,
                    dispatch: range(r.dispatchMinDays, r.dispatchMaxDays),
                    delivery: range(r.deliveryMinDays, r.deliveryMaxDays),
                };
                byId[String(r.id)] = info;
                byRoute[`${r.fromCountryId}>${r.toCountryId}`] = info;
            }
            return { byId, byRoute };
        });
    }
    async build(slug, locale, priv) {
        const merchantSkus = priv !== undefined && priv.merchantId !== '0';
        const skuWhere = merchantSkus
            ? {
                active: true,
                saleType: 'wholesale',
                merchantId: BigInt(priv.merchantId),
                deletedAt: null,
            }
            : priv
                ?
                    { ownerKey: 0n, deletedAt: null }
                : {
                    active: true,
                    ownerKey: 0n,
                    saleType: 'dropshipping',
                    deletedAt: null,
                };
        const row = await this.db.product.findUnique({
            where: { slug },
            select: {
                id: true,
                slug: true,
                deletedAt: true,
                status: true,
                isDropshipping: true,
                titleAr: true,
                titleEn: true,
                titleRu: true,
                descriptionAr: true,
                descriptionEn: true,
                descriptionRu: true,
                details: true,
                varieties: true,
                thumbnail: true,
                images: true,
                video: true,
                badge: true,
                badgeColor: true,
                availability: true,
                showPrice: true,
                showRequest: true,
                category: {
                    select: { slug: true, nameAr: true, nameEn: true, nameRu: true },
                },
                offers: {
                    where: { active: true, deletedAt: null },
                    orderBy: [{ sortOrder: 'asc' }, { countryId: 'asc' }],
                    select: {
                        countryId: true,
                        shipsFromCountryId: true,
                        deliveryFeeOverride: true,
                        callcenterFeeOverride: true,
                        markupMinBp: true,
                        markupMaxBp: true,
                        availableUnits: true,
                        country: {
                            select: {
                                id: true,
                                code: true,
                                nameAr: true,
                                nameEn: true,
                                nameRu: true,
                                currencyCode: true,
                                currencySymbol: true,
                                exchangeRate: true,
                                flagSvg: true,
                            },
                        },
                        shipsFrom: {
                            select: {
                                id: true,
                                code: true,
                                nameAr: true,
                                nameEn: true,
                                nameRu: true,
                            },
                        },
                        skus: {
                            where: skuWhere,
                            orderBy: { id: 'asc' },
                            select: {
                                id: true,
                                skuList: { select: { code: true } },
                                varietyKey: true,
                                traderPrice: true,
                                virtualStock: true,
                                stock: true,
                                showPrice: true,
                                shippingLaneId: true,
                            },
                        },
                    },
                },
            },
        });
        if (!row ||
            row.status !== product_status_1.PUBLIC_STATUS ||
            (!priv && !row.availability) ||
            row.deletedAt !== null) {
            return null;
        }
        const [fees, lanes] = await Promise.all([this.fees(), this.lanes()]);
        const ext = {
            up: new Map(),
            cross: new Map(),
        };
        if (merchantSkus && priv) {
            const mKey = BigInt(priv.merchantId);
            const skuIds = row.offers.flatMap((o) => o.skus.map((k) => k.id));
            if (skuIds.length) {
                const [ups, edges] = await Promise.all([
                    this.db.productSellPrice.findMany({
                        where: {
                            merchantKey: mKey,
                            skuId: { in: skuIds },
                            active: true,
                            deletedAt: null,
                            upSellPrice: { not: null },
                        },
                        select: { skuId: true, upSellPrice: true },
                    }),
                    this.db.skuCrossSell.findMany({
                        where: {
                            merchantKey: mKey,
                            sourceSkuId: { in: skuIds },
                            active: true,
                            deletedAt: null,
                        },
                        select: { sourceSkuId: true, targetSkuId: true, unitPrice: true },
                    }),
                ]);
                for (const u of ups)
                    ext.up.set(u.skuId, u.upSellPrice);
                if (edges.length) {
                    const targets = await this.db.productSku.findMany({
                        where: { id: { in: [...new Set(edges.map((e) => e.targetSkuId))] } },
                        select: { id: true, skuList: { select: { code: true } } },
                    });
                    const codeOf = new Map(targets.map((t) => [t.id, t.skuList.code]));
                    for (const e of edges) {
                        const code = codeOf.get(e.targetSkuId);
                        if (!code)
                            continue;
                        const list = ext.cross.get(e.sourceSkuId) ?? [];
                        list.push({ code, price: e.unitPrice });
                        ext.cross.set(e.sourceSkuId, list);
                    }
                }
            }
        }
        const varieties = parseVarieties(row.varieties, locale, this.logger);
        const offers = [];
        for (const o of row.offers) {
            const feeRow = fees[o.countryId];
            if (!feeRow) {
                this.logger.warn(`country_fees missing for country_id=${o.countryId} (product ${row.slug})`);
            }
            const fee = new generated_1.Prisma.Decimal(o.deliveryFeeOverride && o.callcenterFeeOverride
                ? o.deliveryFeeOverride.plus(o.callcenterFeeOverride).toFixed(2)
                : (feeRow?.fee ?? '0.00'));
            const minBp = o.markupMinBp ?? feeRow?.minBp ?? 22000;
            const maxBp = o.markupMaxBp ?? feeRow?.maxBp ?? 27000;
            const cur = o.country.currencyCode;
            const sym = o.country.currencySymbol;
            const offerLane = lanes.byRoute[`${o.shipsFromCountryId}>${o.countryId}`];
            if (!offerLane) {
                this.logger.warn(`shipping_lanes missing for ${o.shipsFromCountryId}>${o.countryId} (product ${row.slug})`);
            }
            const logisticsFor = (lane) => {
                const fromId = lane?.fromCountryId ?? o.shipsFromCountryId;
                return {
                    shipsFromCode: (lane?.fromCode ?? o.shipsFrom.code).toUpperCase(),
                    shipsFromName: (0, catalog_mappers_1.pickLocale)(locale, {
                        ar: lane?.fromNameAr ?? o.shipsFrom.nameAr,
                        en: lane?.fromNameEn ?? o.shipsFrom.nameEn,
                        ru: lane?.fromNameRu ?? o.shipsFrom.nameRu,
                    }),
                    dispatchDays: lane?.dispatch,
                    deliveryDays: lane?.delivery,
                    domestic: fromId === o.countryId,
                };
            };
            const skus = o.skus.map((s) => {
                const lane = s.shippingLaneId
                    ? (lanes.byId[String(s.shippingLaneId)] ?? offerLane)
                    : offerLane;
                const trader = s.traderPrice ?? new generated_1.Prisma.Decimal(0);
                const landed = trader.plus(fee);
                return {
                    id: String(s.id),
                    code: s.skuList.code,
                    varietyKey: s.varietyKey,
                    selection: parseVarietyKey(s.varietyKey),
                    traderPrice: money(trader, cur, sym),
                    costToDoor: money(landed, cur, sym),
                    suggestedMin: money(landed.times(minBp).dividedBy(10000), cur, sym),
                    suggestedMax: money(landed.times(maxBp).dividedBy(10000), cur, sym),
                    stock: merchantSkus
                        ? s.stock
                        : priv
                            ? s.virtualStock
                            : row.showRequest
                                ? 0
                                : s.virtualStock,
                    inStock: merchantSkus
                        ? s.stock > 0
                        : priv
                            ? s.virtualStock > 0
                            : row.showRequest
                                ? false
                                : s.virtualStock > 0,
                    onRequest: priv ? false : row.showRequest,
                    showPrice: priv ? true : (s.showPrice ?? row.showPrice),
                    logistics: logisticsFor(lane),
                    ...(merchantSkus
                        ? {
                            upSellPrice: ext.up.get(s.id)
                                ? money(ext.up.get(s.id), cur, sym)
                                : undefined,
                            crossSells: (ext.cross.get(s.id) ?? []).map((c) => ({
                                code: c.code,
                                unitPrice: money(c.price, cur, sym),
                            })),
                        }
                        : {}),
                };
            });
            offers.push({
                countryCode: o.country.code.toUpperCase(),
                countryName: (0, catalog_mappers_1.pickLocale)(locale, {
                    ar: o.country.nameAr,
                    en: o.country.nameEn,
                    ru: o.country.nameRu,
                }),
                flagSvg: o.country.flagSvg ?? undefined,
                currencyCode: cur,
                currencySymbol: sym ?? undefined,
                usdRate: cur !== 'USD' && o.country.exchangeRate.greaterThan(0)
                    ? o.country.exchangeRate.toString()
                    : undefined,
                fulfillmentFee: money(fee, cur, sym),
                logistics: logisticsFor(offerLane),
                availableUnits: o.availableUnits,
                skus,
            });
        }
        if (!priv &&
            row.isDropshipping &&
            !offers.some((o) => o.skus.length > 0)) {
            return null;
        }
        return {
            id: String(row.id),
            slug: row.slug,
            isDropshipping: row.isDropshipping,
            title: (0, catalog_mappers_1.pickLocale)(locale, {
                ar: row.titleAr,
                en: row.titleEn,
                ru: row.titleRu,
            }),
            description: (0, catalog_mappers_1.pickLocale)(locale, {
                ar: row.descriptionAr,
                en: row.descriptionEn,
                ru: row.descriptionRu,
            }) || undefined,
            thumbnail: (0, public_urls_1.absoluteUploadUrl)(row.thumbnail),
            images: parseImages(row.images, row.thumbnail),
            video: (0, public_urls_1.absoluteUploadUrl)(row.video),
            badge: row.badge ?? undefined,
            badgeColor: row.badgeColor ?? undefined,
            categorySlug: row.category?.slug,
            categoryName: row.category
                ? (0, catalog_mappers_1.pickLocale)(locale, {
                    ar: row.category.nameAr,
                    en: row.category.nameEn,
                    ru: row.category.nameRu,
                })
                : undefined,
            varieties,
            specs: parseSpecs(row.details, locale, this.logger),
            offers,
            ...(priv ? { privateView: true } : {}),
        };
    }
};
exports.CatalogProductService = CatalogProductService;
exports.CatalogProductService = CatalogProductService = CatalogProductService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService])
], CatalogProductService);
function money(amount, currencyCode, currencySymbol) {
    return {
        amount: amount.toFixed(2),
        currencyCode,
        currencySymbol: currencySymbol ?? undefined,
    };
}
function range(min, max) {
    return min === max ? String(min) : `${min}–${max}`;
}
function safeParse(raw) {
    if (!raw || raw.trim() === '')
        return null;
    try {
        return JSON.parse(raw);
    }
    catch {
        return null;
    }
}
function isRecord(v) {
    return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function label(v, locale, fallback) {
    if (typeof v === 'string' && v.trim() !== '')
        return v;
    if (isRecord(v)) {
        const got = (0, catalog_mappers_1.pickLocale)(locale, {
            ar: typeof v.ar === 'string' ? v.ar : undefined,
            en: typeof v.en === 'string' ? v.en : undefined,
            ru: typeof v.ru === 'string' ? v.ru : undefined,
        });
        if (got)
            return got;
    }
    return fallback;
}
const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
function hex(v) {
    return typeof v === 'string' && HEX.test(v.trim()) ? v.trim() : undefined;
}
const COLOR_KEYS = new Set([
    'color',
    'colors',
    'colour',
    'colours',
    'لون',
    'الوان',
    'الألوان',
    'اللون',
    'цвет',
]);
function parseVarieties(raw, locale, logger) {
    const parsed = safeParse(raw);
    if (parsed === null)
        return [];
    if (!Array.isArray(parsed)) {
        logger.warn('products.varieties is not an array — ignored');
        return [];
    }
    const groups = [];
    const seenKeys = new Set();
    for (const g of parsed) {
        if (!isRecord(g))
            continue;
        const key = typeof g.key === 'string' ? g.key.trim().toLowerCase() : '';
        if (!key || seenKeys.has(key))
            continue;
        const rawValues = Array.isArray(g.values) ? g.values : [];
        const values = [];
        const seenValues = new Set();
        for (const v of rawValues) {
            if (!isRecord(v))
                continue;
            const value = typeof v.v === 'string' ? v.v.trim().toLowerCase() : '';
            if (!value || seenValues.has(value))
                continue;
            seenValues.add(value);
            values.push({
                value,
                label: label(v.label, locale, value),
                hex: hex(v.hex),
                hex2: hex(v.hex2),
                image: typeof v.image === 'string' ? (0, public_urls_1.absoluteUploadUrl)(v.image) : undefined,
            });
        }
        if (values.length === 0)
            continue;
        let kind;
        const declared = typeof g.type === 'string' ? g.type.toLowerCase() : '';
        if (declared === 'swatch' || declared === 'chip' || declared === 'image') {
            kind = declared;
        }
        else if (COLOR_KEYS.has(key)) {
            kind = catalog_models_1.VarietyKind.swatch;
        }
        else {
            kind = catalog_models_1.VarietyKind.chip;
        }
        if (kind === catalog_models_1.VarietyKind.swatch && !values.some((v) => v.hex)) {
            kind = catalog_models_1.VarietyKind.chip;
        }
        if (kind === catalog_models_1.VarietyKind.image && !values.some((v) => v.image)) {
            kind = catalog_models_1.VarietyKind.chip;
        }
        seenKeys.add(key);
        groups.push({ key, label: label(g.label, locale, key), kind, values });
    }
    return groups;
}
function parseVarietyKey(varietyKey) {
    if (!varietyKey)
        return [];
    const out = [];
    for (const part of varietyKey.split('|')) {
        const i = part.indexOf(':');
        if (i <= 0)
            continue;
        out.push({ key: part.slice(0, i), value: part.slice(i + 1) });
    }
    return out;
}
function parseSpecs(raw, locale, logger) {
    const parsed = safeParse(raw);
    if (parsed === null)
        return [];
    const out = [];
    if (Array.isArray(parsed)) {
        for (const r of parsed) {
            if (!isRecord(r))
                continue;
            const k = label(r.key ?? r.label ?? r.name, locale, '');
            const v = label(r.value ?? r.val, locale, '');
            if (k && v)
                out.push({ key: k, value: v });
        }
    }
    else if (isRecord(parsed)) {
        for (const [k, v] of Object.entries(parsed)) {
            const val = label(v, locale, typeof v === 'number' ? String(v) : '');
            if (k && val)
                out.push({ key: k, value: val });
        }
    }
    else {
        logger.warn('products.details has an unexpected shape — ignored');
    }
    return out.slice(0, 40);
}
function parseImages(raw, thumbnail) {
    const parsed = safeParse(raw);
    const list = [];
    const abs = (u) => (0, public_urls_1.absoluteUploadUrl)(u) ?? u;
    if (thumbnail)
        list.push(abs(thumbnail));
    if (Array.isArray(parsed)) {
        for (const raw of parsed) {
            const v = typeof raw === 'string' ? abs(raw) : raw;
            if (typeof v === 'string' && v.trim() !== '' && !list.includes(v)) {
                list.push(v);
            }
        }
    }
    return list.slice(0, 12);
}
//# sourceMappingURL=catalog.product.service.js.map