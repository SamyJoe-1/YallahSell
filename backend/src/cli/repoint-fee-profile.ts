/* eslint-disable no-console */
/**
 * Fix a merchant's orders that were created on the WRONG fee profile.
 *
 * For every order of --user that came from a connection, compare the order's
 * fee profile with the profile its connection is pinned to NOW. Where they
 * differ, move the order onto the connection's profile and re-book its fees.
 * No profile id to type: re-pin the connection in the Integrations page first,
 * then run this.
 *
 *   docker compose exec backend npm run orders:repoint-profile:prod -- --user 694            # dry run, writes nothing
 *   docker compose exec backend npm run orders:repoint-profile:prod -- --user 694 --apply
 *
 * Per order (one transaction + row lock):
 *   pending / processing / no_answer / duplicated / delayed → only repointed;
 *       the fee books itself when the order confirms.
 *   confirmed / wfd / dip → repointed, `order.confirmed` accrued, finance
 *       re-settled (reverse old settlement, drop dead txn + phase claim, settle).
 *   delivered / returned / cancelled → LISTED and skipped (more fees involved).
 * An order whose connection profile is for another country/operation is skipped.
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { OrderApplyService, type ApplyContext } from '../orders/order-apply.service';
import { CacheService } from '../cache/cache.service';
import { ORDER_LIST_NS, ORDER_COUNTS_NS, REPORTS_CACHE_NS, orderCacheKey, orderFinKey } from '../orders/orders.cache';
import { WALLET_LIST_NS } from '../wallet/wallet.cache';
import { INVOICES_LIST_NS } from '../invoices/invoices.cache';

const argOf = (name: string): string | undefined => {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : process.argv[i + 1];
};

const PRE_CONFIRM = ['pending', 'processing', 'no_answer', 'duplicated', 'delayed'];
const FINAL = ['delivered', 'returned', 'cancelled'];

async function main(): Promise<void> {
  const userArg = argOf('--user');
  if (!userArg || !/^\d+$/.test(userArg)) throw new Error('--user <merchant id> required');
  const apply = process.argv.includes('--apply');

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const db = app.get(CatalogPrismaService);
  const svc = app.get(OrderApplyService);
  const cache = app.get(CacheService);

  try {
    const found = await db.order.findMany({
      where: {
        merchantId: BigInt(userArg),
        deletedAt: null,
        integrationId: { not: null },
        feeProfileId: { not: null },
      },
      select: { id: true, status: true, type: true, countryId: true, feeProfileId: true, integrationId: true },
      orderBy: { id: 'asc' },
    });
    const integs = await db.integration.findMany({
      where: { id: { in: [...new Set(found.map((o) => o.integrationId as string))] } },
      select: { id: true, feeProfileId: true, feeProfile: { select: { countryId: true, operation: true } } },
    });
    const integ = new Map(integs.map((i) => [i.id, i]));

    const todo: typeof found = [];
    for (const o of found) {
      const i = integ.get(o.integrationId as string);
      if (!i || i.feeProfileId === o.feeProfileId) continue;
      const tag = `#${o.id} ${o.status}  profile ${o.feeProfileId} -> ${i.feeProfileId}`;
      if (i.feeProfile.countryId !== o.countryId || i.feeProfile.operation !== o.type) {
        console.log(`  SKIP ${tag}  (connection profile is for another country/operation)`);
      } else if (FINAL.includes(o.status)) {
        console.log(`  SKIP ${tag}  (${o.status} — fix by hand)`);
      } else {
        console.log(`  ${tag}${PRE_CONFIRM.includes(o.status) ? '' : '  (re-book fee + re-settle)'}`);
        todo.push(o);
      }
    }
    console.log(`\n${apply ? 'APPLY' : 'DRY RUN'} — merchant ${userArg}: ${todo.length} order(s) to fix.`);
    if (!apply || todo.length === 0) {
      if (!apply) console.log('Nothing written. Re-run with --apply.');
      return;
    }

    for (const o of todo) {
      const newProfileId = integ.get(o.integrationId as string)!.feeProfileId;
      const rebook = !PRE_CONFIRM.includes(o.status);
      await db.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM orders WHERE id = ${o.id} FOR UPDATE`;
          const cur = await tx.order.findFirstOrThrow({ where: { id: o.id } });
          if (cur.status !== o.status || cur.feeProfileId !== o.feeProfileId) {
            console.log(`#${o.id} changed while running — skipped`);
            return;
          }
          if (rebook) {
            await svc.reverseFinance(tx, { ...cur } as unknown as ApplyContext);
            await tx.walletTxn.deleteMany({
              where: { orderId: o.id, epoch: cur.epoch, kind: 'order', status: 'rejected' },
            });
            await tx.orderPhaseApplied.deleteMany({
              where: { orderId: o.id, epoch: cur.epoch, phase: 'finance' },
            });
          }
          await tx.order.update({ where: { id: o.id }, data: { feeProfileId: newProfileId } });
          if (rebook) {
            const fresh = (await tx.order.findFirstOrThrow({ where: { id: o.id } })) as unknown as ApplyContext;
            await svc.accrueFee(tx, fresh, 'order.confirmed');
            await svc.settleFinance(tx, fresh, null);
            const after = await tx.order.findFirstOrThrow({ where: { id: o.id }, select: { feesTotal: true } });
            console.log(`#${o.id} done: feesTotal ${after.feesTotal}`);
          } else {
            console.log(`#${o.id} repointed`);
          }
        },
        { timeout: 30_000 },
      );
    }

    for (const o of todo) await cache.del(orderCacheKey(o.id), orderFinKey(o.id));
    for (const ns of [ORDER_LIST_NS, ORDER_COUNTS_NS, WALLET_LIST_NS, INVOICES_LIST_NS, REPORTS_CACHE_NS]) {
      await cache.bumpVersion(ns);
    }
    console.log('\nDone. Caches invalidated.');
  } finally {
    await app.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
