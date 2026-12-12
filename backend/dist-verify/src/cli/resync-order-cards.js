"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const core_1 = require("@nestjs/core");
const app_module_1 = require("../app.module");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
const order_money_rollup_service_1 = require("../orders/order-money-rollup.service");
const orders_cache_1 = require("../orders/orders.cache");
async function main() {
    const i = process.argv.indexOf('--merchant');
    const arg = i >= 0 ? process.argv[i + 1] : undefined;
    if (!arg || !/^\d+$/.test(arg))
        throw new Error('--merchant <id> required');
    const merchantId = BigInt(arg);
    const app = await core_1.NestFactory.createApplicationContext(app_module_1.AppModule, { logger: ['error', 'warn'] });
    try {
        const db = app.get(catalog_prisma_service_1.CatalogPrismaService);
        const rollup = app.get(order_money_rollup_service_1.OrderMoneyRollupService);
        const cache = app.get(cache_service_1.CacheService);
        const orders = await db.order.findMany({
            where: { merchantId },
            select: { id: true, status: true, grandTotal: true },
            orderBy: { id: 'asc' },
        });
        const ids = orders.map((o) => o.id);
        const changed = await rollup.syncMany(ids);
        console.log(`merchant #${merchantId}: ${ids.length} order(s) scanned, ${changed} card contribution(s) corrected`);
        const counted = orders.filter((o) => !['cancelled', 'duplicated', 'returned'].includes(o.status));
        const revenue = counted.reduce((s, o) => s + Number(o.grandTotal), 0);
        console.log(`Total Revenue should read ${revenue.toFixed(2)} over ${counted.length} order(s) ` +
            `(with no filter applied; the page's filters narrow it).`);
        for (const ns of [orders_cache_1.ORDER_MONEY_NS, orders_cache_1.ORDER_LIST_NS, orders_cache_1.ORDER_COUNTS_NS, orders_cache_1.REPORTS_CACHE_NS]) {
            await cache.bumpVersion(ns);
        }
        console.log('Done. Refresh the Orders page.');
    }
    finally {
        await app.close();
    }
}
main().catch((e) => {
    console.error(e);
    process.exit(1);
});
//# sourceMappingURL=resync-order-cards.js.map