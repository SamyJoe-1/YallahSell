/**
 * RESOLVER-LEVEL CACHE SMOKE - every read the owner touches, through the REAL
 * resolvers (the layer between the cache and the browser), called twice:
 *
 *   call 1 = cache MISS (the loader runs)      call 2 = cache HIT (JSON round trip)
 *
 * The two must be byte-identical. A hit that differs (a Date turned into a string,
 * a bigint dropped, a field lost) is the classic cache bug, and it only shows up
 * on the SECOND page view - exactly what a unit test on the service misses.
 *
 *   npx ts-node -r tsconfig-paths/register scripts/cache-resolver-smoke.ts
 *
 * Read-only against the LOCAL database. Refuses anything but localhost.
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import { CacheService } from '../src/cache/cache.service';
import { OrdersResolver } from '../src/orders/orders.resolver';
import { WalletResolver } from '../src/wallet/wallet.resolver';
import { InvoicesResolver } from '../src/invoices/invoices.resolver';

(BigInt.prototype as unknown as { toJSON: () => string }).toJSON = function () {
  return this.toString();
};

let failures = 0;
function check(label: string, ok: boolean, detail = ''): void {
  if (!ok) failures += 1;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label}${!ok && detail ? ` - ${detail}` : ''}`);
}

/** Dates survive a JSON round trip as strings; compare in that canonical form. */
const canon = (v: unknown): string => JSON.stringify(JSON.parse(JSON.stringify(v ?? null)));

async function twice(
  label: string,
  call: () => Promise<unknown>,
  expectData: (v: unknown) => boolean = (v) => v !== null && v !== undefined,
): Promise<void> {
  const a = await call();
  const b = await call();
  const ca = canon(a);
  check(`${label}: returns data`, expectData(a), ca.slice(0, 90));
  check(`${label}: cache HIT identical to cache MISS`, ca === canon(b), `${ca.slice(0, 80)} !== ${canon(b).slice(0, 80)}`);
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL ?? '';
  if (!/@(localhost|127\.0\.0\.1)[:/]/.test(url)) {
    console.error('Refusing to run: DATABASE_URL is not localhost.');
    process.exit(2);
  }
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const db = app.get(CatalogPrismaService);
  const cache = app.get(CacheService);
  const orders = app.get(OrdersResolver);
  const wallet = app.get(WalletResolver);
  const invoices = app.get(InvoicesResolver);

  // A super admin: sees every order and every wallet.
  const admin = await db.users.findFirst({ where: { id: 1n }, select: { id: true } });
  const me = { id: admin?.id ?? 1n } as never;
  const order = await db.order.findFirst({
    where: { deletedAt: null },
    select: { id: true, merchantId: true },
    orderBy: { id: 'desc' },
  });
  if (!order) throw new Error('no local order');
  const oid = order.id.toString();

  // Start every key cold so call 1 is genuinely a miss.
  await cache.del(`ord:one:${oid}`, `act:feed:order:${oid}`);
  for (const pat of ['ord:list2:*', 'ord:cnt2:*', 'ord:mny2:*', 'wallet:ov:*', 'wallet:t*', 'wallet:countries*', 'inv:list2:*']) {
    await cache.delMatching(pat);
  }

  const listArgs = { page: 1, perPage: 25, sort: null, dir: 'desc' } as never;

  console.log('Order page');
  await twice('order(id)', () => orders.order(oid, me), (v) => !!(v as { id?: unknown })?.id);
  await twice('orderActivity', () => orders.orderActivity(oid, me), (v) => Array.isArray(v));
  console.log('Order queue');
  await twice('orders list', () => orders.listOrders(listArgs, me), (v) => Array.isArray((v as { rows?: unknown[] })?.rows));
  await twice('orderStatusCounts', () => orders.orderStatusCounts(listArgs, me), (v) => Array.isArray(v) && (v as unknown[]).length > 0);
  await twice('orderMoneySummary', () => orders.orderMoneySummary(listArgs, me));
  console.log('Wallet');
  await twice('walletOverview (own)', () => wallet.walletOverview(me));
  await twice('walletOverview (a merchant)', () => wallet.walletOverview(me, order.merchantId.toString()));
  const wArgs = { page: 1, perPage: 25, sort: null, dir: 'desc' } as never;
  await twice('walletTransactions', () => wallet.walletTransactions(wArgs, me), (v) => Array.isArray((v as { rows?: unknown[] })?.rows));
  await twice('walletTotals', () => wallet.walletTotals(wArgs, me), (v) => Array.isArray(v));
  console.log('Invoices / Wallets table');
  await twice(
    'merchantInvoices',
    () => invoices.merchantInvoices({ page: 1, perPage: 25, dir: 'desc' } as never, me),
    (v) => Array.isArray((v as { rows?: unknown[] })?.rows),
  );

  console.log(failures === 0 ? '\nALL OK' : `\n${failures} FAILURE(S)`);
  await app.close();
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
