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
var CatalogService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.CatalogService = exports.CARD_SELECT = void 0;
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
const generated_1 = require("../prisma/catalog/generated");
const product_status_1 = require("./product-status");
const catalog_search_service_1 = require("./catalog.search.service");
const catalog_sections_service_1 = require("./catalog.sections.service");
const catalog_inputs_1 = require("./dto/catalog.inputs");
const catalog_cursor_1 = require("./catalog.cursor");
const catalog_models_1 = require("./catalog.models");
const catalog_mappers_1 = require("./catalog.mappers");
const PUBLIC_PRODUCT = {
    status: product_status_1.PUBLIC_STATUS,
    availability: true,
    deletedAt: null,
};
exports.CARD_SELECT = {
    id: true,
    slug: true,
    sortOrder: true,
    createdAt: true,
    titleAr: true,
    titleEn: true,
    titleRu: true,
    thumbnail: true,
    badge: true,
    badgeColor: true,
    price: true,
    compareAtPrice: true,
    showPrice: true,
    isDropshipping: true,
    offers: {
        where: { active: true, deletedAt: null },
        orderBy: [{ sortOrder: 'asc' }, { countryId: 'asc' }],
        take: 1,
        select: {
            country: {
                select: {
                    code: true,
                    nameAr: true,
                    nameEn: true,
                    nameRu: true,
                    currencyCode: true,
                    currencySymbol: true,
                },
            },
        },
    },
    category: {
        select: { slug: true, nameAr: true, nameEn: true, nameRu: true },
    },
};
let CatalogService = class CatalogService {
    static { CatalogService_1 = this; }
    db;
    cache;
    sections;
    search;
    logger = new common_1.Logger(CatalogService_1.name);
    static NS = 'catalog';
    static HOME_TTL = 604_800;
    static LIST_TTL = 21_600;
    static COUNT_TTL = 21_600;
    static FACETS_TTL = 604_800;
    static WATCH_MS = 30_000;
    static LOCALES = [
        catalog_models_1.Locale.ar,
        catalog_models_1.Locale.en,
        catalog_models_1.Locale.ru,
    ];
    warmTimer;
    warmedVersion = -1;
    warming = false;
    constructor(db, cache, sections, search) {
        this.db = db;
        this.cache = cache;
        this.sections = sections;
        this.search = search;
    }
    onModuleInit() {
        void this.warmIfStale('startup');
        this.warmTimer = setInterval(() => {
            void this.warmIfStale('watch');
        }, CatalogService_1.WATCH_MS);
        this.warmTimer.unref();
    }
    async warmIfStale(reason) {
        if (this.warming || !this.cache.isUp)
            return;
        const version = await this.cache.version(CatalogService_1.NS);
        if (version === this.warmedVersion)
            return;
        this.warming = true;
        try {
            const ok = await this.warmAll(reason);
            if (ok)
                this.warmedVersion = version;
        }
        finally {
            this.warming = false;
        }
    }
    onModuleDestroy() {
        if (this.warmTimer)
            clearInterval(this.warmTimer);
    }
    async warmAll(reason) {
        if (!this.cache.isUp)
            return false;
        let allOk = true;
        for (const locale of CatalogService_1.LOCALES) {
            try {
                const doc = await this.buildHomePage(locale);
                await this.cache.set(await this.key(`home:${locale}`), doc, CatalogService_1.HOME_TTL);
            }
            catch (e) {
                allOk = false;
                this.logger.error(`Homepage warm (${reason}, ${locale}) failed: ${e.message}`);
            }
        }
        return allOk;
    }
    async key(suffix) {
        const v = await this.cache.version(CatalogService_1.NS);
        return `catalog:v${v}:${suffix}`;
    }
    async invalidateAll() {
        await this.cache.bumpVersion(CatalogService_1.NS);
    }
    async rewarm() {
        this.warmedVersion = -1;
        const version = await this.cache.version(CatalogService_1.NS);
        if (await this.warmAll('admin-flush'))
            this.warmedVersion = version;
    }
    async homePage(locale) {
        const key = await this.key(`home:${locale}`);
        return this.cache.getOrLoad(key, CatalogService_1.HOME_TTL, () => this.buildHomePage(locale));
    }
    async buildHomePage(locale) {
        const sections = await this.sections.resolved(locale);
        const now = new Date();
        const [banners, categories, countries, collections, rails] = await Promise.all([
            this.db.banner.findMany({
                where: {
                    active: true,
                    deletedAt: null,
                    AND: [
                        { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
                        { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
                    ],
                },
                orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                take: 10,
            }),
            this.db.category.findMany({
                where: { active: true, deletedAt: null },
                orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                take: 24,
            }),
            this.db.country.findMany({
                where: { active: true, deletedAt: null },
                orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                take: 40,
            }),
            this.db.collection.findMany({
                where: { active: true, deletedAt: null },
                orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                take: 12,
            }),
            Promise.all(sections.map((s) => this.rail(s.key, s.badge, s.title, s.limit, locale))),
        ]);
        return {
            banners: banners.map((b) => (0, catalog_mappers_1.toBanner)(b, locale)),
            categories: categories.map((c) => (0, catalog_mappers_1.toCategoryTile)(c, locale)),
            countries: countries.map((c) => (0, catalog_mappers_1.toCountryTile)(c, locale)),
            collections: collections.map((c) => (0, catalog_mappers_1.toCollectionTile)(c, locale)),
            rails: rails.filter((r) => r.items.length > 0),
        };
    }
    async rail(key, badge, title, limit, locale) {
        const where = {
            ...PUBLIC_PRODUCT,
            badge,
        };
        const [rows, totalCount] = await Promise.all([
            this.db.product.findMany({
                where,
                orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                take: limit,
                select: exports.CARD_SELECT,
            }),
            this.db.product.count({ where }),
        ]);
        return {
            key,
            badge,
            title,
            totalCount,
            items: rows.map((r) => (0, catalog_mappers_1.toProductCard)(r, locale)),
        };
    }
    async products(args) {
        const key = await this.key(`list:${this.argsFingerprint(args)}`);
        return this.cache.getOrLoad(key, CatalogService_1.LIST_TTL, () => this.loadProducts(args));
    }
    async loadProducts(args) {
        const searchIds = args.q ? await this.search.matchIds(args.q) : undefined;
        const where = this.buildWhere(args, searchIds);
        const orderBy = this.buildOrderBy(args.sort);
        const take = args.limit + 1;
        const skip = args.page ? (args.page - 1) * args.limit : undefined;
        const cursorWhere = !skip && args.after ? this.buildCursorWhere(args.sort, args.after) : undefined;
        const finalWhere = cursorWhere
            ? { AND: [where, cursorWhere] }
            : where;
        const [rows, totalCount] = await Promise.all([
            this.db.product.findMany({
                where: finalWhere,
                orderBy,
                take,
                ...(skip ? { skip } : {}),
                select: exports.CARD_SELECT,
            }),
            this.countFor(where),
        ]);
        const hasNextPage = rows.length > args.limit;
        const rowsPage = hasNextPage ? rows.slice(0, args.limit) : rows;
        const last = rowsPage[rowsPage.length - 1];
        return {
            items: rowsPage.map((r) => (0, catalog_mappers_1.toProductCard)(r, args.locale)),
            pageInfo: {
                hasNextPage,
                endCursor: last
                    ? (0, catalog_cursor_1.encodeCursor)({ v: this.cursorValue(args.sort, last), id: last.id })
                    : undefined,
            },
            totalCount,
            totalCountRounded: (0, catalog_mappers_1.roundCount)(totalCount),
        };
    }
    async countFor(where) {
        const key = await this.key(`count:${this.whereFingerprint(where)}`);
        return this.cache.getOrLoad(key, CatalogService_1.COUNT_TTL, () => this.db.product.count({ where }));
    }
    buildWhere(args, searchIds) {
        const and = [];
        and.push({ deletedAt: null });
        and.push({ status: product_status_1.PUBLIC_STATUS });
        and.push({ availability: true });
        if (args.fulfillmentTypes?.length) {
            const or = [];
            if (args.fulfillmentTypes.includes(catalog_inputs_1.FulfillmentType.IN_HOUSE)) {
                or.push({ isDropshipping: true });
            }
            if (args.fulfillmentTypes.includes(catalog_inputs_1.FulfillmentType.SERVICES)) {
                or.push({ isWholesale: true });
            }
            if (or.length)
                and.push({ OR: or });
        }
        if (args.categories?.length) {
            and.push({ category: { slug: { in: args.categories } } });
        }
        if (args.countries?.length) {
            and.push({
                offers: {
                    some: {
                        active: true,
                        country: { code: { in: args.countries.map((c) => c.toLowerCase()) } },
                    },
                },
            });
        }
        if (args.collections?.length) {
            and.push({
                collections: {
                    some: { collection: { slug: { in: args.collections } } },
                },
            });
        }
        if (args.badges?.length) {
            and.push({ badge: { in: args.badges } });
        }
        if (args.minPrice != null || args.maxPrice != null) {
            and.push({
                price: {
                    ...(args.minPrice != null
                        ? { gte: new generated_1.Prisma.Decimal(args.minPrice) }
                        : {}),
                    ...(args.maxPrice != null
                        ? { lte: new generated_1.Prisma.Decimal(args.maxPrice) }
                        : {}),
                },
            });
        }
        if (searchIds !== undefined) {
            and.push({ id: { in: searchIds } });
        }
        return and.length === 1 ? and[0] : { AND: and };
    }
    buildOrderBy(sort) {
        switch (sort) {
            case catalog_inputs_1.ProductSort.NEWEST:
                return [{ createdAt: 'desc' }, { id: 'desc' }];
            case catalog_inputs_1.ProductSort.PRICE_ASC:
                return [{ price: 'asc' }, { id: 'asc' }];
            case catalog_inputs_1.ProductSort.PRICE_DESC:
                return [{ price: 'desc' }, { id: 'desc' }];
            default:
                return [{ sortOrder: 'asc' }, { id: 'asc' }];
        }
    }
    cursorValue(sort, row) {
        switch (sort) {
            case catalog_inputs_1.ProductSort.NEWEST:
                return row.createdAt.toISOString();
            case catalog_inputs_1.ProductSort.PRICE_ASC:
            case catalog_inputs_1.ProductSort.PRICE_DESC:
                return row.price ? row.price.toFixed(2) : '';
            default:
                return String(row.sortOrder);
        }
    }
    buildCursorWhere(sort, after) {
        const { v, id } = (0, catalog_cursor_1.decodeCursor)(after);
        const seek = (field, value, dir) => {
            const cmp = dir === 'asc' ? 'gt' : 'lt';
            const idCmp = dir === 'asc' ? 'gt' : 'lt';
            return {
                OR: [
                    { [field]: { [cmp]: value } },
                    { AND: [{ [field]: value }, { id: { [idCmp]: id } }] },
                ],
            };
        };
        switch (sort) {
            case catalog_inputs_1.ProductSort.NEWEST:
                return seek('createdAt', new Date(v), 'desc');
            case catalog_inputs_1.ProductSort.PRICE_ASC:
                return seek('price', new generated_1.Prisma.Decimal(v || '0'), 'asc');
            case catalog_inputs_1.ProductSort.PRICE_DESC:
                return seek('price', new generated_1.Prisma.Decimal(v || '0'), 'desc');
            default:
                return seek('sortOrder', Number(v) || 0, 'asc');
        }
    }
    argsFingerprint(args) {
        const norm = {
            l: args.locale,
            cat: [...(args.categories ?? [])].sort(),
            cty: [...(args.countries ?? [])].map((c) => c.toLowerCase()).sort(),
            col: [...(args.collections ?? [])].sort(),
            bdg: [...(args.badges ?? [])].sort(),
            min: args.minPrice ?? null,
            max: args.maxPrice ?? null,
            ft: [...(args.fulfillmentTypes ?? [])].sort(),
            q: args.q?.trim().toLowerCase() ?? '',
            s: args.sort,
            a: args.after ?? '',
            p: args.page ?? 0,
            n: args.limit,
        };
        return (0, node_crypto_1.createHash)('sha1').update(JSON.stringify(norm)).digest('base64url');
    }
    whereFingerprint(where) {
        return (0, node_crypto_1.createHash)('sha1').update(JSON.stringify(where)).digest('base64url');
    }
    async facets(locale) {
        const key = await this.key(`facets:${locale}`);
        return this.cache.getOrLoad(key, CatalogService_1.FACETS_TTL, async () => {
            const [categories, countries, collections, sections, badgeGroups, priceRange,] = await Promise.all([
                this.db.category.findMany({
                    where: { active: true, deletedAt: null },
                    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                }),
                this.db.country.findMany({
                    where: { active: true, deletedAt: null },
                    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                }),
                this.db.collection.findMany({
                    where: { active: true, deletedAt: null },
                    orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
                }),
                this.sections.resolved(locale),
                this.db.product.groupBy({
                    by: ['badge'],
                    where: { ...PUBLIC_PRODUCT, badge: { not: null } },
                    _count: { _all: true },
                }),
                this.db.product.aggregate({
                    where: { ...PUBLIC_PRODUCT, price: { not: null } },
                    _min: { price: true },
                    _max: { price: true },
                }),
            ]);
            const titleByBadge = new Map(sections.map((s) => [s.badge, s.title]));
            const badges = badgeGroups
                .filter((g) => Boolean(g.badge))
                .sort((a, b) => b._count._all - a._count._all)
                .map((g) => ({
                badge: g.badge,
                title: titleByBadge.get(g.badge) ?? g.badge,
            }));
            return {
                categories: categories.map((c) => (0, catalog_mappers_1.toCategoryTile)(c, locale)),
                countries: countries.map((c) => (0, catalog_mappers_1.toCountryTile)(c, locale)),
                collections: collections.map((c) => (0, catalog_mappers_1.toCollectionTile)(c, locale)),
                badges,
                minPrice: priceRange._min.price
                    ? Math.floor(priceRange._min.price.toNumber())
                    : 0,
                maxPrice: priceRange._max.price
                    ? Math.ceil(priceRange._max.price.toNumber())
                    : 0,
            };
        });
    }
    async slugsForSitemap(afterId = 0, take = 1000) {
        return this.db.product.findMany({
            where: { ...PUBLIC_PRODUCT, id: { gt: afterId } },
            orderBy: { id: 'asc' },
            take,
            select: { id: true, slug: true, updatedAt: true },
        });
    }
};
exports.CatalogService = CatalogService;
exports.CatalogService = CatalogService = CatalogService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        catalog_sections_service_1.CatalogSectionsService,
        catalog_search_service_1.CatalogSearchService])
], CatalogService);
//# sourceMappingURL=catalog.service.js.map