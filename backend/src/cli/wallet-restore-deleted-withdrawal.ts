/* eslint-disable no-console */
/**
 * Put back the balance of a withdrawal that was DELETED before deleting one
 * restored it (the row is gone, the stored balance still has the money drawn).
 *
 *   docker compose exec backend npm run wallet:restore-withdrawal -- --user 47 --src 130 --currency SAR            # preview
 *   docker compose exec backend npm run wallet:restore-withdrawal -- --user 47 --src 130 --currency SAR --apply    # write
 *
 * Adds +amount to the Available balance ONLY (no wallet row, so the export and the
 * card agree again), journals it, and flushes this user's cached cards. USD is
 * taken from the user's own latest withdrawal rate in that currency; pass
 * `--base <usd>` to set it exactly.
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { Prisma } from '../prisma/catalog/generated';
import { AppModule } from '../app.module';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { WalletWriteService } from '../wallet/wallet-write.service';
import { WalletService } from '../wallet/wallet.service';
import { walletOverviewKey } from '../wallet/wallet.cache';

const D = Prisma.Decimal;
const arg = (n: string): string | undefined => {
  const i = process.argv.indexOf(`--${n}`);
  return i > -1 ? process.argv[i + 1] : undefined;
};

async function main(): Promise<void> {
  const userArg = arg('user');
  const srcArg = arg('src');
  const cur = (arg('currency') ?? '').toUpperCase();
  if (!userArg || !/^\d+$/.test(userArg)) throw new Error('--user <id> required');
  if (!srcArg || !/^\d+(\.\d{1,2})?$/.test(srcArg) || new D(srcArg).lte(0)) throw new Error('--src <positive amount> required');
  if (!/^[A-Z]{3}$/.test(cur)) throw new Error('--currency <XXX> required');
  const userId = BigInt(userArg);
  const src = new D(srcArg);
  const apply = process.argv.includes('--apply');

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  try {
    const db = app.get(CatalogPrismaService);
    let base: Prisma.Decimal;
    const baseArg = arg('base');
    if (baseArg) {
      base = new D(baseArg);
    } else {
      const last = await db.walletTxn.findFirst({
        where: { userId, kind: 'payout', status: 'approved', grossBase: { lt: 0 }, currencyCode: cur },
        orderBy: { id: 'desc' },
      });
      if (!last?.grossSrc || last.grossBase.isZero()) throw new Error(`No withdrawal in ${cur} to take the rate from — pass --base <usd>.`);
      base = src.mul(last.grossBase.div(last.grossSrc)).toDecimalPlaces(2);
    }
    const before = await db.walletRollup.findUnique({ where: { userId } });
    console.log(`${apply ? 'APPLY' : 'PREVIEW'} user ${userId}: +${src.toFixed(2)} ${cur} (USD ${base.toFixed(2)}) to Available; stored USD ${before?.withdrawnBase.toFixed(2) ?? 'no row'} → ${(before?.withdrawnBase ?? new D(0)).add(base).toFixed(2)}`);
    if (!apply) return console.log('Nothing written. Re-run with --apply.');
    if (!before) throw new Error('This user has no wallet row.');

    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT user_id FROM wallet_rollup WHERE user_id = ${userId} FOR UPDATE`;
      await app.get(WalletWriteService).applyRollupDelta(tx, userId, { withdrawn: base }, {
        event: 'txn_corrected',
        walletTxnId: null,
        deltaSrc: src,
        currencyCode: cur,
        note: 'Deleted withdrawal restored',
      });
    });
    await app.get(CacheService).del(walletOverviewKey(userId));
    await app.get(WalletService).invalidateLists();
    console.log('Done. Reload the wallet page.');
  } finally {
    await app.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
