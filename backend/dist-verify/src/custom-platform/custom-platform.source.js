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
var CustomPlatformSource_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.CustomPlatformSource = void 0;
const common_1 = require("@nestjs/common");
const generated_1 = require("../prisma/catalog/generated");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const config_1 = require("@nestjs/config");
const product_status_1 = require("../catalog/product-status");
const catalog_product_service_1 = require("../catalog/catalog.product.service");
const catalog_mappers_1 = require("../catalog/catalog.mappers");
let CustomPlatformSource = class CustomPlatformSource {
    static { CustomPlatformSource_1 = this; }
    db;
    config;
    logger = new common_1.Logger(CustomPlatformSource_1.name);
    static BATCH = 500;
    constructor(db, config) {
        this.db = db;
        this.config = config;
    }
    async first(locale) {
        let after = 0;
        for (;;) {
            const pg = await this.page(after, 50, locale);
            if (pg.items[0])
                return pg.items[0];
            if (pg.scanned < 50)
                return null;
            after = pg.lastId;
        }
    }
    async all(locale) {
        const out = [];
        let after = 0;
        for (;;) {
            const pg = await this.page(after, CustomPlatformSource_1.BATCH, locale);
            out.push(...pg.items);
            if (pg.scanned < CustomPlatformSource_1.BATCH)
                break;
            after = pg.lastId;
        }
        return out;
    }
    async page(after, limit, locale) {
        const rows = await this.db.$queryRaw `
      SELECT p.id, p.title_ar, p.title_en, p.title_ru,
             p.description_ar, p.description_en, p.description_ru,
             p.details, p.images, p.thumbnail
        FROM products p
       WHERE ${(0, product_status_1.publicProductSql)('p')} AND p.is_dropshipping = 1 AND p.id > ${after}
       ORDER BY p.id
       LIMIT ${limit}`;
        if (rows.length === 0)
            return { scanned: 0, lastId: after, items: [] };
        const ids = rows.map((r) => Number(r.id));
        const skus = await this.db.$queryRaw `
      SELECT s.product_id, l.code, s.trader_price, s.virtual_stock, c.code AS country,
             c.currency_code AS currency, s.variety_key
        FROM product_skus s
        JOIN sku_list l ON l.id = s.sku_list_id
        JOIN countries c ON c.id = s.country_id
        JOIN product_country_offers o
          ON o.product_id = s.product_id AND o.country_id = s.country_id
       WHERE s.product_id IN (${generated_1.Prisma.join(ids)})
         AND s.sale_type = 'dropshipping' AND s.owner_key = 0 AND s.merchant_key = 0
         AND s.active = 1 AND s.deleted_at IS NULL
         AND o.active = 1 AND o.deleted_at IS NULL
       ORDER BY s.product_id, c.code, l.code`;
        const byProduct = new Map();
        for (const s of skus) {
            const k = Number(s.product_id);
            const list = byProduct.get(k) ?? [];
            list.push({
                sku: s.code,
                price: s.trader_price === null ? null : Number(s.trader_price),
                stock: Number(s.virtual_stock),
                country: s.country,
                currency: s.currency,
                variants: Object.fromEntries((0, catalog_product_service_1.parseVarietyKey)(s.variety_key ?? '').map((v) => [v.key, v.value])),
            });
            byProduct.set(k, list);
        }
        const lastId = Number(rows[rows.length - 1].id);
        const mapped = rows.map((r) => {
            const id = Number(r.id);
            const props = {};
            for (const s of (0, catalog_product_service_1.parseSpecs)(r.details, locale, this.logger))
                props[s.key] = s.value;
            const skuList = byProduct.get(id) ?? [];
            const prices = skuList.map((k) => k.price).filter((v) => v !== null);
            const product = {
                id: String(id),
                price: prices.length ? Math.min(...prices) : null,
                stock: skuList.reduce((n, k) => n + k.stock, 0),
                title: (0, catalog_mappers_1.pickLocale)(locale, { ar: r.title_ar, en: r.title_en, ru: r.title_ru }),
                description: (0, catalog_mappers_1.pickLocale)(locale, {
                    ar: r.description_ar,
                    en: r.description_en,
                    ru: r.description_ru,
                }),
                properties: props,
                images: (0, catalog_product_service_1.parseImages)(r.images, r.thumbnail).map((u) => this.absolute(u)),
                skus: skuList,
                countries: [...new Set(skuList.map((k) => k.country))].sort(),
            };
            return { id, product };
        });
        return {
            scanned: rows.length,
            lastId,
            items: mapped.map((m) => m.product).filter((p) => p.skus.length > 0),
        };
    }
    absolute(u) {
        if (/^https?:\/\//i.test(u))
            return u;
        const base = this.config.get('publicApiUrl') ?? '';
        return `${base}${u.startsWith('/') ? '' : '/'}${u}`;
    }
};
exports.CustomPlatformSource = CustomPlatformSource;
exports.CustomPlatformSource = CustomPlatformSource = CustomPlatformSource_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        config_1.ConfigService])
], CustomPlatformSource);
//# sourceMappingURL=custom-platform.source.js.map