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
var CatalogCountsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.CatalogCountsService = void 0;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
const product_status_1 = require("./product-status");
const VISIBLE_SQL_P = (0, product_status_1.publicProductSql)('p');
let CatalogCountsService = class CatalogCountsService {
    static { CatalogCountsService_1 = this; }
    db;
    cache;
    logger = new common_1.Logger(CatalogCountsService_1.name);
    static REFRESH_MS = 86_400_000;
    timer;
    constructor(db, cache) {
        this.db = db;
        this.cache = cache;
    }
    onModuleInit() {
        void this.refresh('startup');
        this.timer = setInterval(() => void this.refresh('interval'), CatalogCountsService_1.REFRESH_MS);
        this.timer.unref();
    }
    onModuleDestroy() {
        if (this.timer)
            clearInterval(this.timer);
    }
    async refresh(reason) {
        try {
            const changedCategories = await this.db.$executeRaw `
        UPDATE categories c
           SET c.products_count = (
                 SELECT COUNT(*) FROM products p
                  WHERE p.category_id = c.id
                    AND ${VISIBLE_SQL_P}
               )
      `;
            const changedCountries = await this.db.$executeRaw `
        UPDATE countries co
           SET co.products_count = (
                 SELECT COUNT(*)
                   FROM product_country_offers o
                   JOIN products p ON p.id = o.product_id
                  WHERE o.country_id = co.id
                    AND o.active = 1
                    AND ${VISIBLE_SQL_P}
               )
      `;
            const changedCollections = await this.db.$executeRaw `
        UPDATE collections cl
           SET cl.products_count = (
                 SELECT COUNT(*) FROM collection_products cp
                   JOIN products p ON p.id = cp.product_id
                  WHERE cp.collection_id = cl.id
                    AND ${VISIBLE_SQL_P}
               )
      `;
            const changed = Number(changedCategories) +
                Number(changedCountries) +
                Number(changedCollections);
            if (changed === 0) {
                this.logger.log(`Catalog counts reconciled (${reason}) — no drift, cache untouched`);
                return;
            }
            await this.cache.bumpVersion('catalog');
            this.logger.warn(`Catalog counts refreshed (${reason}) — ${changed} row(s) drifted, catalog cache invalidated`);
        }
        catch (e) {
            this.logger.error(`Catalog counts refresh (${reason}) failed: ${e.message}`);
        }
    }
};
exports.CatalogCountsService = CatalogCountsService;
exports.CatalogCountsService = CatalogCountsService = CatalogCountsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService])
], CatalogCountsService);
//# sourceMappingURL=catalog.counts.service.js.map