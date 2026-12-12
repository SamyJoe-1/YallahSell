"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const core_1 = require("@nestjs/core");
const app_module_1 = require("../app.module");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const PRIMARY_OFFER_CTE = `
  SELECT product_id, min_trader_price, compare_at_price
  FROM (
    SELECT
      product_id,
      min_trader_price,
      compare_at_price,
      ROW_NUMBER() OVER (
        PARTITION BY product_id
        ORDER BY sort_order ASC, country_id ASC
      ) AS rn
    FROM product_country_offers
    WHERE active = 1 AND deleted_at IS NULL
  ) ranked
  WHERE rn = 1
`;
async function main() {
    const dryRun = process.argv.includes('--dry');
    const app = await core_1.NestFactory.createApplicationContext(app_module_1.AppModule, {
        logger: ['error', 'warn'],
    });
    const catalog = app.get(catalog_prisma_service_1.CatalogPrismaService);
    try {
        const drift = await catalog.$queryRawUnsafe(`
      SELECT
        p.id,
        p.price AS old_price,
        p.compare_at_price AS old_compare,
        po.min_trader_price AS new_price,
        po.compare_at_price AS new_compare
      FROM products p
      LEFT JOIN (${PRIMARY_OFFER_CTE}) po ON po.product_id = p.id
      WHERE p.deleted_at IS NULL
        AND (
          p.price <=> po.min_trader_price IS NOT TRUE
          OR p.compare_at_price <=> po.compare_at_price IS NOT TRUE
        )
    `);
        console.log(`${drift.length} product(s) drifted from their true price:\n`);
        for (const r of drift) {
            console.log(`  #${r.id}: price ${r.old_price ?? 'null'} → ${r.new_price ?? 'null'}, ` +
                `compareAtPrice ${r.old_compare ?? 'null'} → ${r.new_compare ?? 'null'}`);
        }
        if (dryRun) {
            console.log(drift.length > 0
                ? '\nDry run only — re-run without --dry to apply.'
                : '\nNothing to fix.');
            return;
        }
        if (drift.length === 0) {
            console.log('\nNothing to fix.');
            return;
        }
        const affected = await catalog.$executeRawUnsafe(`
      UPDATE products p
      LEFT JOIN (${PRIMARY_OFFER_CTE}) po ON po.product_id = p.id
      SET p.price = po.min_trader_price,
          p.compare_at_price = po.compare_at_price
      WHERE p.deleted_at IS NULL
        AND (
          p.price <=> po.min_trader_price IS NOT TRUE
          OR p.compare_at_price <=> po.compare_at_price IS NOT TRUE
        )
    `);
        console.log(`\n${affected} product(s) corrected.`);
    }
    finally {
        await app.close();
    }
}
main().catch((e) => {
    console.error(e);
    process.exit(1);
});
//# sourceMappingURL=backfill-product-price.js.map