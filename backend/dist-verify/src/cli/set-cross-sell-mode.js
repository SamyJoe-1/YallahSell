"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const core_1 = require("@nestjs/core");
const app_module_1 = require("../app.module");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
const sell_price_service_1 = require("../pricing/sell-price.service");
const storefront_publisher_service_1 = require("../cache-admin/storefront-publisher.service");
function arg(name) {
    const i = process.argv.indexOf(`--${name}`);
    return i >= 0 ? process.argv[i + 1] : undefined;
}
async function main() {
    const positional = process.argv.slice(2).filter((a) => !a.startsWith('--'));
    const merchantArg = arg('merchant') ?? positional[0];
    const modeArg = (arg('mode') ?? positional[1] ?? '').toLowerCase();
    const dryRun = process.argv.includes('--dry-run');
    if (!merchantArg || !/^\d+$/.test(merchantArg) || BigInt(merchantArg) <= 0n) {
        throw new Error('merchant id required: --merchant <id>');
    }
    if (modeArg !== 'opened' && modeArg !== 'selective') {
        throw new Error('mode required: --mode opened | selective');
    }
    const merchantId = BigInt(merchantArg);
    const mode = modeArg;
    const app = await core_1.NestFactory.createApplicationContext(app_module_1.AppModule, {
        logger: ['error', 'warn'],
    });
    try {
        const db = app.get(catalog_prisma_service_1.CatalogPrismaService);
        const where = { merchantId, deletedAt: null };
        const total = await db.productSku.count({ where });
        const toChange = await db.productSku.findMany({
            where: { ...where, NOT: { crossSellMode: mode } },
            select: { id: true },
        });
        console.log(`merchant #${merchantId}: ${total} SKU(s), ${toChange.length} to switch → ${mode}` +
            (dryRun ? ' (dry run, nothing written)' : ''));
        if (total === 0) {
            console.log('No SKUs found for this merchant — check the id.');
            return;
        }
        if (dryRun || toChange.length === 0)
            return;
        const ids = toChange.map((r) => r.id);
        const res = await db.productSku.updateMany({
            where: { id: { in: ids } },
            data: { crossSellMode: mode },
        });
        const cache = app.get(cache_service_1.CacheService);
        await app.get(sell_price_service_1.SellPriceService).invalidateMany(merchantId, ids);
        await Promise.all([
            cache.bumpVersion('catalog'),
            cache.bumpVersion('admincount'),
            cache.bumpVersion('export'),
        ]);
        app.get(storefront_publisher_service_1.StorefrontPublisherService).publish(['catalog']);
        console.log(`Done: ${res.count} SKU(s) set to ${mode}.`);
    }
    finally {
        await app.close();
    }
}
main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
});
//# sourceMappingURL=set-cross-sell-mode.js.map