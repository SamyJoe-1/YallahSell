/**
 * "CLEAR EVERYTHING" END-TO-END - the exact scenario that failed in production:
 *
 *   1. open an order (its document + timeline get cached)
 *   2. edit the order and the timeline DIRECTLY IN SQL (no app code, no invalidation)
 *   3. the page still serves the old data (proves the cache is really in front)
 *   4. run the real CacheAdminService flush
 *   5. the very next read shows the new data
 *
 * Run for the "Everything" button AND for a single order id. Local DB + Redis
 * only; every SQL edit is reverted at the end.
 *
 *   npx ts-node -r tsconfig-paths/register scripts/cache-flush-e2e.ts
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import { CacheService } from '../src/cache/cache.service';
import { OrdersService } from '../src/orders/orders.service';
import { CacheAdminService } from '../src/cache-admin/cache-admin.service';

(BigInt.prototype as unknown as { toJSON: () => string }).toJSON = function () {
  return this.toString();
};

let failures = 0;
function check(label: string, ok: boolean, detail = ''): void {
  if (!ok) failures += 1;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label}${!ok && detail ? ` - ${detail}` : ''}`);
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
  const admin = app.get(CacheAdminService);

  const order = await db.order.findFirst({
    where: { deletedAt: null },
    select: { id: true, clientName: true },
    orderBy: { id: 'desc' },
  });
  if (!order) throw new Error('no local order');
  const id = order.id;
  const original = order.clientName;
  const viewer = { id: 1n, canViewAll: true };
  const nameOf = async (): Promise<string> =>
    String(((await orders.detail(viewer, id)) as unknown as { order: { clientName: string } }).order.clientName);
  const tagOf = async (tag: string): Promise<boolean> =>
    (await orders.activity(id)).some((r) => r.summary === tag);

  try {
    for (const scenario of ['all', `orders.documents:${id}`]) {
      const [target, itemId] = scenario.split(':');
      console.log(`\nScenario: flush "${target}"${itemId ? ` for order ${itemId}` : ''}`);
      const marker = `SQL-EDIT-${Date.now()}`;
      const tag = `sql-row-${Date.now()}`;

      await cache.del(`ord:one:${id}`, `act:feed:order:${id}`);
      check('page shows the original name', (await nameOf()) === original);
      await tagOf('warm'); // fill the timeline cache

      // 2. direct SQL - no app code runs, so nothing invalidates
      await db.$executeRawUnsafe(`UPDATE orders SET client_name = ? WHERE id = ?`, marker, id);
      await db.$executeRawUnsafe(
        `INSERT INTO activity_log (event_id, occurred_at, actor_id, actor_label, action, entity_type, entity_id, entity_label, summary)
         VALUES (UUID(), NOW(3), 1, 'e2e', 'order.contacted', 'order', ?, ?, ?)`,
        String(id),
        String(id),
        tag,
      );

      // 3. stale, as the owner saw
      check('after a SQL edit the page is still STALE (cache is in front)', (await nameOf()) !== marker);
      check('the SQL-inserted timeline row is not visible yet', !(await tagOf(tag)));

      // 4. the real flush
      const res = await admin.flush(target, itemId, 1n);
      console.log(`  flush -> groups: ${res.groupsFlushed.length}, keys deleted: ${res.keysDeleted}, bumped: ${res.versionsBumped.join(',') || '-'}`);

      // 5. fresh
      check('after the flush the page shows the SQL edit', (await nameOf()) === marker, await nameOf());
      check('after the flush the timeline shows the SQL row', await tagOf(tag));

      await db.$executeRawUnsafe(`UPDATE orders SET client_name = ? WHERE id = ?`, original, id);
      await db.$executeRawUnsafe(`DELETE FROM activity_log WHERE summary = ?`, tag);
      await cache.del(`ord:one:${id}`, `act:feed:order:${id}`);
    }
  } finally {
    await db.$executeRawUnsafe(`UPDATE orders SET client_name = ? WHERE id = ?`, original, id);
  }

  console.log(failures === 0 ? '\nALL OK' : `\n${failures} FAILURE(S)`);
  await app.close();
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
