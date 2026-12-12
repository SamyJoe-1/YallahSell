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
var CatalogSearchService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.CatalogSearchService = void 0;
const common_1 = require("@nestjs/common");
const public_urls_1 = require("../common/public-urls");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
const generated_1 = require("../prisma/catalog/generated");
const catalog_mappers_1 = require("./catalog.mappers");
const product_status_1 = require("./product-status");
const VISIBLE_SQL_P = (0, product_status_1.publicProductSql)('p');
const VISIBLE_SQL = (0, product_status_1.publicProductSql)();
let CatalogSearchService = class CatalogSearchService {
    static { CatalogSearchService_1 = this; }
    db;
    cache;
    logger = new common_1.Logger(CatalogSearchService_1.name);
    static TTL = 21_600;
    static CANDIDATES = 40;
    static MATCH_CAP = 2000;
    constructor(db, cache) {
        this.db = db;
        this.cache = cache;
    }
    async suggest(qRaw, locale, limit) {
        const q = this.normalize(qRaw);
        if (q.length < 2)
            return [];
        const v = await this.cache.version('catalog');
        const key = `catalog:v${v}:search:${locale}:${limit}:${q}`;
        return this.cache.getOrLoad(key, CatalogSearchService_1.TTL, () => this.run(q, locale, limit));
    }
    async run(q, locale, limit) {
        const expr = this.booleanExpression(q);
        const [titleRows, skuProductIds] = await Promise.all([
            expr
                ? this.db
                    .$queryRaw `
              SELECT p.id, p.slug, p.title_ar, p.title_en, p.title_ru, p.thumbnail,
                     c.name_ar AS cat_ar, c.name_en AS cat_en, c.name_ru AS cat_ru,
                     MATCH(p.title_ar, p.title_en, p.title_ru)
                       AGAINST (${expr} IN BOOLEAN MODE) AS score
                FROM products p
                LEFT JOIN categories c ON c.id = p.category_id
               WHERE ${VISIBLE_SQL_P}
                 AND MATCH(p.title_ar, p.title_en, p.title_ru)
                       AGAINST (${expr} IN BOOLEAN MODE)
               ORDER BY score DESC, p.sort_order ASC, p.id ASC
               LIMIT ${generated_1.Prisma.raw(String(CatalogSearchService_1.CANDIDATES))}
            `
                    .catch((e) => {
                    this.logger.error(`Title search failed for "${q}": ${e.message}`);
                    return [];
                })
                : Promise.resolve([]),
            this.skuProductIds(q),
        ]);
        const titleIds = new Set(titleRows.map((r) => Number(r.id)));
        const extraIds = skuProductIds.filter((id) => !titleIds.has(id));
        let skuRows = [];
        if (extraIds.length > 0) {
            const idList = generated_1.Prisma.raw(extraIds.join(','));
            try {
                skuRows = await this.db.$queryRaw `
          SELECT p.id, p.slug, p.title_ar, p.title_en, p.title_ru, p.thumbnail,
                 c.name_ar AS cat_ar, c.name_en AS cat_en, c.name_ru AS cat_ru,
                 0 AS score
            FROM products p
            LEFT JOIN categories c ON c.id = p.category_id
           WHERE p.id IN (${idList})
             AND ${VISIBLE_SQL_P}
        `;
            }
            catch (e) {
                this.logger.error(`SKU product fetch failed for "${q}": ${e.message}`);
            }
        }
        const rows = [...titleRows, ...skuRows];
        if (rows.length === 0)
            return [];
        const skuIds = new Set(skuProductIds);
        return rows
            .map((r) => {
            const title = (0, catalog_mappers_1.pickLocale)(locale, {
                ar: r.title_ar,
                en: r.title_en,
                ru: r.title_ru,
            });
            const rank = this.rank(title, q, Number(r.score));
            return { row: r, title, rank: skuIds.has(Number(r.id)) ? rank + 1e6 : rank };
        })
            .sort((a, b) => b.rank - a.rank)
            .slice(0, limit)
            .map(({ row, title }) => ({
            id: String(row.id),
            slug: row.slug,
            title,
            thumbnail: (0, public_urls_1.absoluteUploadUrl)(row.thumbnail),
            categoryName: (0, catalog_mappers_1.pickLocale)(locale, {
                ar: row.cat_ar,
                en: row.cat_en,
                ru: row.cat_ru,
            }) || undefined,
        }));
    }
    async matchIds(qRaw) {
        const q = this.normalize(qRaw);
        if (q.length < 2)
            return [];
        const v = await this.cache.version('catalog');
        const key = `catalog:v${v}:searchids:${q}`;
        return this.cache.getOrLoad(key, CatalogSearchService_1.TTL, async () => {
            const expr = this.booleanExpression(q);
            const [titleIds, skuIds] = await Promise.all([
                expr
                    ? this.db
                        .$queryRaw `
                SELECT id
                  FROM products
                 WHERE ${VISIBLE_SQL}
                   AND MATCH(title_ar, title_en, title_ru)
                         AGAINST (${expr} IN BOOLEAN MODE)
                 LIMIT ${generated_1.Prisma.raw(String(CatalogSearchService_1.MATCH_CAP))}
              `
                        .then((rows) => rows.map((r) => Number(r.id)))
                        .catch((e) => {
                        this.logger.error(`matchIds title failed for "${q}": ${e.message}`);
                        return [];
                    })
                    : Promise.resolve([]),
                this.skuProductIds(q),
            ]);
            return [...new Set([...titleIds, ...skuIds])];
        });
    }
    async skuProductIds(q) {
        const prefix = q + '%';
        try {
            const rows = await this.db.$queryRaw `
        SELECT DISTINCT product_id
          FROM sku_list
         WHERE LOWER(code) LIKE ${prefix}
         LIMIT ${generated_1.Prisma.raw(String(CatalogSearchService_1.MATCH_CAP))}
      `;
            return rows.map((r) => Number(r.product_id));
        }
        catch (e) {
            this.logger.error(`SKU code search failed for "${q}": ${e.message}`);
            return [];
        }
    }
    normalize(raw) {
        return (raw
            .toLowerCase()
            .replace(/\p{C}/gu, '')
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 120));
    }
    booleanExpression(q) {
        const tokens = q
            .split(' ')
            .map((t) => t.replace(/[+\-><()~*"@]/g, ''))
            .filter((t) => t.length > 0);
        if (tokens.length === 0)
            return null;
        return tokens
            .map((t, i) => (i === tokens.length - 1 ? `+${t}*` : `+${t}`))
            .join(' ');
    }
    rank(title, q, score) {
        const t = title.toLowerCase();
        let r = score;
        if (t.startsWith(q))
            r += 100;
        else if (t.includes(q))
            r += 40;
        r += Math.max(0, 20 - t.length / 10);
        return r;
    }
};
exports.CatalogSearchService = CatalogSearchService;
exports.CatalogSearchService = CatalogSearchService = CatalogSearchService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService])
], CatalogSearchService);
//# sourceMappingURL=catalog.search.service.js.map