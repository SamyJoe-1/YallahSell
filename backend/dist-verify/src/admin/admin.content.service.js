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
var AdminContentService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminContentService = void 0;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const admin_count_service_1 = require("./admin.count.service");
const admin_read_cache_service_1 = require("./admin.read-cache.service");
const admin_util_1 = require("./admin.util");
const search_query_1 = require("../common/search-query");
const app_exception_1 = require("../common/errors/app.exception");
let AdminContentService = class AdminContentService {
    static { AdminContentService_1 = this; }
    db;
    counts;
    reads;
    constructor(db, counts, reads) {
        this.db = db;
        this.counts = counts;
        this.reads = reads;
    }
    static CONTENT_SORTS = {
        name: (dir) => ({ nameEn: dir }),
        sortOrder: (dir) => ({ sortOrder: dir }),
        products: (dir) => ({ productsCount: dir }),
        active: (dir) => ({ active: dir }),
    };
    async categories(args) {
        return this.reads.read('categories.list', args, [], () => this.loadCategories(args));
    }
    async loadCategories(args) {
        const where = { deletedAt: null };
        Object.assign(where, (0, search_query_1.searchWhere)(args.search, (q) => [{ nameEn: { contains: q } }, { nameAr: { contains: q } }, { slug: { contains: q } }], (id) => {
            const n = (0, search_query_1.intId)(id);
            return n === null ? null : { id: n };
        }));
        if (args.active !== undefined)
            where.active = args.active;
        const total = await this.counts.count('categories', where, () => this.db.category.count({ where }));
        const { skip, take, info } = (0, admin_util_1.paginate)(args, total);
        const rows = await this.db.category.findMany({
            where,
            orderBy: (0, admin_util_1.orderBy)(AdminContentService_1.CONTENT_SORTS, args.sort, args.dir, 'sortOrder'),
            skip,
            take,
            select: CATEGORY_SELECT,
        });
        return { rows: rows.map(toCategoryRow), pageInfo: info };
    }
    async category(id) {
        return this.reads.read('categories.one', { id }, [], async () => {
            const row = await this.db.category.findFirst({
                where: { id, deletedAt: null },
                select: CATEGORY_SELECT,
            });
            if (!row)
                throw app_exception_1.AppException.notFound('That category does not exist.');
            return toCategoryRow(row);
        });
    }
    async collections(args) {
        return this.reads.read('collections.list', args, [], () => this.loadCollections(args));
    }
    async loadCollections(args) {
        const where = { deletedAt: null };
        Object.assign(where, (0, search_query_1.searchWhere)(args.search, (q) => [{ nameEn: { contains: q } }, { slug: { contains: q } }], (id) => {
            const n = (0, search_query_1.intId)(id);
            return n === null ? null : { id: n };
        }));
        if (args.active !== undefined)
            where.active = args.active;
        const total = await this.counts.count('collections', where, () => this.db.collection.count({ where }));
        const { skip, take, info } = (0, admin_util_1.paginate)(args, total);
        const rows = await this.db.collection.findMany({
            where,
            orderBy: (0, admin_util_1.orderBy)(AdminContentService_1.CONTENT_SORTS, args.sort, args.dir, 'sortOrder'),
            skip,
            take,
            select: COLLECTION_SELECT,
        });
        return { rows: rows.map(toCollectionRow), pageInfo: info };
    }
    async collection(id) {
        return this.reads.read('collections.one', { id }, [], async () => {
            const row = await this.db.collection.findFirst({
                where: { id, deletedAt: null },
                select: COLLECTION_SELECT,
            });
            if (!row)
                throw app_exception_1.AppException.notFound('That collection does not exist.');
            return toCollectionRow(row);
        });
    }
    async banners(args) {
        const page = await this.reads.read('banners.list', args, [], () => this.loadBanners(args));
        const now = new Date();
        return {
            ...page,
            rows: page.rows.map((b) => ({ ...b, live: isLive(b, now) })),
        };
    }
    async loadBanners(args) {
        const where = { deletedAt: null };
        Object.assign(where, (0, search_query_1.searchWhere)(args.search, (q) => [{ altEn: { contains: q } }, { href: { contains: q } }], (id) => {
            const n = (0, search_query_1.intId)(id);
            return n === null ? null : { id: n };
        }));
        if (args.active !== undefined)
            where.active = args.active;
        const total = await this.counts.count('banners', where, () => this.db.banner.count({ where }));
        const { skip, take, info } = (0, admin_util_1.paginate)(args, total);
        const rows = await this.db.banner.findMany({
            where,
            orderBy: [{ sortOrder: args.dir === 'asc' ? 'asc' : 'desc' }, { id: 'desc' }],
            skip,
            take,
        });
        const now = new Date();
        return { rows: rows.map((b) => toBannerRow(b, now)), pageInfo: info };
    }
    async banner(id) {
        const row = await this.reads.read('banners.one', { id }, [], async () => {
            const found = await this.db.banner.findFirst({
                where: { id, deletedAt: null },
            });
            if (!found)
                throw app_exception_1.AppException.notFound('That banner does not exist.');
            return toBannerRow(found, new Date());
        });
        return { ...row, live: isLive(row, new Date()) };
    }
};
exports.AdminContentService = AdminContentService;
exports.AdminContentService = AdminContentService = AdminContentService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        admin_count_service_1.AdminCountService,
        admin_read_cache_service_1.AdminReadCacheService])
], AdminContentService);
function isLive(b, now) {
    const t = now.getTime();
    return (b.active &&
        (!b.startsAt || Date.parse(b.startsAt) <= t) &&
        (!b.endsAt || Date.parse(b.endsAt) >= t));
}
const CATEGORY_SELECT = {
    id: true,
    nameAr: true,
    nameEn: true,
    nameRu: true,
    slug: true,
    image: true,
    icon: true,
    active: true,
    sortOrder: true,
    productsCount: true,
};
const COLLECTION_SELECT = {
    id: true,
    nameAr: true,
    nameEn: true,
    nameRu: true,
    slug: true,
    image: true,
    active: true,
    sortOrder: true,
    productsCount: true,
};
function toCategoryRow(c) {
    return { ...c, id: String(c.id) };
}
function toCollectionRow(c) {
    return { ...c, id: String(c.id) };
}
function toBannerRow(b, now) {
    return {
        ...b,
        id: String(b.id),
        startsAt: b.startsAt?.toISOString() ?? null,
        endsAt: b.endsAt?.toISOString() ?? null,
        live: b.active &&
            (!b.startsAt || b.startsAt <= now) &&
            (!b.endsAt || b.endsAt >= now),
    };
}
//# sourceMappingURL=admin.content.service.js.map