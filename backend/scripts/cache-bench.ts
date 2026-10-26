/**
 * BEFORE / AFTER SPEED BENCHMARK - identical script, run once against the original
 * committed code (HEAD) and once against the working tree, on the same local
 * MySQL + Redis. Uses only APIs that exist in both.
 *
 *   A  page-open latency per surface: COLD (first open) and WARM (cache hit)
 *   B  write latency for every lifecycle action (rolled-back tx, nothing is kept)
 *   C  latency of the FIRST read after each write (cold if invalidated, a hit if not)
 *   D  Redis commands issued per warm page open
 *   E  cache keys left behind per write (garbage)
 *
 * Prints one `RESULT {json}` line for the compare step. Refuses non-localhost.
 */
import Redis from 'ioredis';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { CacheService } from '../src/cache/cache.service';
import { ActivityService } from '../src/activity/activity.service';
import { OrdersResolver } from '../src/orders/orders.resolver';
import { OrdersService } from '../src/orders/orders.service';
import { OrderCreateService } from '../src/orders/order-create.service';
import { OrderItemsService } from '../src/orders/order-items.service';
import { OrderMutationsService } from '../src/orders/order-mutations.service';
import { OrderMoneyRollupService } from '../src/orders/order-money-rollup.service';
import { WalletResolver } from '../src/wallet/wallet.resolver';
import { InvoicesResolver } from '../src/invoices/invoices.resolver';
import { Prisma } from '../src/prisma/catalog/generated';

(BigInt.prototype as unknown as { toJSON: () => string }).toJSON = function () {
  return this.toString();
};
type Tx = Prisma.TransactionClient;
const ACTOR = 1n;
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const pct = (xs: number[], q: number): number => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};
const stat = (xs: number[]): { p50: number; p95: number; n: number } => ({
  p50: +pct(xs, 0.5).toFixed(2),
  p95: +pct(xs, 0.95).toFixed(2),
  n: xs.length,
});

async function main(): Promise<void> {
  if (!/@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? '')) {
    console.error('Refusing to run: DATABASE_URL is not localhost.');
    process.exit(2);
  }
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const db = app.get(CatalogPrismaService);
  const mainDb = app.get(PrismaService);
  const cache = app.get(CacheService);
  const activity = app.get(ActivityService);
  const ordersR = app.get(OrdersResolver);
  const orders = app.get(OrdersService);
  const create = app.get(OrderCreateService);
  const items = app.get(OrderItemsService);
  const mut = app.get(OrderMutationsService);
  const rollup = app.get(OrderMoneyRollupService) as unknown as { flush: () => Promise<void> };
  const walletR = app.get(WalletResolver);
  const invoicesR = app.get(InvoicesResolver);
  const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

  const WIPE = [
    'ord:one:*', 'ord:list*', 'ord:cnt*', 'ord:counts:*', 'ord:mny*', 'ord:money:*', 'ord:fin:*', 'ord:fopt:*',
    'act:feed:*', 'wallet:ov:*', 'wallet:life:*', 'wallet:t*', 'wallet:list:*', 'wallet:countries*', 'inv:*', 'qs:info:*',
  ];
  const wipe = async (): Promise<void> => {
    for (const p of WIPE) await cache.delMatching(p);
    await cache.bumpVersion('ordmoney');
  };
  const countKeys = async (patterns: string[]): Promise<number> => {
    let n = 0;
    for (const p of patterns) {
      let cur = '0';
      do {
        const [c, ks] = await redis.scan(cur, 'MATCH', p, 'COUNT', 1000);
        cur = c;
        n += ks.length;
      } while (cur !== '0');
    }
    return n;
  };
  const cmdCalls = async (): Promise<Record<string, number>> => {
    const info = await redis.info('commandstats');
    const out: Record<string, number> = {};
    for (const line of info.split('\n')) {
      const m = /^cmdstat_(\w+):calls=(\d+)/.exec(line.trim());
      if (m && m[1] !== 'info') out[m[1]] = Number(m[2]);
    }
    return out;
  };

  // a real merchant / order to read
  const tmpl = await db.order.findFirst({
    where: { type: 'drop_shipping', deletedAt: null, items: { some: { kind: 'primary' } } },
    orderBy: { id: 'desc' },
    include: { items: { where: { kind: 'primary' }, take: 1 } },
  });
  if (!tmpl) throw new Error('no local drop-shipping order');
  const oid = String(tmpl.id);
  const merchantId = tmpl.merchantId;
  const me = { id: ACTOR } as never;
  const listArgs = { page: 1, perPage: 25, sort: null, dir: 'desc' } as never;

  const surfaces: Array<[string, () => Promise<unknown>]> = [
    ['order page', () => ordersR.order(oid, me)],
    ['order timeline', () => ordersR.orderActivity(oid, me)],
    ['queue list', () => ordersR.listOrders(listArgs, me)],
    ['status counts', () => ordersR.orderStatusCounts(listArgs, me)],
    ['money cards', () => ordersR.orderMoneySummary(listArgs, me)],
    ['wallet cards', () => walletR.walletOverview(me, String(merchantId))],
    ['wallet transactions', () => walletR.walletTransactions({ page: 1, perPage: 25, sort: null, dir: 'desc' } as never, me)],
    ['wallets table', () => invoicesR.merchantInvoices({ page: 1, perPage: 25, dir: 'desc' } as never, me)],
  ];
  const time = async (fn: () => Promise<unknown>): Promise<number> => {
    const t = performance.now();
    await fn();
    return performance.now() - t;
  };

  const result: Record<string, unknown> = {};

  // ── A: cold / warm per surface ────────────────────────────────────────────
  const A: Record<string, { cold: ReturnType<typeof stat>; warm: ReturnType<typeof stat> }> = {};
  for (const [name, fn] of surfaces) {
    const cold: number[] = [];
    for (let i = 0; i < 12; i++) {
      await wipe();
      cold.push(await time(fn));
    }
    await wipe();
    await fn();
    const warm: number[] = [];
    for (let i = 0; i < 150; i++) warm.push(await time(fn));
    A[name] = { cold: stat(cold), warm: stat(warm) };
  }
  result.A = A;

  // ── D: Redis commands per warm page open ──────────────────────────────────
  const D: Record<string, Record<string, number>> = {};
  for (const [name, fn] of surfaces) {
    await wipe();
    await fn();
    const before = await cmdCalls();
    const N = 100;
    for (let i = 0; i < N; i++) await fn();
    const after = await cmdCalls();
    const per: Record<string, number> = {};
    let total = 0;
    for (const k of Object.keys(after)) {
      const d = (after[k] ?? 0) - (before[k] ?? 0);
      if (d > 0) {
        per[k] = +(d / N).toFixed(2);
        total += d;
      }
    }
    per.TOTAL = +(total / N).toFixed(2);
    D[name] = per;
  }
  result.D = D;

  // ── B/C/E: write latency, first read after each write, leftover keys ──────
  const B: Record<string, number[]> = {};
  const C: Record<string, number[]> = {};
  const rec = (m: Record<string, number[]>, k: string, v: number): void => {
    (m[k] ??= []).push(v);
  };
  let keysBefore = 0;
  let keysAfter = 0;
  let writes = 0;

  const realTx = db.$transaction.bind(db) as unknown as (
    fn: (tx: Tx) => Promise<void>,
    opts: { timeout: number; maxWait: number },
  ) => Promise<void>;
  const ROLLBACK = new Error('rollback (expected)');
  try {
    await realTx(
      async (tx: Tx) => {
        const route = (target: object): void => {
          for (const k of Object.keys(tx)) {
            if (k.startsWith('$') || k.startsWith('_')) continue;
            Object.defineProperty(target, k, { value: (tx as never)[k], configurable: true });
          }
          for (const k of ['$queryRaw', '$executeRaw', '$queryRawUnsafe', '$executeRawUnsafe'] as const) {
            Object.defineProperty(target, k, {
              value: (tx as unknown as Record<string, (...a: unknown[]) => unknown>)[k]?.bind(tx),
              configurable: true,
            });
          }
          Object.defineProperty(target, '$transaction', {
            value: async (arg: unknown): Promise<unknown> => {
              if (typeof arg === 'function') return (arg as (t: Tx) => Promise<unknown>)(tx);
              const out: unknown[] = [];
              for (const p of arg as Array<Promise<unknown>>) out.push(await p);
              return out;
            },
            configurable: true,
          });
        };
        route(db);
        route(mainDb);
        const skuId = tmpl.items[0].skuId;
        await tx.productSku.update({ where: { id: skuId }, data: { stock: 100000 } });
        const settle = async (): Promise<void> => {
          await activity.flushNow();
          await rollup.flush();
        };
        const firstReads = async (o: bigint): Promise<number> => {
          const t = performance.now();
          await ordersR.listOrders(listArgs, me);
          await ordersR.orderStatusCounts(listArgs, me);
          await ordersR.order(String(o), me);
          await walletR.walletOverview(me, String(merchantId));
          return performance.now() - t;
        };

        await wipe();
        keysBefore = await countKeys(['ord:list*', 'ord:cnt*', 'ord:counts:*', 'ord:mny*', 'wallet:t*', 'wallet:list:*', 'inv:*', 'wallet:life:*']);

        const REPS = 10;
        for (let r = 0; r < REPS; r++) {
          let t = performance.now();
          const { id } = await create.create(
            {
              type: 'drop_shipping',
              merchantId,
              countryId: tmpl.countryId,
              feeProfileId: null,
              clientName: `BENCH ${r}`,
              phoneCode: '+965',
              phone: `5${Math.floor(1e7 + Math.random() * 9e6)}`,
              cityId: tmpl.clientCityId,
              areaId: tmpl.clientAreaId,
              address: 'bench',
            },
            ACTOR,
          );
          const o = BigInt(id);
          await items.addItem({ orderId: o, skuId, kind: 'primary', qty: 1 }, ACTOR);
          await items.setPrimaryTotal(o, '100.00', ACTOR);
          await tx.order.update({ where: { id: o }, data: { financeManaged: true } });
          rec(B, 'create order (+line +total)', performance.now() - t);
          await settle();
          rec(C, 'create order (+line +total)', await firstReads(o));
          writes += 3;

          const steps: Array<[string, () => Promise<unknown>]> = [
            ['log a call', () => mut.logContact({ orderId: o, channel: 'phone', result: 'no_answer' }, ACTOR)],
            ['-> processing', () => mut.transition(o, 'processing', ACTOR)],
            ['-> confirmed', () => mut.transition(o, 'confirmed', ACTOR)],
            ['-> wfd', () => mut.transition(o, 'wfd', ACTOR)],
            ['-> dip', () => mut.transition(o, 'dip', ACTOR)],
            ['-> delivered', () => mut.transition(o, 'delivered', ACTOR)],
            ['SET AS PAID', () => mut.bulkMarkPaid([o], ACTOR)],
            ['reset', () => mut.reset(o, ACTOR)],
          ];
          for (const [label, fn] of steps) {
            await firstReads(o); // prime
            t = performance.now();
            await fn();
            rec(B, label, performance.now() - t);
            await settle();
            rec(C, label, await firstReads(o));
            writes += 1;
          }
        }
        keysAfter = await countKeys(['ord:list*', 'ord:cnt*', 'ord:counts:*', 'ord:mny*', 'wallet:t*', 'wallet:list:*', 'inv:*', 'wallet:life:*']);
        await sleep(300);
        throw ROLLBACK;
      },
      { timeout: 900_000, maxWait: 30_000 },
    );
  } catch (e) {
    if ((e as Error).message !== ROLLBACK.message) throw e;
  }
  result.B = Object.fromEntries(Object.entries(B).map(([k, v]) => [k, stat(v)]));
  result.C = Object.fromEntries(Object.entries(C).map(([k, v]) => [k, stat(v)]));
  result.E = { writes, keysBefore, keysAfter, leftoverPerWrite: +(((keysAfter - keysBefore) / Math.max(1, writes))).toFixed(2) };

  await wipe();
  for (const ns of ['ordlist', 'ordcounts', 'ordmoney', 'wallet-list', 'inv', 'ordone']) await cache.bumpVersion(ns);
  console.log(`RESULT ${JSON.stringify(result)}`);
  await redis.quit();
  await app.close();
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
