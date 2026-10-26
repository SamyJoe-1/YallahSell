/**
 * What does "every order write invalidates the queue" COST?
 *
 * Worst case: every read follows a write, so every read is a cache MISS and runs
 * the full loader. This measures that against the LOCAL database, and the HIT
 * path for comparison, then extrapolates.
 *
 *   npx ts-node -r tsconfig-paths/register scripts/cache-load-probe.ts
 *
 * Read-only apart from Redis version bumps. Refuses anything but localhost.
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import { CacheService } from '../src/cache/cache.service';
import { OrdersService } from '../src/orders/orders.service';
import { bumpOrderViews } from '../src/orders/orders.cache';

(BigInt.prototype as unknown as { toJSON: () => string }).toJSON = function () {
  return this.toString();
};

const pct = (xs: number[], p: number): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};
const fmt = (xs: number[]): string =>
  `p50 ${pct(xs, 50).toFixed(1)}ms  p95 ${pct(xs, 95).toFixed(1)}ms  max ${Math.max(...xs).toFixed(1)}ms`;

async function main(): Promise<void> {
  if (!/@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? '')) {
    console.error('Refusing to run: DATABASE_URL is not localhost.');
    process.exit(2);
  }
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const db = app.get(CatalogPrismaService);
  const cache = app.get(CacheService);
  const orders = app.get(OrdersService);
  const viewer = { id: 1n, canViewAll: true };
  const f = { page: 1, perPage: 25 } as never;
  const N = 60;

  const total = await db.order.count({ where: { deletedAt: null } });
  console.log(`local orders: ${total.toLocaleString()}\n`);

  const miss: number[] = [];
  const missCounts: number[] = [];
  for (let i = 0; i < N; i++) {
    await bumpOrderViews(cache); // = what every order write now does
    let t = performance.now();
    await orders.list(viewer, f);
    miss.push(performance.now() - t);
    t = performance.now();
    await orders.counts(viewer, f);
    missCounts.push(performance.now() - t);
  }
  const hit: number[] = [];
  const hitCounts: number[] = [];
  for (let i = 0; i < N; i++) {
    let t = performance.now();
    await orders.list(viewer, f);
    hit.push(performance.now() - t);
    t = performance.now();
    await orders.counts(viewer, f);
    hitCounts.push(performance.now() - t);
  }

  console.log(`list   MISS (after a write)  ${fmt(miss)}`);
  console.log(`list   HIT                   ${fmt(hit)}`);
  console.log(`counts MISS (after a write)  ${fmt(missCounts)}`);
  console.log(`counts HIT                   ${fmt(hitCounts)}`);

  // Single-flight: 50 concurrent readers after ONE write must cost ONE loader.
  await bumpOrderViews(cache);
  const t0 = performance.now();
  await Promise.all(Array.from({ length: 50 }, () => orders.list(viewer, f)));
  console.log(`\n50 concurrent readers after one write: ${(performance.now() - t0).toFixed(1)}ms total (single-flight: one loader, not 50)`);

  const perReadMs = pct(miss, 50) + pct(missCounts, 50);
  console.log(
    `\nWorst case = one list+counts rebuild per write per distinct filter: ~${perReadMs.toFixed(0)}ms of DB work.` +
      `\nAt 1 write/s that is ~${((perReadMs / 1000) * 100).toFixed(0)}% of one DB connection per active filter signature.`,
  );
  await app.close();
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
