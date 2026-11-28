/* eslint-disable no-console */
/**
 * One-time repair: recompute `product_country_offers.available_units` from the
 * live `product_skus.stock` for EVERY offer. Order stock moves used to skip this
 * counter, so the Products list drifted from the Stock tab.
 *
 *   npm run offers:resync-units:dev -- --dry-run     # list drifted offers only
 *   npm run offers:resync-units:dev                  # fix them
 *   docker compose exec backend npm run offers:resync-units
 *
 * Same definition as the rollup everywhere else: platform stock (owner_key = 0),
 * active, not deleted. Only rows that actually differ are written (idempotent).
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { StorefrontPublisherService } from '../cache-admin/storefront-publisher.service';

async function main(): Promise<void> {
  const dryRun = process.argv.includes('--dry-run');
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    const db = app.get(CatalogPrismaService);
    const drifted = await db.$queryRaw<
      { product_id: number; country_id: number; list_units: bigint; live_units: bigint }[]
    >`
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
    console.log(
      `${drifted.length} offer(s) out of step` + (dryRun ? ' (dry run, nothing written)' : ''),
    );
    for (const r of drifted.slice(0, 20)) {
      console.log(`  product ${r.product_id} / country ${r.country_id}: list ${r.list_units} → ${r.live_units}`);
    }
    if (dryRun || drifted.length === 0) return;

    const affected = await db.$executeRaw`
      UPDATE product_country_offers o
        LEFT JOIN (
          SELECT product_id, country_id, SUM(stock) AS total
            FROM product_skus
           WHERE owner_key = 0 AND active = 1 AND deleted_at IS NULL
           GROUP BY product_id, country_id
        ) t ON t.product_id = o.product_id AND t.country_id = o.country_id
         SET o.available_units = COALESCE(t.total, 0)
       WHERE o.available_units <> COALESCE(t.total, 0)`;

    const cache = app.get(CacheService);
    await Promise.all([
      cache.bumpVersion('catalog'),
      cache.bumpVersion('admincount'),
      cache.bumpVersion('export'),
    ]);
    app.get(StorefrontPublisherService).publish(['catalog']);
    console.log(`Done: ${affected} offer(s) corrected.`);
  } finally {
    await app.close();
  }
}

main().then(() => process.exit(0)).catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
