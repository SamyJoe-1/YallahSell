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
var AdminCatalogService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminCatalogService = void 0;
const catalog_product_service_1 = require("../catalog/catalog.product.service");
const shopify_export_1 = require("./shopify-export");
const common_1 = require("@nestjs/common");
const generated_1 = require("../prisma/catalog/generated");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const admin_util_1 = require("./admin.util");
const search_query_1 = require("../common/search-query");
const admin_count_service_1 = require("./admin.count.service");
const admin_read_cache_service_1 = require("./admin.read-cache.service");
const app_exception_1 = require("../common/errors/app.exception");
const error_codes_1 = require("../common/errors/error-codes");
const private_link_1 = require("../catalog/private-link");
const product_status_1 = require("../catalog/product-status");
function range(min, max) {
    return min === max ? String(min) : `${min}–${max}`;
}
const MAX_BULK_TOKENS = 500;
const MAX_PHRASE_WORDS = 6;
let AdminCatalogService = class AdminCatalogService {
    static { AdminCatalogService_1 = this; }
    db;
    counts;
    reads;
    logger = new common_1.Logger(AdminCatalogService_1.name);
    constructor(db, counts, reads) {
        this.db = db;
        this.counts = counts;
        this.reads = reads;
    }
    async privateLinkPath(productId, merchantId) {
        const p = await this.db.product.findFirst({
            where: { id: productId, deletedAt: null, status: 'accepted_admin' },
            select: { slug: true },
        });
        const linked = p !== null &&
            (merchantId === null ||
                (await this.db.productSku.count({
                    where: {
                        productId,
                        merchantId,
                        saleType: 'wholesale',
                        deletedAt: null,
                    },
                    take: 1,
                })) > 0);
        if (!p || !linked)
            throw app_exception_1.AppException.notFound('Product not found.');
        const token = (0, private_link_1.mintPrivateLinkToken)({
            merchantId: merchantId === null ? '0' : merchantId.toString(),
            slug: p.slug,
        });
        if (!token) {
            throw new app_exception_1.AppException(error_codes_1.ErrorCode.INTERNAL, 'Private links are not configured on this server.');
        }
        return `/p/${token}/${p.slug}`;
    }
    static PRODUCT_SORTS = {
        createdAt: (dir) => ({ createdAt: dir }),
        title: (dir) => ({ titleEn: dir }),
        id: (dir) => ({ id: dir }),
        sortOrder: (dir) => ({ sortOrder: dir }),
        slug: (dir) => ({ slug: dir }),
        category: (dir) => ({ category: { nameEn: dir } }),
        listed: (dir) => ({ availability: dir }),
        supply: (dir) => ({ isDropshipping: dir }),
        markets: (dir) => ({ offers: { _count: dir } }),
    };
    async products(args) {
        return this.reads.read('products.list', {
            args,
            window: (0, admin_util_1.resolveDateWindow)(args.datePreset, args.dateFrom, args.dateTo),
        }, [], () => this.loadProducts(args));
    }
    async savedProductIds(merchantIds) {
        if (merchantIds.length === 0)
            return new Set();
        try {
            const rows = await this.db.$queryRawUnsafe(`SELECT DISTINCT product_id FROM merchant_saved_products WHERE merchant_id IN (${merchantIds.map(() => '?').join(',')}) LIMIT 5000`, ...merchantIds);
            return new Set(rows.map((r) => Number(r.product_id)));
        }
        catch (e) {
            this.logger.error(`merchant_saved_products unreadable — run catalog:migrate (108): ${e.message}`);
            return new Set();
        }
    }
    async loadProducts(args) {
        const w = (0, admin_util_1.resolveDateWindow)(args.datePreset, args.dateFrom, args.dateTo);
        const where = { deletedAt: null };
        const picked = (0, admin_util_1.numericIds)(args.ids);
        if (picked)
            where.id = { in: picked };
        if (!picked && (w.gte || w.lt)) {
            where.createdAt = {
                ...(w.gte && { gte: w.gte }),
                ...(w.lt && { lt: w.lt }),
            };
        }
        if (args.search?.trim()) {
            const q = args.search.trim();
            const tokens = [...new Set(q.split(/[\s,]+/).filter(Boolean))].slice(0, MAX_BULK_TOKENS);
            const textWhere = (0, search_query_1.searchWhere)(tokens.join(' '), (w) => [
                { titleEn: { contains: w } },
                { titleAr: { contains: w } },
                { titleRu: { contains: w } },
                { slug: { contains: w } },
                { code: { contains: w } },
                { keywords: { contains: w } },
                { badge: { contains: w } },
                { descriptionEn: { contains: w } },
                { descriptionAr: { contains: w } },
                { descriptionRu: { contains: w } },
                { category: { nameEn: { contains: w } } },
                { category: { nameAr: { contains: w } } },
                { product_skus: { some: { skuList: { code: { contains: w } } } } },
            ], (id) => {
                const n = (0, search_query_1.intId)(id);
                return n === null ? null : { id: n };
            });
            if (tokens.length > 1) {
                const ids = tokens.filter((t) => /^\d+$/.test(t)).map(Number);
                const codes = tokens.filter((t) => !/^\d+$/.test(t));
                const or = [];
                if (ids.length)
                    or.push({ id: { in: ids } });
                if (codes.length) {
                    or.push({ code: { in: codes } });
                    or.push({
                        product_skus: { some: { skuList: { code: { in: codes } } } },
                    });
                }
                if (codes.length &&
                    tokens.length <= MAX_PHRASE_WORDS &&
                    textWhere &&
                    'AND' in textWhere) {
                    or.push({ AND: textWhere.AND });
                }
                where.OR = or;
            }
            else if (textWhere) {
                Object.assign(where, textWhere);
            }
        }
        if (args.categoryId)
            where.categoryId = args.categoryId;
        if (args.categoryIds?.length)
            where.categoryId = { in: args.categoryIds };
        if (args.availability !== undefined)
            where.availability = args.availability;
        if (args.status === 'listed' || args.status === 'hidden') {
            where.status = 'accepted_admin';
            where.availability = args.status === 'listed';
        }
        else if (args.status &&
            product_status_1.PRODUCT_STATUSES.includes(args.status)) {
            where.status = args.status;
        }
        if (args.countryCode) {
            where.offers = {
                some: {
                    active: true,
                    country: { code: args.countryCode.toUpperCase() },
                },
            };
        }
        const scopeIds = args.agencyMerchantIds?.map((s) => BigInt(s)) ?? null;
        let ownerIds = args.merchantId ? [BigInt(args.merchantId)] : null;
        if (scopeIds) {
            ownerIds = ownerIds
                ? ownerIds.filter((i) => scopeIds.some((s) => s === i))
                : scopeIds;
        }
        let savedIds = null;
        if (ownerIds && (args.savedByMerchantId || scopeIds)) {
            savedIds = await this.savedProductIds(ownerIds);
        }
        if (ownerIds) {
            const own = {
                product_skus: {
                    some: {
                        merchantId: { in: ownerIds },
                        active: true,
                        deletedAt: null,
                    },
                },
            };
            if (savedIds && savedIds.size > 0) {
                const and = Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : [];
                where.AND = [...and, { OR: [own, { id: { in: [...savedIds] } }] }];
            }
            else {
                where.product_skus = own.product_skus;
            }
        }
        if (args.saleType) {
            if (args.saleType === 'dropshipping')
                where.isDropshipping = true;
            if (args.saleType === 'wholesale')
                where.isWholesale = true;
        }
        if (args.traderIds?.length) {
            where.traders = { some: { traderId: { in: args.traderIds } } };
        }
        if (args.inStock !== undefined) {
            where.offers = {
                ...where.offers,
                some: {
                    ...(where.offers?.some ?? {}),
                    availableUnits: args.inStock ? { gt: 0 } : { equals: 0 },
                },
            };
        }
        const total = await this.counts.count('products', where, () => this.db.product.count({ where }));
        const { skip, take, info } = (0, admin_util_1.paginate)(args, total);
        const rows = await this.db.product.findMany({
            where,
            orderBy: (0, admin_util_1.orderBy)(AdminCatalogService_1.PRODUCT_SORTS, args.sort, args.dir, 'createdAt'),
            skip,
            take,
            select: {
                id: true,
                slug: true,
                titleEn: true,
                titleAr: true,
                thumbnail: true,
                isDropshipping: true,
                isWholesale: true,
                availability: true,
                perishable: true,
                status: true,
                createdAt: true,
                updatedAt: true,
                createdBy: true,
                category: { select: { nameEn: true } },
                offers: {
                    where: { active: true },
                    orderBy: { sortOrder: 'asc' },
                    select: {
                        countryId: true,
                        minTraderPrice: true,
                        skuCount: true,
                        availableUnits: true,
                        country: {
                            select: {
                                code: true,
                                nameEn: true,
                                flagSvg: true,
                                currencyCode: true,
                                currencySymbol: true,
                            },
                        },
                    },
                },
                traders: {
                    select: { trader: { select: { id: true, name: true, code: true } } },
                },
            },
        });
        const mapped = rows.map((p) => {
            const priced = p.offers.filter((o) => o.minTraderPrice !== null);
            const cheapest = priced.reduce((best, o) => !best || o.minTraderPrice.lessThan(best.minTraderPrice) ? o : best, undefined);
            return {
                id: String(p.id),
                slug: p.slug,
                title: p.titleEn,
                titleAr: p.titleAr ?? undefined,
                thumbnail: p.thumbnail ?? undefined,
                categoryName: p.category?.nameEn ?? undefined,
                isDropshipping: p.isDropshipping,
                isWholesale: p.isWholesale,
                availability: p.availability,
                perishable: p.perishable,
                status: p.status,
                countryCodes: p.offers.map((o) => o.country.code.toUpperCase()),
                markets: p.offers.map((o) => ({
                    code: o.country.code.toUpperCase(),
                    name: o.country.nameEn,
                    flagSvg: o.country.flagSvg || undefined,
                })),
                traders: (p.traders ?? []).map((pt) => ({
                    id: pt.trader.id,
                    name: pt.trader.name,
                    code: pt.trader.code,
                })),
                skuCount: p.offers.reduce((n, o) => n + o.skuCount, 0),
                availableUnits: p.offers.reduce((n, o) => n + o.availableUnits, 0),
                fromPrice: cheapest?.minTraderPrice?.toFixed(2),
                currencyCode: cheapest?.country.currencyCode,
                currencySymbol: cheapest?.country.currencySymbol ?? cheapest?.country.currencyCode,
                servicesUnits: 0,
                servicesPrice: undefined,
                servicesCurrencySymbol: undefined,
                createdAt: p.createdAt.toISOString(),
                updatedAt: p.updatedAt.toISOString(),
                createdById: p.createdBy === null ? undefined : String(p.createdBy),
                createdByLabel: undefined,
                source: savedIds
                    ? savedIds.has(p.id)
                        ? 'marketplace'
                        : 'services'
                    : undefined,
            };
        });
        const needsFallback = mapped.filter((r) => !r.fromPrice && r.isWholesale);
        if (needsFallback.length) {
            const sellPrices = await this.db.productSellPrice.findMany({
                where: {
                    productId: { in: needsFallback.map((r) => Number(r.id)) },
                    sellPrice: { not: null },
                    active: true,
                    deletedAt: null,
                },
                select: {
                    productId: true,
                    sellPrice: true,
                    country: { select: { currencyCode: true, currencySymbol: true } },
                },
            });
            const best = new Map();
            for (const sp of sellPrices) {
                const current = best.get(sp.productId);
                if (!current || sp.sellPrice.lessThan(current.price)) {
                    best.set(sp.productId, {
                        price: sp.sellPrice,
                        currency: sp.country.currencyCode,
                        symbol: sp.country.currencySymbol ?? sp.country.currencyCode,
                    });
                }
            }
            for (const r of needsFallback) {
                const hit = best.get(Number(r.id));
                if (hit) {
                    r.fromPrice = hit.price.toFixed(2);
                    r.currencyCode = hit.currency;
                    r.currencySymbol = hit.symbol;
                }
            }
        }
        const pageIds = mapped.map((r) => Number(r.id));
        const svcGroups = pageIds.length
            ? await this.db.productSku.groupBy({
                by: ['productId'],
                where: {
                    productId: { in: pageIds },
                    saleType: 'wholesale',
                    active: true,
                    deletedAt: null,
                    ...(args.merchantId ? { merchantId: BigInt(args.merchantId) } : {}),
                },
                _sum: { stock: true },
                _min: { id: true },
            })
            : [];
        if (svcGroups.length) {
            const firsts = await this.db.productSku.findMany({
                where: { id: { in: svcGroups.map((g) => g._min.id) } },
                select: { id: true, traderPrice: true, countryId: true },
            });
            const firstById = new Map(firsts.map((f) => [f.id, f]));
            const src = new Map(rows.map((p) => [p.id, p]));
            for (const g of svcGroups) {
                const r = mapped.find((m) => Number(m.id) === g.productId);
                if (!r)
                    continue;
                r.servicesUnits = g._sum.stock ?? 0;
                const first = firstById.get(g._min.id);
                const offer = src
                    .get(g.productId)
                    ?.offers.find((o) => o.countryId === first?.countryId);
                if (first?.traderPrice && offer) {
                    r.servicesPrice = first.traderPrice.toFixed(2);
                    r.servicesCurrencySymbol =
                        offer.country.currencySymbol ?? offer.country.currencyCode;
                }
            }
        }
        return { rows: mapped, pageInfo: info };
    }
    async skusForProducts(productIds, merchantId) {
        const out = new Map();
        if (productIds.length === 0)
            return out;
        const rows = await this.db.productSku.findMany({
            where: {
                productId: { in: productIds },
                deletedAt: null,
                ...(merchantId
                    ? { saleType: 'wholesale', merchantId: BigInt(merchantId) }
                    : {}),
            },
            orderBy: { id: 'asc' },
            select: {
                productId: true,
                skuList: { select: { code: true } },
                stock: true,
                traderPrice: true,
                saleType: true,
                country: { select: { nameEn: true, currencyCode: true } },
            },
        });
        for (const r of rows) {
            const list = out.get(r.productId) ?? [];
            list.push({
                code: r.skuList.code,
                stock: r.stock,
                price: r.traderPrice?.toFixed(2),
                currencyCode: r.country.currencyCode,
                countryName: r.country.nameEn,
                supplyModel: r.saleType === 'dropshipping' ? 'Drop-shipping' : 'Wholesale',
            });
            out.set(r.productId, list);
        }
        for (const [id, list] of out) {
            out.set(id, [
                ...list.filter((s) => s.supplyModel === 'Drop-shipping'),
                ...list.filter((s) => s.supplyModel !== 'Drop-shipping'),
            ]);
        }
        return out;
    }
    async shopifyProducts(productIds, merchantId) {
        if (productIds.length === 0)
            return [];
        const rows = await this.db.product.findMany({
            where: { id: { in: productIds } },
            select: {
                id: true,
                slug: true,
                titleEn: true,
                titleAr: true,
                descriptionEn: true,
                descriptionAr: true,
                keywords: true,
                price: true,
                compareAtPrice: true,
                thumbnail: true,
                images: true,
                status: true,
                availability: true,
                category: { select: { nameEn: true } },
                product_skus: {
                    where: {
                        deletedAt: null,
                        active: true,
                        ...(merchantId
                            ? { saleType: 'wholesale', merchantId: BigInt(merchantId) }
                            : {}),
                    },
                    orderBy: [{ saleType: 'asc' }, { id: 'asc' }],
                    select: {
                        varietyKey: true,
                        stock: true,
                        traderPrice: true,
                        skuList: { select: { code: true } },
                        country: { select: { nameEn: true, currencyCode: true } },
                    },
                },
            },
        });
        const byId = new Map(rows.map((p) => [p.id, p]));
        return productIds.flatMap((id) => {
            const p = byId.get(id);
            if (!p)
                return [];
            return [
                {
                    handle: p.slug,
                    title: p.titleEn || p.titleAr,
                    body: p.descriptionEn || p.descriptionAr || '',
                    type: p.category?.nameEn ?? '',
                    tags: p.keywords ?? '',
                    published: p.status === 'accepted_admin' && p.availability,
                    compareAtPrice: p.compareAtPrice?.toFixed(2) ?? '',
                    images: (0, catalog_product_service_1.parseImages)(p.images, p.thumbnail).map(shopify_export_1.shopifyImageUrl),
                    variants: p.product_skus.map((s) => ({
                        sku: s.skuList.code,
                        options: (0, catalog_product_service_1.parseVarietyKey)(s.varietyKey),
                        country: s.country.nameEn,
                        currency: s.country.currencyCode,
                        price: (s.traderPrice ?? p.price)?.toFixed(2) ?? '',
                        stock: s.stock,
                    })),
                },
            ];
        });
    }
    static COUNTRY_SORTS = {
        sortOrder: (dir) => ({ sortOrder: dir }),
        name: (dir) => ({ nameEn: dir }),
        code: (dir) => ({ code: dir }),
        currency: (dir) => ({ currencyCode: dir }),
        rate: (dir) => ({ exchangeRate: dir }),
        usdPerUnit: (dir) => ({ exchangeRate: dir === 'asc' ? 'desc' : 'asc' }),
        products: (dir) => ({ productsCount: dir }),
        active: (dir) => ({ active: dir }),
        lanesIn: (dir) => ({ lanesTo: { _count: dir } }),
    };
    async countries(args) {
        return this.reads.read('countries.list', args, [], () => this.loadCountries(args));
    }
    async loadCountries(args) {
        const where = { deletedAt: null };
        const picked = (0, admin_util_1.numericIds)(args.ids);
        if (picked)
            where.id = { in: picked };
        Object.assign(where, (0, search_query_1.searchWhere)(args.search, (q) => [
            { nameEn: { contains: q } },
            { nameAr: { contains: q } },
            { code: { contains: q } },
            { currencyCode: { contains: q } },
        ], (id) => {
            const n = (0, search_query_1.intId)(id);
            return n === null ? null : { id: n };
        }));
        if (args.active !== undefined)
            where.active = args.active;
        const total = await this.counts.count('countries', where, () => this.db.country.count({ where }));
        const { skip, take, info } = (0, admin_util_1.paginate)(args, total);
        const rows = await this.db.country.findMany({
            where,
            orderBy: (0, admin_util_1.orderBy)(AdminCatalogService_1.COUNTRY_SORTS, args.sort, args.dir, 'sortOrder'),
            skip,
            take,
            select: {
                id: true,
                code: true,
                nameEn: true,
                nameAr: true,
                flagSvg: true,
                image: true,
                sortOrder: true,
                currencyCode: true,
                currencySymbol: true,
                exchangeRate: true,
                rateUpdatedAt: true,
                active: true,
                productsCount: true,
                fees: {
                    select: { deliveryFee: true, rtoFee: true, callcenterFee: true },
                },
                _count: { select: { lanesTo: true } },
            },
        });
        const ids = rows.map((c) => c.id);
        const [cityCounts, areaCounts] = ids.length
            ? await Promise.all([
                this.db.city.groupBy({
                    by: ['countryId'],
                    where: { countryId: { in: ids }, deletedAt: null },
                    _count: { _all: true },
                }),
                this.db.$queryRaw(generated_1.Prisma.sql `SELECT c.country_id AS country_id, COUNT(*) AS n
                        FROM areas a JOIN cities c ON c.id = a.city_id
                        WHERE c.country_id IN (${generated_1.Prisma.join(ids)})
                          AND a.deleted_at IS NULL AND c.deleted_at IS NULL
                        GROUP BY c.country_id`),
            ])
            : [[], []];
        const citiesBy = new Map(cityCounts.map((r) => [r.countryId, r._count._all]));
        const areasBy = new Map(areaCounts.map((r) => [Number(r.country_id), Number(r.n)]));
        return {
            rows: rows.map((c) => ({
                id: String(c.id),
                code: c.code.toUpperCase(),
                name: c.nameEn,
                nameAr: c.nameAr || undefined,
                flagSvg: c.flagSvg || undefined,
                image: c.image || undefined,
                sortOrder: c.sortOrder,
                currencyCode: c.currencyCode,
                currencySymbol: c.currencySymbol ?? undefined,
                exchangeRate: c.exchangeRate.toFixed(6),
                rateUpdatedAt: c.rateUpdatedAt?.toISOString(),
                usdPerUnit: c.exchangeRate.isZero()
                    ? '—'
                    : new generated_1.Prisma.Decimal(1).dividedBy(c.exchangeRate).toFixed(6),
                active: c.active,
                productsCount: c.productsCount,
                inboundLanes: c._count.lanesTo,
                citiesCount: citiesBy.get(c.id) ?? 0,
                areasCount: areasBy.get(c.id) ?? 0,
                fulfillmentFee: c.fees
                    ? c.fees.deliveryFee.plus(c.fees.callcenterFee).toFixed(2)
                    : undefined,
                deliveryFee: c.fees ? c.fees.deliveryFee.toFixed(2) : undefined,
                rtoFee: c.fees ? c.fees.rtoFee.toFixed(2) : undefined,
                callcenterFee: c.fees ? c.fees.callcenterFee.toFixed(2) : undefined,
            })),
            pageInfo: info,
        };
    }
    static CITY_SORTS = {
        sortOrder: (dir) => ({ sortOrder: dir }),
        name: (dir) => ({ nameEn: dir }),
        country: (dir) => ({ country: { nameEn: dir } }),
        active: (dir) => ({ active: dir }),
    };
    static AREA_SORTS = {
        sortOrder: (dir) => ({ sortOrder: dir }),
        name: (dir) => ({ nameEn: dir }),
        city: (dir) => ({ city: { nameEn: dir } }),
        active: (dir) => ({ active: dir }),
    };
    async cities(args) {
        return this.reads.read('cities.list', args, [], () => this.loadCities(args));
    }
    async loadCities(args) {
        const where = {
            deletedAt: null,
            country: { deletedAt: null },
        };
        const picked = (0, admin_util_1.numericIds)(args.ids);
        if (picked)
            where.id = { in: picked.map(BigInt) };
        if (args.countryId)
            where.countryId = args.countryId;
        if (args.active !== undefined)
            where.active = args.active;
        Object.assign(where, (0, search_query_1.searchWhere)(args.search, (q) => [{ nameEn: { contains: q } }, { nameAr: { contains: q } }], (id) => ({ id })));
        const total = await this.counts.count('cities', where, () => this.db.city.count({ where }));
        const { skip, take, info } = (0, admin_util_1.paginate)(args, total);
        const rows = await this.db.city.findMany({
            where,
            orderBy: (0, admin_util_1.orderBy)(AdminCatalogService_1.CITY_SORTS, args.sort, args.dir, 'sortOrder'),
            skip,
            take,
            select: {
                id: true,
                nameEn: true,
                nameAr: true,
                countryId: true,
                active: true,
                sortOrder: true,
                country: { select: { nameEn: true, code: true, flagSvg: true } },
            },
        });
        const ids = rows.map((r) => r.id);
        const areaCounts = ids.length
            ? await this.db.area.groupBy({
                by: ['cityId'],
                where: { cityId: { in: ids }, deletedAt: null },
                _count: { _all: true },
            })
            : [];
        const areasBy = new Map(areaCounts.map((r) => [r.cityId, r._count._all]));
        return {
            rows: rows.map((r) => ({
                id: String(r.id),
                nameEn: r.nameEn,
                nameAr: r.nameAr,
                countryId: r.countryId,
                countryName: r.country.nameEn,
                countryCode: r.country.code.toUpperCase(),
                flagSvg: r.country.flagSvg || undefined,
                active: r.active,
                sortOrder: r.sortOrder,
                areasCount: areasBy.get(r.id) ?? 0,
            })),
            pageInfo: info,
        };
    }
    async areas(args) {
        return this.reads.read('areas.list', args, [], () => this.loadAreas(args));
    }
    async loadAreas(args) {
        const where = {
            deletedAt: null,
            city: { deletedAt: null },
        };
        const picked = (0, admin_util_1.numericIds)(args.ids);
        if (picked)
            where.id = { in: picked.map(BigInt) };
        if (args.cityId)
            where.cityId = BigInt(args.cityId);
        if (args.countryId)
            where.city = { deletedAt: null, countryId: args.countryId };
        if (args.active !== undefined)
            where.active = args.active;
        Object.assign(where, (0, search_query_1.searchWhere)(args.search, (q) => [{ nameEn: { contains: q } }, { nameAr: { contains: q } }], (id) => ({ id })));
        const total = await this.counts.count('areas', where, () => this.db.area.count({ where }));
        const { skip, take, info } = (0, admin_util_1.paginate)(args, total);
        const rows = await this.db.area.findMany({
            where,
            orderBy: (0, admin_util_1.orderBy)(AdminCatalogService_1.AREA_SORTS, args.sort, args.dir, 'sortOrder'),
            skip,
            take,
            select: {
                id: true,
                nameEn: true,
                nameAr: true,
                cityId: true,
                active: true,
                sortOrder: true,
                city: {
                    select: {
                        nameEn: true,
                        countryId: true,
                        country: { select: { nameEn: true } },
                    },
                },
            },
        });
        return {
            rows: rows.map((r) => ({
                id: String(r.id),
                nameEn: r.nameEn,
                nameAr: r.nameAr,
                cityId: String(r.cityId),
                cityName: r.city.nameEn,
                countryId: r.city.countryId,
                countryName: r.city.country.nameEn,
                active: r.active,
                sortOrder: r.sortOrder,
            })),
            pageInfo: info,
        };
    }
    async country(id) {
        return this.reads.read('countries.one', { id }, [], () => this.loadCountry(id));
    }
    async loadCountry(id) {
        const row = await this.db.country.findFirst({
            where: { id, deletedAt: null },
            select: {
                id: true,
                nameAr: true,
                nameEn: true,
                nameRu: true,
                code: true,
                flagSvg: true,
                image: true,
                active: true,
                sortOrder: true,
                currencyCode: true,
                currencySymbol: true,
                exchangeRate: true,
                fees: {
                    select: {
                        deliveryFee: true,
                        rtoFee: true,
                        callcenterFee: true,
                    },
                },
            },
        });
        if (!row)
            throw app_exception_1.AppException.notFound('That country does not exist.');
        return {
            id: String(row.id),
            nameAr: row.nameAr,
            nameEn: row.nameEn,
            nameRu: row.nameRu,
            code: row.code.toUpperCase(),
            flagSvg: row.flagSvg || undefined,
            image: row.image ?? undefined,
            active: row.active,
            sortOrder: row.sortOrder,
            currencyCode: row.currencyCode,
            currencySymbol: row.currencySymbol ?? undefined,
            exchangeRate: row.exchangeRate.toFixed(6),
            deliveryFee: row.fees?.deliveryFee.toFixed(2),
            rtoFee: row.fees?.rtoFee.toFixed(2),
            callcenterFee: row.fees?.callcenterFee.toFixed(2),
        };
    }
    static TRADER_SORTS = {
        name: (dir) => ({ name: dir }),
        code: (dir) => ({ code: dir }),
        active: (dir) => ({ active: dir }),
        createdAt: (dir) => ({ createdAt: dir }),
    };
    async traders(args) {
        return this.reads.read('traders.list', args, [], () => this.loadTraders(args));
    }
    async loadTraders(args) {
        const where = {
            deletedAt: null,
            ...(args.active !== undefined ? { active: args.active } : {}),
            ...(args.search?.trim()
                ? {
                    OR: [
                        { name: { contains: args.search.trim() } },
                        { code: { contains: args.search.trim() } },
                    ],
                }
                : {}),
        };
        const total = await this.counts.count('traders', where, () => this.db.trader.count({ where }));
        const { skip, take, info } = (0, admin_util_1.paginate)(args, total);
        const rows = await this.db.trader.findMany({
            where,
            orderBy: (0, admin_util_1.orderBy)(AdminCatalogService_1.TRADER_SORTS, args.sort, args.dir, 'name'),
            skip,
            take,
        });
        return {
            rows: rows.map((r) => ({
                id: r.id,
                name: r.name,
                code: r.code,
                active: r.active,
                createdAt: r.createdAt.toISOString(),
                updatedAt: r.updatedAt.toISOString(),
            })),
            pageInfo: info,
        };
    }
    async lanes(args) {
        return this.reads.read('lanes.list', args, [], () => this.loadLanes(args));
    }
    async loadLanes(args) {
        const where = { deletedAt: null };
        Object.assign(where, (0, search_query_1.searchWhere)(args.search, (q) => [{ nameEn: { contains: q } }, { code: { contains: q } }], (id) => {
            const n = (0, search_query_1.intId)(id);
            return n === null ? null : { id: n };
        }));
        if (args.toCountryCode)
            where.code = args.toCountryCode.toUpperCase();
        const total = await this.counts.count('countries', where, () => this.db.country.count({ where }));
        const { skip, take, info } = (0, admin_util_1.paginate)(args, total);
        const countries = await this.db.country.findMany({
            where,
            orderBy: (0, admin_util_1.orderBy)({
                ...AdminCatalogService_1.COUNTRY_SORTS,
                destination: (dir) => ({ nameEn: dir }),
                origins: (dir) => ({ lanesTo: { _count: dir } }),
            }, args.sort, args.dir, 'sortOrder'),
            skip,
            take,
            select: {
                id: true,
                code: true,
                nameEn: true,
                flagSvg: true,
                lanesTo: {
                    where: args.active === undefined ? {} : { active: args.active },
                    orderBy: { fromCountryId: 'asc' },
                    select: {
                        id: true,
                        active: true,
                        fromCountryId: true,
                        dispatchMinDays: true,
                        dispatchMaxDays: true,
                        deliveryMinDays: true,
                        deliveryMaxDays: true,
                        fromCountry: {
                            select: { id: true, code: true, nameEn: true, flagSvg: true },
                        },
                        _count: { select: { skus: true } },
                    },
                },
            },
        });
        const rows = countries.map((c) => {
            const origins = c.lanesTo.map((l) => ({
                id: String(l.id),
                fromCountryId: l.fromCountryId,
                code: l.fromCountry.code.toUpperCase(),
                name: l.fromCountry.nameEn,
                flagSvg: l.fromCountry.flagSvg || undefined,
                dispatchDays: range(l.dispatchMinDays, l.dispatchMaxDays),
                deliveryDays: range(l.deliveryMinDays, l.deliveryMaxDays),
                dispatchMinDays: l.dispatchMinDays,
                dispatchMaxDays: l.dispatchMaxDays,
                deliveryMinDays: l.deliveryMinDays,
                deliveryMaxDays: l.deliveryMaxDays,
                active: l.active,
                domestic: l.fromCountryId === c.id,
                skuCount: l._count.skus,
            }));
            return {
                countryId: String(c.id),
                countryCode: c.code.toUpperCase(),
                countryName: c.nameEn,
                flagSvg: c.flagSvg || undefined,
                origins: origins.sort((a, b) => a.domestic === b.domestic
                    ? a.name.localeCompare(b.name)
                    : a.domestic
                        ? -1
                        : 1),
                originCount: origins.length,
                unreachable: origins.length === 0,
                domesticMissing: !origins.some((o) => o.domestic),
            };
        });
        return { rows, pageInfo: info };
    }
    async lanesInto(countryId) {
        return this.reads.read('lanes.into', { countryId }, [], () => this.loadLanesInto(countryId));
    }
    async loadLanesInto(countryId) {
        const lanes = await this.db.shippingLane.findMany({
            where: { toCountryId: countryId, active: true, deletedAt: null },
            orderBy: { fromCountryId: 'asc' },
            select: {
                id: true,
                active: true,
                fromCountryId: true,
                dispatchMinDays: true,
                dispatchMaxDays: true,
                deliveryMinDays: true,
                deliveryMaxDays: true,
                fromCountry: { select: { code: true, nameEn: true, flagSvg: true } },
                _count: { select: { skus: true } },
            },
        });
        return lanes.map((l) => ({
            id: String(l.id),
            fromCountryId: l.fromCountryId,
            code: l.fromCountry.code.toUpperCase(),
            name: l.fromCountry.nameEn,
            flagSvg: l.fromCountry.flagSvg || undefined,
            dispatchDays: range(l.dispatchMinDays, l.dispatchMaxDays),
            deliveryDays: range(l.deliveryMinDays, l.deliveryMaxDays),
            dispatchMinDays: l.dispatchMinDays,
            dispatchMaxDays: l.dispatchMaxDays,
            deliveryMinDays: l.deliveryMinDays,
            deliveryMaxDays: l.deliveryMaxDays,
            active: l.active,
            domestic: l.fromCountryId === countryId,
            skuCount: l._count.skus,
        }));
    }
    static SR_SORTS = {
        createdAt: (dir) => ({ createdAt: dir }),
        id: (dir) => ({ id: dir }),
        name: (dir) => ({ name: dir }),
        status: (dir) => ({ status: dir }),
    };
    static srIds(ids) {
        const nums = (0, admin_util_1.numericIds)(ids);
        return nums?.map((n) => BigInt(n));
    }
    async serviceRequests(args) {
        return this.reads.read('service-requests.list', {
            args,
            window: (0, admin_util_1.resolveDateWindow)(args.datePreset, args.dateFrom, args.dateTo),
        }, [], () => this.loadServiceRequests(args));
    }
    async loadServiceRequests(args) {
        const w = (0, admin_util_1.resolveDateWindow)(args.datePreset, args.dateFrom, args.dateTo);
        const where = { deletedAt: null };
        const picked = AdminCatalogService_1.srIds(args.ids);
        if (picked)
            where.id = { in: picked };
        if (!picked && (w.gte || w.lt)) {
            where.createdAt = {
                ...(w.gte && { gte: w.gte }),
                ...(w.lt && { lt: w.lt }),
            };
        }
        if (args.status) {
            where.status = args.status;
        }
        if (args.service === 'logistics')
            where.wantsLogistics = true;
        else if (args.service === 'callcenter')
            where.wantsCallcenter = true;
        else if (args.service === 'full') {
            where.wantsLogistics = true;
            where.wantsCallcenter = true;
        }
        if (args.countryCode) {
            where.country = { code: args.countryCode.toUpperCase() };
        }
        if (args.hasAccount !== undefined) {
            where.userId = args.hasAccount ? { not: null } : null;
        }
        Object.assign(where, (0, search_query_1.searchWhere)(args.search, (q) => [
            { name: { contains: q } },
            { phone: { contains: q } },
            { email: { contains: q } },
        ], (id) => ({ id })));
        const total = await this.counts.count('service-requests', where, () => this.db.serviceRequest.count({ where }));
        const { skip, take, info } = (0, admin_util_1.paginate)(args, total);
        const rows = await this.db.serviceRequest.findMany({
            where,
            orderBy: (0, admin_util_1.orderBy)(AdminCatalogService_1.SR_SORTS, args.sort, args.dir, 'createdAt'),
            skip,
            take,
            select: {
                id: true,
                name: true,
                phone: true,
                email: true,
                wantsLogistics: true,
                wantsCallcenter: true,
                note: true,
                status: true,
                source: true,
                locale: true,
                createdAt: true,
                updatedAt: true,
                productId: true,
                countryId: true,
                userId: true,
                product: { select: { slug: true, titleEn: true } },
                country: { select: { code: true, nameEn: true } },
                users: {
                    select: { first_name: true, last_name: true, username: true },
                },
            },
        });
        return {
            rows: rows.map((r) => ({
                id: String(r.id),
                name: r.name,
                phone: r.phone,
                email: r.email ?? undefined,
                wantsLogistics: r.wantsLogistics,
                wantsCallcenter: r.wantsCallcenter,
                note: r.note ?? undefined,
                status: r.status,
                source: r.source,
                locale: r.locale,
                productId: r.productId != null ? String(r.productId) : undefined,
                productTitle: r.product?.titleEn ?? undefined,
                productSlug: r.product?.slug ?? undefined,
                countryCode: r.country?.code?.toUpperCase() ?? undefined,
                countryName: r.country?.nameEn ?? undefined,
                userId: r.userId != null ? String(r.userId) : undefined,
                userLabel: r.users
                    ? [r.users.first_name, r.users.last_name]
                        .filter(Boolean)
                        .join(' ')
                        .trim() || r.users.username
                    : undefined,
                createdAt: r.createdAt.toISOString(),
                updatedAt: r.updatedAt.toISOString(),
            })),
            pageInfo: info,
        };
    }
};
exports.AdminCatalogService = AdminCatalogService;
exports.AdminCatalogService = AdminCatalogService = AdminCatalogService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        admin_count_service_1.AdminCountService,
        admin_read_cache_service_1.AdminReadCacheService])
], AdminCatalogService);
//# sourceMappingURL=admin.catalog.service.js.map