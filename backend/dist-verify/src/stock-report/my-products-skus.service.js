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
var MyProductsSkusService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.MyProductsSkusService = void 0;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
let MyProductsSkusService = class MyProductsSkusService {
    static { MyProductsSkusService_1 = this; }
    db;
    cache;
    static CURSOR_KEY = 'mps:cursor';
    static LOCK_KEY = 'mps:sync:lock';
    static LOCK_TTL_SEC = 10 * 60;
    static CURSOR_TTL_SEC = 400 * 24 * 60 * 60;
    static DAY_MS = 24 * 60 * 60 * 1000;
    logger = new common_1.Logger(MyProductsSkusService_1.name);
    timer;
    constructor(db, cache) {
        this.db = db;
        this.cache = cache;
    }
    onModuleInit() {
        void this.runSync();
        this.timer = setInterval(() => {
            void this.runSync();
        }, MyProductsSkusService_1.DAY_MS);
    }
    onModuleDestroy() {
        if (this.timer)
            clearInterval(this.timer);
    }
    async runSync() {
        let gotLock;
        try {
            gotLock = await this.cache.setNx(MyProductsSkusService_1.LOCK_KEY, '1', MyProductsSkusService_1.LOCK_TTL_SEC);
        }
        catch {
            this.logger.warn('my_products_skus sync: Redis unavailable, skipping this run.');
            return null;
        }
        if (!gotLock) {
            this.logger.debug('my_products_skus sync: another replica holds the lock, skipping.');
            return null;
        }
        try {
            const cursorRaw = await this.cache.get(MyProductsSkusService_1.CURSOR_KEY);
            const cursor = cursorRaw ? BigInt(cursorRaw) : 0n;
            const [{ maxId }] = await this.db.$queryRaw `
        SELECT MAX(id) AS maxId FROM order_stock_moves
      `;
            if (maxId == null || maxId <= cursor) {
                return { inserted: 0, upperBound: cursor.toString() };
            }
            const result = await this.db.$executeRaw `
        INSERT INTO my_products_skus (merchant_id, sku, product_id, created_at)
        SELECT o.merchant_id, l.code, s.product_id, NOW(3)
          FROM order_stock_moves m
          JOIN orders o ON o.id = m.order_id
          JOIN product_skus s ON s.id = m.sku_id
          JOIN sku_list l ON l.id = s.sku_list_id
         WHERE m.id > ${cursor} AND m.id <= ${maxId}
         GROUP BY o.merchant_id, l.code, s.product_id
        ON DUPLICATE KEY UPDATE my_products_skus.merchant_id = my_products_skus.merchant_id
      `;
            await this.cache.set(MyProductsSkusService_1.CURSOR_KEY, maxId.toString(), MyProductsSkusService_1.CURSOR_TTL_SEC);
            if (Number(result) > 0)
                await this.cache.bumpVersion('reports');
            this.logger.log(`my_products_skus sync: cursor ${cursor} -> ${maxId}, ${result} row(s) touched.`);
            return { inserted: Number(result), upperBound: maxId.toString() };
        }
        catch (e) {
            this.logger.error(`my_products_skus sync failed: ${e instanceof Error ? e.stack : String(e)}`);
            return null;
        }
        finally {
            await this.cache.del(MyProductsSkusService_1.LOCK_KEY);
        }
    }
};
exports.MyProductsSkusService = MyProductsSkusService;
exports.MyProductsSkusService = MyProductsSkusService = MyProductsSkusService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService])
], MyProductsSkusService);
//# sourceMappingURL=my-products-skus.service.js.map