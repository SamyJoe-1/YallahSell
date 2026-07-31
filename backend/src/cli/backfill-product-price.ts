/* eslint-disable no-console */
/**
 * One-off repair for the home/listing price bug: `products.price` and
 * `products.compare_at_price` used to be typed by hand in the admin form and
 * were never derived from anything. The current form does not even send
 * those fields anymore (AdminProductService.syncTopLevelPrice is now the only
 * writer, and it derives them from the primary offer on every save), but that
 * only fixes products from their NEXT save onward. Every product that has not
 * been re-saved since still carries whatever was last typed in — stale,
 * wrong, or null while its real SKU price moved on.
 *
 *   npm run catalog:backfill-price          # apply
 *   npm run catalog:backfill-price -- --dry # report only, write nothing
 *
 * Uses the exact same "primary offer" definition as the write path and the
 * public read path (CatalogService, catalog.product.service.ts): the active,
 * non-deleted offer with the lowest sortOrder, tie-broken by lowest
 * countryId. A product with no such offer gets both columns set to null.
 *
 * One set-based UPDATE via idx_pco_product_active, not a loop over N products
 * — the first version of this script did that and MySQL reset the connection
 * partway through ~1,100 rows. A single statement is also just correct: the
 * same primary-offer rule that runs once here would otherwise run once per
 * product, which is the classic way a report script accidentally becomes an
 * accidental DoS on its own database.
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';

/** The primary offer per product, same definition as everywhere else. */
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

interface DriftRow {
  id: number;
  old_price: string | null;
  old_compare: string | null;
  new_price: string | null;
  new_compare: string | null;
}

async function main(): Promise<void> {
  const dryRun = process.argv.includes('--dry');
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  const catalog = app.get(CatalogPrismaService);

  try {
    const drift = await catalog.$queryRawUnsafe<DriftRow[]>(`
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
      console.log(
        `  #${r.id}: price ${r.old_price ?? 'null'} → ${r.new_price ?? 'null'}, ` +
          `compareAtPrice ${r.old_compare ?? 'null'} → ${r.new_compare ?? 'null'}`,
      );
    }

    if (dryRun) {
      console.log(
        drift.length > 0
          ? '\nDry run only — re-run without --dry to apply.'
          : '\nNothing to fix.',
      );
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
  } finally {
    await app.close();
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
