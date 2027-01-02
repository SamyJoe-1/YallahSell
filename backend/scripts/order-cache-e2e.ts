/**
 * ORDER DOCUMENT + TIMELINE CACHE — END-TO-END INVALIDATION CHECK against the real
 * Nest services, the real LOCAL database and the real LOCAL Redis.
 *
 *   npx ts-node -r tsconfig-paths/register scripts/order-cache-e2e.ts
 *
 * Proves, for one existing order, that every freshness path reaches the cache:
 *
 *   A. a read fills `ord:one:{id}` and stamps it with the dependency fingerprint
 *   B. an order write (`assign`) DELs the key; the next read refills it
 *   C. bumping each dependency namespace (catalog / sellcfg / orderfin / ordone)
 *      makes the NEXT read rebuild the document (fingerprint moves) — and an
 *      UNRELATED namespace (int, admincount) does NOT
 *   D. an activity row for the order drops `act:feed:order:{id}` when it lands,
 *      and the next read contains it
 *
 * Writes are self-reverting: `assign` re-assigns the order's CURRENT agent, and
 * the activity row is a clearly tagged diagnostic. Local DB only — refuses to run
 * against anything but localhost.
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import { CacheService } from '../src/cache/cache.service';
import { OrdersService } from '../src/orders/orders.service';
import { OrderMutationsService } from '../src/orders/order-mutations.service';
import { ActivityService } from '../src/activity/activity.service';
import {
  ORDER_DOC_DEP_NS,
  ORDER_DOC_NS,
  orderCacheKey,
} from '../src/orders/orders.cache';
import { entityFeedKey } from '../src/activity/activity.types';
import { WalletService } from '../src/wallet/wallet.service';
import { walletOverviewKey } from '../src/wallet/wallet.cache';
import { orderListStableKey, orderCountsStableKey } from '../src/orders/orders.cache';

// Same patch `main.ts` installs for the real server; without it the cache cannot
// serialise the order document's bigint ids and silently stores nothing.
(BigInt.prototype as unknown as { toJSON: () => string }).toJSON = function () {
  return this.toString();
};

let failures = 0;
function check(label: string, ok: boolean, detail = ''): void {
  if (!ok) failures += 1;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label}${!ok && detail ? ` — ${detail}` : ''}`);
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
  const orders = app.get(OrdersService);
  const mutations = app.get(OrderMutationsService);
  const activity = app.get(ActivityService);
  const wallet = app.get(WalletService);

  const order = await db.order.findFirst({
    // Before Confirmed only: from there on the agent is locked and assign() skips it.
    where: { deletedAt: null, agentId: { not: null }, status: { in: ['pending', 'processing', 'no_answer'] } },
    select: { id: true, agentId: true, merchantId: true },
    orderBy: { id: 'desc' },
  });
  if (!order || order.agentId == null) {
    console.error('No local order with an agent to test against.');
    process.exit(2);
  }
  const id = order.id;
  const viewer = { id: 1n, canViewAll: true };
  const key = orderCacheKey(id);
  const feed = entityFeedKey('order', id);
  const deps = async (): Promise<string | undefined> =>
    (await cache.get<{ __deps?: string }>(key))?.__deps;
  console.log(`order #${id}`);

  console.log('A. fill');
  await cache.del(key, feed);
  await orders.detail(viewer, id);
  const d0 = await deps();
  check('read fills ord:one', d0 !== undefined, 'key missing or no __deps');
  check('fingerprint has one part per dependency', (d0 ?? '').split('.').length === ORDER_DOC_DEP_NS.length, String(d0));

  console.log('B. order write drops the key');
  await mutations.assign(1n, [id], order.agentId);
  check('assign DELs ord:one', (await cache.get(key)) === null);
  await orders.detail(viewer, id);
  check('next read refills', (await deps()) !== undefined);

  console.log('C. dependency namespaces');
  for (const ns of ORDER_DOC_DEP_NS) {
    const before = await deps();
    await cache.bumpVersion(ns);
    await orders.detail(viewer, id);
    const after = await deps();
    check(`bump "${ns}" rebuilds the document`, after !== before, `${before} → ${after}`);
  }
  for (const ns of ['int', 'admincount']) {
    const before = await deps();
    await cache.bumpVersion(ns);
    await orders.detail(viewer, id);
    check(`bump "${ns}" does NOT flush it`, (await deps()) === before);
  }
  check('ORDER_DOC_NS is a dependency', (ORDER_DOC_DEP_NS as readonly string[]).includes(ORDER_DOC_NS));

  console.log('D. timeline');
  await orders.activity(id);
  check('read fills act:feed', (await cache.get(feed)) !== null);
  const tag = `cache-e2e ${Date.now()}`;
  await activity.recordCritical({
    action: 'order.contacted',
    entityType: 'order',
    entityId: id,
    entityLabel: String(id),
    summary: tag,
    actorId: 1n,
  });
  check('landing row DELs act:feed', (await cache.get(feed)) === null);
  const rows = await orders.activity(id);
  check('next read contains the new row', rows.some((r) => r.summary === tag));
  await db.$executeRawUnsafe(`DELETE FROM activity_log WHERE summary = ?`, tag);
  await cache.del(feed, key);

  console.log('E. queue list + counts (stamped, fixed keys)');
  const stampOf = async (k: string): Promise<string | undefined> =>
    (await cache.get<{ __s?: string }>(k))?.__s;
  // The signature is private, so find the fixed keys by prefix.
  const filter = { page: 1, perPage: 25 } as never;
  await orders.list(viewer, filter);
  await orders.counts(viewer, filter);
  const sigOf = (f: unknown): string =>
    (orders as unknown as { signature: (v: unknown, f: unknown) => string }).signature(viewer, f);
  const lk = orderListStableKey(sigOf(filter));
  const ck = orderCountsStableKey(
    sigOf({ ...(filter as object), status: null, statuses: null, page: null, perPage: null, sort: null, dir: null }),
  );
  check('list key is fixed (no version in key)', (await cache.get(lk)) !== null && !/:vd+:/.test(lk), lk);
  check('counts key is fixed', (await cache.get(ck)) !== null && !/:vd+:/.test(ck), ck);
  const ls0 = lk ? await stampOf(lk) : undefined;
  const cs0 = ck ? await stampOf(ck) : undefined;
  await mutations.assign(1n, [id], order.agentId);
  await orders.list(viewer, filter);
  await orders.counts(viewer, filter);
  check('an assignment moves the LIST stamp', !!lk && (await stampOf(lk)) !== ls0, `${ls0}`);
  check('an assignment moves the COUNTS stamp (was status-only)', !!ck && (await stampOf(ck)) !== cs0, `${cs0}`);
  const lsA = lk ? await stampOf(lk) : undefined;
  await cache.bumpVersion('catalog');
  await orders.list(viewer, filter);
  check('a catalog edit rebuilds the LIST (embedded product titles)', !!lk && (await stampOf(lk)) !== lsA);
  const csB = ck ? await stampOf(ck) : undefined;
  await cache.bumpVersion('catalog');
  await orders.counts(viewer, filter);
  check('a catalog edit does NOT flush COUNTS', !!ck && (await stampOf(ck)) === csB);

  console.log('F. wallet overview');
  const wv = { id: order.merchantId, canViewAll: false };
  await cache.del(walletOverviewKey(order.merchantId));
  await wallet.overview(wv);
  const w0 = await stampOf(walletOverviewKey(order.merchantId));
  check('wallet overview fills with a stamp', w0 !== undefined);
  await cache.bumpVersion('wallet-list');
  await wallet.overview(wv);
  check('a wallet write rebuilds the overview', (await stampOf(walletOverviewKey(order.merchantId))) !== w0);

  console.log(failures === 0 ? '\nALL OK' : `\n${failures} FAILURE(S)`);
  await app.close();
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
