/**
 * 105 store billing — smoke test against the real local DB, then CLEANS UP what
 * it wrote (queue/days/charges/subscription, the wallet_txn + journal rows, and
 * restores the merchant's wallet_rollup).
 *
 *   npx ts-node -r tsconfig-paths/register scripts/store-billing-smoke.ts
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import { StoreBillingService } from '../src/store-billing/store-billing.service';

let failures = 0;
function check(label: string, ok: boolean, detail = ''): void {
  if (!ok) failures += 1;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label}${!ok && detail ? ` — ${detail}` : ''}`);
}

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const db = app.get(CatalogPrismaService);
  const billing = app.get(StoreBillingService);

  const rows = await db.$queryRaw<{ merchant_id: bigint; n: bigint }[]>`
    SELECT o.merchant_id, COUNT(*) n FROM orders o
      JOIN merchant_stores s ON s.merchant_id = o.merchant_id
     WHERE o.deleted_at IS NULL AND o.status NOT IN ('cancelled','duplicated')
     GROUP BY o.merchant_id HAVING n >= 14 ORDER BY n DESC LIMIT 1`;
  if (!rows.length) {
    console.log('No merchant with a store and >= 14 orders — nothing to test.');
    await app.close();
    return;
  }
  const merchantId = BigInt(rows[0].merchant_id);
  console.log(`merchant ${merchantId}`);
  const before = await db.walletRollup.findUnique({ where: { userId: merchantId } });
  const maxTxn = (await db.walletTxn.aggregate({ _max: { id: true } }))._max.id ?? 0n;
  const maxJ = (await db.walletJournal.aggregate({ _max: { id: true } }))._max.id ?? 0n;

  const orders = await db.$queryRaw<{ id: bigint }[]>`
    SELECT id FROM orders WHERE merchant_id = ${merchantId} AND deleted_at IS NULL
       AND status NOT IN ('cancelled','duplicated') ORDER BY id LIMIT 14`;
  const bal = async (): Promise<string> =>
    (await db.walletRollup.findUnique({ where: { userId: merchantId } }))?.withdrawnBase.toFixed(2) ?? '0.00';

  try {
    // 1. default plan: 12 orders today → 2 over → $0.02
    for (const o of orders.slice(0, 12)) await billing.enqueue(merchantId, BigInt(o.id));
    await billing.enqueue(merchantId, BigInt(orders[0].id)); // duplicate = no-op
    const b0 = await bal();
    await billing.processQueue();
    let ov = await billing.overview(merchantId);
    check('default: one charge of 0.02', ov.charges.length === 1 && ov.charges[0].amount === '0.02', JSON.stringify(ov.charges.map((c) => c.amount)));
    check('balance dropped 0.02', (Number(b0) - Number(await bal())).toFixed(2) === '0.02');
    check('note explains why', ov.charges[0].note.includes('10 free') && ov.charges[0].note.includes('× $0.01'));

    // 2. re-run is idempotent
    await billing.processQueue();
    ov = await billing.overview(merchantId);
    check('re-run charges nothing', ov.charges.length === 1);

    // 3. two more orders the same day → both over quota → 0.02 more
    for (const o of orders.slice(12, 14)) await billing.enqueue(merchantId, BigInt(o.id));
    await billing.processQueue();
    ov = await billing.overview(merchantId);
    check('next hour charges only the new 2', ov.charges.length === 2 && ov.charges[0].amount === '0.02', JSON.stringify(ov.charges.map((c) => c.amount)));

    // 4. per-order plan 0.50 replaces 0.01 (queue a fresh order id: reuse #0 → ignored, so skip)
    await billing.setPlan(merchantId, 'per_order', '0.50', 1n);
    check('per-order plan stored', (await billing.overview(merchantId)).plan === 'per_order');

    // 5. monthly charges at once and not twice
    const b1 = await bal();
    await billing.setPlan(merchantId, 'monthly', '7.00', 1n);
    ov = await billing.overview(merchantId);
    check('monthly charged now', (Number(b1) - Number(await bal())).toFixed(2) === '7.00' && ov.nextChargeAt != null);
    await billing.setPlan(merchantId, 'monthly', '7.00', 1n);
    check('same monthly plan does not double-charge', (Number(b1) - Number(await bal())).toFixed(2) === '7.00');

    // 6. renewal when due
    await db.storeSubscription.update({ where: { merchantId }, data: { nextChargeAt: new Date(Date.now() - 1000) } });
    await billing.renewMonthly();
    check('renewal charged again', (Number(b1) - Number(await bal())).toFixed(2) === '14.00');

    // 7. back to default
    await billing.setPlan(merchantId, null, null, 1n);
    check('plan removed', (await billing.overview(merchantId)).plan === 'default');
  } finally {
    await db.$executeRaw`DELETE FROM store_fee_queue WHERE merchant_id = ${merchantId}`;
    await db.$executeRaw`DELETE FROM store_fee_days WHERE merchant_id = ${merchantId}`;
    await db.$executeRaw`DELETE FROM store_fee_charges WHERE merchant_id = ${merchantId}`;
    await db.$executeRaw`DELETE FROM store_subscriptions WHERE merchant_id = ${merchantId}`;
    await db.$executeRaw`DELETE FROM wallet_journal WHERE id > ${maxJ} AND user_id = ${merchantId} AND event = 'store_fee'`;
    await db.$executeRaw`DELETE FROM wallet_txn WHERE id > ${maxTxn} AND user_id = ${merchantId} AND kind = 'store_fee'`;
    if (before) {
      await db.walletRollup.update({
        where: { userId: merchantId },
        data: { withdrawnBase: before.withdrawnBase, pendingBase: before.pendingBase, ver: { increment: 1n } },
      });
    }
    console.log('cleaned up');
  }
  await app.close();
  console.log(failures ? `${failures} FAILED` : 'ALL OK');
  process.exit(failures ? 1 : 0);
}

void main();
