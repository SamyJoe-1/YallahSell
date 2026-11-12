/* eslint-disable no-console */
/**
 * Bulk-set the cross-sell mode (Selective | Opened) on every live SKU of ONE
 * merchant (Services SKUs: product_skus.merchant_id = <id>).
 *
 *   docker compose exec backend npm run sku:cross-sell-mode -- --merchant 132 --mode opened
 *   docker compose exec backend npm run sku:cross-sell-mode -- --merchant 132 --mode selective
 *   docker compose exec backend npm run sku:cross-sell-mode -- 132 opened          # positional form
 *   docker compose exec backend npm run sku:cross-sell-mode -- --merchant 132 --mode opened --dry-run
 *
 * One atomic updateMany; only rows whose mode actually differs are written
 * (idempotent). Afterwards the same caches the Pricing dialog save busts are
 * busted (per-SKU sell-price config, catalog / admincount / export namespaces,
 * storefront publish), so the change is visible immediately.
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { SellPriceService } from '../pricing/sell-price.service';
import { StorefrontPublisherService } from '../cache-admin/storefront-publisher.service';

type Mode = 'selective' | 'opened';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main(): Promise<void> {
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
  const mode: Mode = modeArg;

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    const db = app.get(CatalogPrismaService);
    const where = { merchantId, deletedAt: null } as const;

    const total = await db.productSku.count({ where });
    const toChange = await db.productSku.findMany({
      where: { ...where, NOT: { crossSellMode: mode } },
      select: { id: true },
    });
    console.log(
      `merchant #${merchantId}: ${total} SKU(s), ${toChange.length} to switch → ${mode}` +
        (dryRun ? ' (dry run, nothing written)' : ''),
    );
    if (total === 0) {
      console.log('No SKUs found for this merchant — check the id.');
      return;
    }
    if (dryRun || toChange.length === 0) return;

    const ids = toChange.map((r) => r.id);
    const res = await db.productSku.updateMany({
      where: { id: { in: ids } },
      data: { crossSellMode: mode },
    });

    const cache = app.get(CacheService);
    await app.get(SellPriceService).invalidateMany(merchantId, ids);
    await Promise.all([
      cache.bumpVersion('catalog'),
      cache.bumpVersion('admincount'),
      cache.bumpVersion('export'),
    ]);
    app.get(StorefrontPublisherService).publish(['catalog']);

    console.log(`Done: ${res.count} SKU(s) set to ${mode}.`);
  } finally {
    await app.close();
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
