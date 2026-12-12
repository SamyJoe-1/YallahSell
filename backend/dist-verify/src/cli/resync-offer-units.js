"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const core_1 = require("@nestjs/core");
const app_module_1 = require("../app.module");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
const storefront_publisher_service_1 = require("../cache-admin/storefront-publisher.service");
async function main() {
    const dryRun = process.argv.includes('--dry-run');
    const app = await core_1.NestFactory.createApplicationContext(app_module_1.AppModule, {
        logger: ['error', 'warn'],
    });
    try {
        const db = app.get(catalog_prisma_service_1.CatalogPrismaService);
        const drifted = await db.$queryRaw `
      SELECT o.product_id, o.country_id,
             o.available_units AS list_units,
             COALESCE(t.total, 0) AS live_units
        FROM product_country_offers o
        LEFT JOIN (
          SELECT product_id, country_id, SUM(stock) AS total
            FROM product_skus
           WHERE owner_key = 0 AND active = 1 AND deleted_at IS NULL
           GROUP BY product_id, country_id
        ) t ON t.product_id = o.product_id AND t.country_id = o.country_id
       WHERE o.available_units <> COALESCE(t.total, 0)`;
        console.log(`${drifted.length} offer(s) out of step` + (dryRun ? ' (dry run, nothing written)' : ''));
        for (const r of drifted.slice(0, 20)) {
            console.log(`  product ${r.product_id} / country ${r.country_id}: list ${r.list_units} → ${r.live_units}`);
        }
        if (dryRun || drifted.length === 0)
            return;
        const affected = await db.$executeRaw `
      UPDATE product_country_offers o
        LEFT JOIN (
          SELECT product_id, country_id, SUM(stock) AS total
            FROM product_skus
           WHERE owner_key = 0 AND active = 1 AND deleted_at IS NULL
           GROUP BY product_id, country_id
        ) t ON t.product_id = o.product_id AND t.country_id = o.country_id
         SET o.available_units = COALESCE(t.total, 0)
       WHERE o.available_units <> COALESCE(t.total, 0)`;
        const cache = app.get(cache_service_1.CacheService);
        await Promise.all([
            cache.bumpVersion('catalog'),
            cache.bumpVersion('admincount'),
            cache.bumpVersion('export'),
        ]);
        app.get(storefront_publisher_service_1.StorefrontPublisherService).publish(['catalog']);
        console.log(`Done: ${affected} offer(s) corrected.`);
    }
    finally {
        await app.close();
    }
}
main().then(() => process.exit(0)).catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
});
//# sourceMappingURL=resync-offer-units.js.map