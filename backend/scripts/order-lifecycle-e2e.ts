/**
 * FULL ORDER LIFECYCLE - every scenario, every surface, after EVERY move.
 *
 *   npx ts-node -r tsconfig-paths/register scripts/order-lifecycle-e2e.ts
 *
 * Real Nest services, real Redis, real caches and real invalidation. The only
 * thing faked is persistence: the database client (both Prisma clients) is
 * pointed at ONE transaction that is ROLLED BACK at the end, so every read the
 * caches' loaders make sees the in-flight state and nothing is left behind. The
 * orders it creates exist only inside that transaction. Refuses non-localhost.
 *
 * THE ORACLE. After each move, for each viewer and each surface:
 *     cached  = what a user gets by simply opening the page (cache as it is)
 *     fresh   = the same page after wiping every cache key it could come from
 *   cached MUST equal fresh. A stale queue row, a stale count, a stale wallet
 *   card or a stale timeline fails here. Surfaces were primed BEFORE the move,
 *   so the move's own invalidation is exactly what is being tested.
 * Plus: the rollup money cards must equal the live query (two independent
 * implementations of the same number) and the counts must equal a direct
 * GROUP BY on the transaction's own rows.
 */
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
import { OrderClientService } from '../src/orders/order-client.service';
import { OrderMutationsService } from '../src/orders/order-mutations.service';
import { OrderMoneyRollupService } from '../src/orders/order-money-rollup.service';
import { WalletResolver } from '../src/wallet/wallet.resolver';
import { InvoicesResolver } from '../src/invoices/invoices.resolver';
import { ReportsResolver } from '../src/reports/reports.resolver';
import { InsightsResolver } from '../src/insights/insights.resolver';
import { AgentsPerformanceResolver } from '../src/agents-performance/agents-performance.resolver';
import { StockReportResolver } from '../src/stock-report/stock-report.resolver';
import { SoftDeleteService } from '../src/soft-delete/soft-delete.service';
import { Prisma } from '../src/prisma/catalog/generated';

(BigInt.prototype as unknown as { toJSON: () => string }).toJSON = function () {
  return this.toString();
};

type Tx = Prisma.TransactionClient;
const ACTOR = 1n;
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const canon = (v: unknown): string => JSON.stringify(JSON.parse(JSON.stringify(v ?? null)));

let checks = 0;
let failures = 0;
const failed: string[] = [];
function check(label: string, ok: boolean, detail = ''): void {
  checks += 1;
  if (!ok) {
    failures += 1;
    failed.push(`${label}${detail ? ` - ${detail}` : ''}`);
    console.log(`    FAIL  ${label}${detail ? ` - ${detail}` : ''}`);
  }
}

/** First JSON path where two documents differ - so a failure says WHAT is stale. */
function firstDiff(a: unknown, b: unknown, path = '$'): string | null {
  if (JSON.stringify(a) === JSON.stringify(b)) return null;
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const keys = new Set([...Object.keys(a as object), ...Object.keys(b as object)]);
    for (const k of keys) {
      const d = firstDiff((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}.${k}`);
      if (d) return d;
    }
  }
  return `${path}: cached=${JSON.stringify(a)?.slice(0, 60)} fresh=${JSON.stringify(b)?.slice(0, 60)}`;
}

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
  const client = app.get(OrderClientService);
  const mut = app.get(OrderMutationsService);
  const rollup = app.get(OrderMoneyRollupService) as unknown as { flush: () => Promise<void> };
  const walletR = app.get(WalletResolver);
  const invoicesR = app.get(InvoicesResolver);
  const reportsR = app.get(ReportsResolver);
  const insightsR = app.get(InsightsResolver);
  const agentPerfR = app.get(AgentsPerformanceResolver);
  const stockR = app.get(StockReportResolver);
  const softDelete = app.get(SoftDeleteService);

  // ── fixtures: borrow a merchant / country / SKU from a real order ──────────
  const tmplDs = await db.order.findFirst({
    where: { type: 'drop_shipping', deletedAt: null, items: { some: { kind: 'primary' } } },
    orderBy: { id: 'desc' },
    include: { items: { where: { kind: 'primary' }, take: 1 } },
  });
  const tmplLg = await db.order.findFirst({
    where: { type: 'logistic', deletedAt: null, feeProfileId: { not: null }, items: { some: { kind: 'primary' } } },
    orderBy: { id: 'desc' },
    include: { items: { where: { kind: 'primary' }, take: 1 } },
  });
  if (!tmplDs) throw new Error('no local drop-shipping order to borrow a merchant/SKU from');
  const reason = await db.reason.findFirst({ where: { type: 0, active: true, deletedAt: null }, select: { id: true } });
  const agents = await orders.agentOptions();
  const agentId = agents.length ? BigInt(agents[0].id) : null;

  const merchantId = tmplDs.merchantId;
  const viewers = {
    admin: { id: ACTOR },
    merchant: { id: merchantId },
    ...(agentId ? { agent: { id: agentId } } : {}),
  } as Record<string, { id: bigint }>;
  const me = (v: string): never => viewers[v] as never;

  const WIPE = [
    'ord:one:*', 'ord:list2:*', 'ord:cnt2:*', 'ord:mny2:*', 'ord:fin:*', 'ord:fopt:*', 'act:feed:*',
    'wallet:ov:*', 'wallet:t*', 'wallet:life:*', 'wallet:countries*', 'inv:list2:*', 'qs:info:*',
  ];
  const wipe = async (): Promise<void> => {
    for (const p of WIPE) await cache.delMatching(p);
    // version-keyed analytics caches: bumping their namespace forces a true rebuild
    for (const ns of ['ordmoney', 'reports', 'insights', 'agentperf', 'catalog']) await cache.bumpVersion(ns);
  };

  const t0all = performance.now();
  const realTx = db.$transaction.bind(db) as unknown as (
    fn: (tx: Tx) => Promise<void>,
    opts: { timeout: number; maxWait: number },
  ) => Promise<void>;
  const ROLLBACK = new Error('rollback (expected)');

  try {
    await realTx(
      async (tx: Tx) => {
        // ── route BOTH Prisma clients into this one transaction ─────────────
        const route = (target: object, label: string): number => {
          let n = 0;
          for (const k of Object.keys(tx)) {
            if (k.startsWith('$') || k.startsWith('_')) continue;
            Object.defineProperty(target, k, { value: (tx as never)[k], configurable: true });
            n += 1;
          }
          for (const k of ['$queryRaw', '$executeRaw', '$queryRawUnsafe', '$executeRawUnsafe'] as const) {
            Object.defineProperty(target, k, { value: (tx as unknown as Record<string, (...a: unknown[]) => unknown>)[k]?.bind(tx), configurable: true });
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
          console.log(`  routed ${n} model delegates on ${label}`);
          return n;
        };
        route(db, 'catalog client');
        route(mainDb, 'main client');

        // fixtures the lifecycle needs, inside the tx
        const skuId = tmplDs.items[0].skuId;
        await tx.productSku.update({ where: { id: skuId }, data: { stock: 100000 } });
        const lgSku = tmplLg?.items[0]?.skuId ?? null;
        if (lgSku) await tx.productSku.update({ where: { id: lgSku }, data: { stock: 100000 } }).catch(() => undefined);

        const settle = async (): Promise<void> => {
          await activity.flushNow();
          await rollup.flush();
          await sleep(30);
        };

        // ── one order ──────────────────────────────────────────────────────
        const newOrder = async (kind: 'drop_shipping' | 'logistic' = 'drop_shipping', paymentOn = true): Promise<bigint> => {
          const t = kind === 'logistic' ? tmplLg! : tmplDs;
          const sku = kind === 'logistic' ? t.items[0].skuId : skuId;
          const { id } = await create.create(
            {
              type: kind,
              merchantId: t.merchantId,
              countryId: t.countryId,
              feeProfileId: kind === 'logistic' ? t.feeProfileId : null,
              clientName: `LIFECYCLE ${kind} ${Math.floor(Math.random() * 1e6)}`,
              phoneCode: '+965',
              phone: `5${Math.floor(1e7 + Math.random() * 9e6)}`,
              cityId: t.clientCityId,
              areaId: t.clientAreaId,
              address: 'Lifecycle test',
            },
            ACTOR,
          );
          const oid = BigInt(id);
          await items.addItem({ orderId: oid, skuId: sku, kind: 'primary', qty: 1 }, ACTOR);
          await items.setPrimaryTotal(oid, '100.00', ACTOR);
          await tx.order.update({ where: { id: oid }, data: { financeManaged: paymentOn } });
          await orders.invalidateQs?.(oid);
          await cache.del(`ord:one:${oid}`, `ord:fin:${oid}`);
          return oid;
        };

        // ── the surfaces ───────────────────────────────────────────────────
        type Surface = { name: string; viewer: string; read: () => Promise<unknown> };
        const surfacesFor = (oid: bigint): Surface[] => {
          const listArgs = { page: 1, perPage: 25, sort: null, dir: 'desc' } as never;
          const out: Surface[] = [];
          for (const v of Object.keys(viewers)) {
            out.push({ name: 'queue list', viewer: v, read: () => ordersR.listOrders(listArgs, me(v)) });
            out.push({ name: 'status counts', viewer: v, read: () => ordersR.orderStatusCounts(listArgs, me(v)) });
            out.push({ name: 'money cards', viewer: v, read: () => ordersR.orderMoneySummary(listArgs, me(v)) });
            out.push({
              name: 'order page',
              viewer: v,
              read: () => ordersR.order(String(oid), me(v)).catch((e: Error) => `ERR:${e.message}`),
            });
            out.push({
              name: 'timeline',
              viewer: v,
              read: () => ordersR.orderActivity(String(oid), me(v)).catch((e: Error) => `ERR:${e.message}`),
            });
          }
          // Reports / Insights / Agent performance / Stock management. Window = all time.
          const tomorrow = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
          const filter = { from: '2000-01-01', to: tomorrow, dateField: 'CREATION' } as never;
          const guard = (fn: () => Promise<unknown>) => () => fn().catch((e: Error) => `ERR:${e.message}`);
          out.push({ name: 'reports page', viewer: 'admin', read: guard(() => reportsR.report(filter, me('admin'))) });
          out.push({ name: 'reports page', viewer: 'merchant', read: guard(() => reportsR.report(filter, me('merchant'))) });
          out.push({ name: 'insights page', viewer: 'admin', read: guard(() => insightsR.insights(filter, me('admin'))) });
          out.push({ name: 'insights page', viewer: 'merchant', read: guard(() => insightsR.insights(filter, me('merchant'))) });
          out.push({ name: 'agents performance', viewer: 'admin', read: guard(() => agentPerfR.agentsPerformance(filter, me('admin'))) });
          out.push({ name: 'stock movements', viewer: 'admin', read: guard(() => stockR.stockMovements(filter, undefined, me('admin'))) });
          out.push({ name: 'stock SKU roster', viewer: 'admin', read: guard(() => stockR.stockSkus(filter, undefined, me('admin'))) });
          out.push({ name: 'wallet cards (merchant)', viewer: 'merchant', read: () => walletR.walletOverview(me('merchant')) });
          out.push({ name: 'wallet cards (admin->merchant)', viewer: 'admin', read: () => walletR.walletOverview(me('admin'), String(merchantId)) });
          out.push({
            name: 'wallet transactions',
            viewer: 'merchant',
            read: () => walletR.walletTransactions({ page: 1, perPage: 25, sort: null, dir: 'desc' } as never, me('merchant')),
          });
          out.push({
            name: 'wallets table (invoices)',
            viewer: 'admin',
            read: () => invoicesR.merchantInvoices({ page: 1, perPage: 25, dir: 'desc' } as never, me('admin')),
          });
          return out;
        };

        const prime = async (oid: bigint): Promise<void> => {
          for (const s of surfacesFor(oid)) await s.read();
        };

        /** Verify every surface after a move. Returns ms spent. */
        const verify = async (step: string, oid: bigint): Promise<number> => {
          const t0 = performance.now();
          await settle();
          const sf = surfacesFor(oid);
          const cached: unknown[] = [];
          for (const s of sf) cached.push(await s.read());
          const cachedMs = performance.now() - t0;
          await wipe();
          for (let i = 0; i < sf.length; i++) {
            const fresh = await sf[i].read();
            const d = firstDiff(JSON.parse(JSON.stringify(cached[i] ?? null)), JSON.parse(JSON.stringify(fresh ?? null)));
            check(`${step} | ${sf[i].name} [${sf[i].viewer}] cached == fresh`, d === null, d ?? '');
          }
          // two independent implementations of the money cards must agree
          const live = canon(await (orders as never as { moneyLive: (v: unknown, f: unknown) => Promise<unknown> }).moneyLive({ id: ACTOR, canViewAll: true }, {}));
          const roll = canon(await ordersR.orderMoneySummary({ page: 1, perPage: 25 } as never, me('admin')));
          check(`${step} | money cards: rollup == live`, live === roll, `${live.slice(0, 70)} vs ${roll.slice(0, 70)}`);
          // counts equal a direct GROUP BY on this transaction's rows
          const direct = await tx.order.groupBy({ by: ['status'], where: { deletedAt: null }, _count: { _all: true } });
          const counted = (await ordersR.orderStatusCounts({ page: 1, perPage: 25 } as never, me('admin'))) as unknown as Array<{ status: string; count: number }>;
          const same = counted.every((c) => c.count === (direct.find((g) => g.status === c.status)?._count._all ?? 0));
          check(`${step} | counts == direct GROUP BY`, same);
          // the order page matches the row
          const row = await tx.order.findUnique({ where: { id: oid } });
          const page = (await ordersR.order(String(oid), me('admin')).catch(() => null)) as unknown as { status?: string } | null;
          if (row && !row.deletedAt) {
            check(`${step} | order page status == row (${row.status})`, page?.status === row.status, `${page?.status}`);
          }
          // ground truth: Reports' delivered count == the rows; Stock roster == the SKU row
          const allWin = { from: '2000-01-01', to: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10), dateField: 'CREATION' } as never;
          const rep = (await reportsR.report(allWin, me('admin')).catch(() => null)) as unknown as { summary?: { delivered?: number; orders?: number } } | null;
          const dDelivered = await tx.order.count({ where: { deletedAt: null, status: 'delivered' } });
          check(`${step} | reports page delivered == rows (${dDelivered})`, rep?.summary?.delivered === dDelivered, `${rep?.summary?.delivered}`);
          const roster = (await stockR.stockSkus(allWin, undefined, me('admin')).catch(() => null)) as unknown as { rows?: Array<{ skuId: string; stock: number }> } | null;
          const mine = roster?.rows?.find((r) => r.skuId === String(skuId));
          if (mine) {
            const real = await tx.productSku.findUnique({ where: { id: skuId }, select: { stock: true } });
            check(`${step} | stock roster == SKU row (${real?.stock})`, mine.stock === real?.stock, `${mine.stock}`);
          }
          return performance.now() - t0 - (performance.now() - t0 - cachedMs) * 0;
        };

        const timings: Array<[string, number, number]> = [];
        const move = async (step: string, oid: bigint, fn: () => Promise<unknown>): Promise<boolean> => {
          await prime(oid);
          const t = performance.now();
          try {
            await fn();
          } catch (e) {
            check(`${step} | action succeeded`, false, (e as Error).message);
            return false;
          }
          const actionMs = performance.now() - t;
          if (process.env.DEBUG_STEP && step.includes(process.env.DEBUG_STEP)) {
            const key = 'wallet:ov:u' + merchantId;
            const doc = await cache.get<{ __s?: string; d?: { withdrawnLocal?: string } }>(key);
            const vers = await cache.mgetStrings(['ver:wallet-list', 'ver:admincount']);
            const bal = await tx.walletRollup.findUnique({ where: { userId: merchantId } });
            console.log('   DEBUG', step, 'ver:wallet-list/admincount=', vers.join('/'), '| cached ov stamp=', doc?.__s, 'cached withdrawnLocal=', doc?.d?.withdrawnLocal, '| db rollup withdrawnBase=', String(bal?.withdrawnBase), 'ver=', String(bal?.ver));
          }
          const verifyMs = await verify(step, oid);
          timings.push([step, actionMs, verifyMs]);
          process.stdout.write(`  ok-run  ${step}  (action ${actionMs.toFixed(0)}ms)\n`);
          return true;
        };
        const status = async (oid: bigint): Promise<string> => (await tx.order.findUniqueOrThrow({ where: { id: oid } })).status;
        const walletJson = async (): Promise<string> => canon(await walletR.walletOverview(me('merchant')));

        // baseline of the merchant's wallet cards BEFORE any order exists
        await wipe();
        const walletBaseline = await walletJson();

        // ═════ S1 happy path, payment ON ════════════════════════════════════
        console.log('\n== S1 happy path (payment ON): create > calls > processing > confirmed > wfd > dip > delivered > PAID > reset');
        let o = await newOrder();
        await move('S1 create + line + total', o, async () => undefined);
        await move('S1 call: no answer', o, () => mut.logContact({ orderId: o, channel: 'phone', result: 'no_answer' }, ACTOR));
        await move('S1 call: answered', o, () => mut.logContact({ orderId: o, channel: 'phone', result: 'answered' }, ACTOR));
        for (const to of ['processing', 'confirmed', 'wfd', 'dip', 'delivered'] as const) {
          if ((await status(o)) === to) continue;
          await move(`S1 -> ${to}`, o, () => mut.transition(o, to, ACTOR));
        }
        const walletUnpaid = await walletJson();
        await move('S1 SET AS PAID', o, () => mut.bulkMarkPaid([o], ACTOR));
        const walletPaid = await walletJson();
        check('S1 | wallet cards CHANGED when set as paid', walletPaid !== walletUnpaid);
        await move('S1 RESET', o, () => mut.reset(o, ACTOR));
        await wipe();
        check('S1 | wallet cards back to the start EXACTLY after reset', (await walletJson()) === walletBaseline, 'cards differ from baseline');

        // ═════ S2 cancel ════════════════════════════════════════════════════
        console.log('\n== S2 cancelled: create > cancel (reason) > reset');
        o = await newOrder();
        await move('S2 -> cancelled', o, () => mut.transition(o, 'cancelled', ACTOR, reason?.id ?? null));
        await move('S2 reset', o, () => mut.reset(o, ACTOR));

        // ═════ S3 delayed / no answer / back to pending ═════════════════════
        console.log('\n== S3 delayed: pending > processing > no_answer > processing > delayed > confirmed > back? > reset');
        o = await newOrder();
        await move('S3 -> processing', o, () => mut.transition(o, 'processing', ACTOR));
        await move('S3 -> no_answer', o, () => mut.transition(o, 'no_answer', ACTOR));
        await move('S3 -> processing again', o, () => mut.transition(o, 'processing', ACTOR));
        await move('S3 -> delayed', o, () => mut.transition(o, 'delayed', ACTOR, null, new Date(Date.now() + 5 * 86400000)));
        await move('S3 -> confirmed', o, () => mut.transition(o, 'confirmed', ACTOR));
        await move('S3 reset', o, () => mut.reset(o, ACTOR));

        // ═════ S4 duplicated, back to pending ═══════════════════════════════
        console.log('\n== S4 duplicated and back-to-pending');
        o = await newOrder();
        await move('S4 -> processing', o, () => mut.transition(o, 'processing', ACTOR));
        await move('S4 back to pending', o, () => mut.backToPending(o, ACTOR));
        await move('S4 -> duplicated', o, () => mut.transition(o, 'duplicated', ACTOR));
        await move('S4 reset', o, () => mut.reset(o, ACTOR));

        // ═════ S5 returned (RTO fees) ═══════════════════════════════════════
        console.log('\n== S5 returned: ... > dip > returned > reset');
        o = await newOrder();
        for (const to of ['processing', 'confirmed', 'wfd', 'dip', 'returned'] as const) {
          await move(`S5 -> ${to}`, o, () => mut.transition(o, to, ACTOR));
        }
        await move('S5 reset', o, () => mut.reset(o, ACTOR));
        await wipe();
        check('S5 | wallet cards back to the start EXACTLY after reset', (await walletJson()) === walletBaseline);

        // ═════ S6 payment OFF settles on delivery ═══════════════════════════
        console.log('\n== S6 payment OFF: settles on delivery, set-as-paid skips it');
        o = await newOrder('drop_shipping', false);
        for (const to of ['processing', 'confirmed', 'wfd', 'dip', 'delivered'] as const) {
          await move(`S6 -> ${to}`, o, () => mut.transition(o, to, ACTOR));
        }
        await move('S6 set-as-paid is a no-op skip', o, () => mut.bulkMarkPaid([o], ACTOR));
        await move('S6 reset', o, () => mut.reset(o, ACTOR));

        // ═════ S7 assignment + scoped views ═════════════════════════════════
        console.log('\n== S7 assignment: assign agent > agent sees it > unassign');
        o = await newOrder();
        if (agentId) {
          await move('S7 assign to agent', o, () => mut.assign(ACTOR, [o], agentId));
          await move('S7 unassign', o, () => mut.assign(ACTOR, [o], null));
        } else {
          console.log('  (no assignable agent locally - skipped)');
        }

        // ═════ S8 items / total / client edits ══════════════════════════════
        console.log('\n== S8 edits: add line > qty > final total > remove > client');
        o = await newOrder();
        await move('S8 add 2nd line', o, () => items.addItem({ orderId: o, skuId, kind: 'primary', qty: 2 }, ACTOR));
        const line = await tx.orderItem.findFirst({ where: { orderId: o, kind: 'primary' }, orderBy: { id: 'desc' } });
        if (line) {
          await move('S8 change qty', o, () => items.updateItem(line.id, { qty: 3 }, ACTOR));
          await move('S8 set final total', o, () => items.setFinalTotal(o, '250.00', ACTOR));
          await move('S8 remove line', o, () => items.removeItem(line.id, ACTOR));
        }
        const cl = await tx.order.findUniqueOrThrow({ where: { id: o } });
        await move('S8 edit client name', o, () =>
          client.update(
            { orderId: o, name: 'LIFECYCLE renamed', phoneCode: '+965', phone: String(cl.clientPhone ?? '51234567').replace(/\D/g, '').slice(-8), address: 'New address' },
            ACTOR,
          ),
        );

        // ═════ S9 logistic dispatch stages ══════════════════════════════════
        if (tmplLg) {
          console.log('\n== S9 logistic: label_created > preparing > ready > dip > delivered');
          o = await newOrder('logistic');
          // a logistic order is born pending; its first step is straight to wfd, which stamps label_created
          await move('S9 -> wfd (label_created)', o, () => mut.transition(o, 'wfd', ACTOR));
          await move('S9 dispatch -> preparing', o, () => mut.advanceDispatchStage(o, 'preparing', ACTOR));
          await move('S9 dispatch -> ready', o, () => mut.advanceDispatchStage(o, 'ready', ACTOR));
          for (const to of ['dip', 'delivered'] as const) {
            await move(`S9 -> ${to}`, o, () => mut.transition(o, to, ACTOR));
          }
          await move('S9 set as paid', o, () => mut.bulkMarkPaid([o], ACTOR));
          await move('S9 reset', o, () => mut.reset(o, ACTOR));
        }

        // ═════ S10 archive / restore ════════════════════════════════════════
        console.log('\n== S10 archive (soft delete) and restore');
        o = await newOrder();
        await move('S10 -> processing', o, () => mut.transition(o, 'processing', ACTOR));
        let batch = '';
        await move('S10 ARCHIVE', o, async () => {
          const r = await softDelete.archive('order' as never, String(o), ACTOR);
          batch = r.batchId;
        });
        await move('S10 RESTORE', o, () => softDelete.restore(batch, ACTOR));

        // ═════ S11 bulk ═════════════════════════════════════════════════════
        console.log('\n== S11 bulk: 3 orders moved together, set-as-paid in bulk, bulk reset');
        const trio = [await newOrder(), await newOrder(), await newOrder()];
        for (const to of ['processing', 'confirmed', 'wfd', 'dip', 'delivered'] as const) {
          await move(`S11 bulk -> ${to}`, trio[0], () => mut.bulkTransition(trio, to, ACTOR));
        }
        await move('S11 bulk SET AS PAID (3)', trio[0], () => mut.bulkMarkPaid(trio, ACTOR));
        await move('S11 bulk RESET (3)', trio[0], () => mut.bulkReset(trio, ACTOR));
        await wipe();
        check('S11 | wallet cards back to the start EXACTLY after bulk reset', (await walletJson()) === walletBaseline);

        // ═════ natural delay: no explicit flush at all ══════════════════════
        console.log('\n== S12 natural latency: NO explicit flush, wait only the designed 150ms rollup delay');
        o = await newOrder();
        await settle();
        const before = canon(await ordersR.orderMoneySummary({ page: 1, perPage: 25 } as never, me('admin')));
        await mut.transition(o, 'processing', ACTOR);
        const t1 = performance.now();
        let seen = false;
        const afterOrdersJson = async (): Promise<string> =>
          canon(await ordersR.orderStatusCounts({ page: 1, perPage: 25 } as never, me('admin')));
        const countsNow = await afterOrdersJson();
        const processingCount = (JSON.parse(countsNow) as Array<{ status: string; count: number }>).find((c) => c.status === 'processing')?.count;
        const directProcessing = await tx.order.count({ where: { status: 'processing', deletedAt: null } });
        check('S12 | status counts correct IMMEDIATELY (no wait, no flush)', processingCount === directProcessing, `${processingCount} vs ${directProcessing}`);
        const rowNow = (await ordersR.listOrders({ page: 1, perPage: 25, sort: null, dir: 'desc' } as never, me('admin'))) as unknown as { rows: Array<{ id: string; status: string }> };
        check('S12 | queue row shows the new status IMMEDIATELY', rowNow.rows.find((r) => r.id === String(o))?.status === 'processing');
        for (let waited = 0; waited < 1000 && !seen; waited += 50) {
          const nowMoney = canon(await ordersR.orderMoneySummary({ page: 1, perPage: 25 } as never, me('admin')));
          const liveMoney = canon(await (orders as never as { moneyLive: (v: unknown, f: unknown) => Promise<unknown> }).moneyLive({ id: ACTOR, canViewAll: true }, {}));
          seen = nowMoney === liveMoney;
          if (!seen) await sleep(50);
        }
        console.log(`  money cards caught up with the live query ${seen ? `after ${(performance.now() - t1).toFixed(0)}ms` : 'NEVER (within 1s)'}  (before: ${before.slice(0, 30)}...)`);
        check('S12 | money cards converge within 1s of a write', seen);

        // ── timings table ──────────────────────────────────────────────────
        const act = timings.map((t) => t[1]).sort((a, b) => a - b);
        const ver = timings.map((t) => t[2]).sort((a, b) => a - b);
        const p = (xs: number[], q: number): number => xs[Math.min(xs.length - 1, Math.floor(q * xs.length))] ?? 0;
        console.log(`\n  moves run: ${timings.length}`);
        console.log(`  write action  p50 ${p(act, 0.5).toFixed(0)}ms  p95 ${p(act, 0.95).toFixed(0)}ms  max ${act[act.length - 1]?.toFixed(0)}ms`);
        console.log(`  verify (all ${Object.keys(viewers).length * 5 + 4} surfaces, cached+fresh)  p50 ${p(ver, 0.5).toFixed(0)}ms  p95 ${p(ver, 0.95).toFixed(0)}ms`);

        await settle();
        await sleep(300); // let fire-and-forget work drain before the tx closes
        throw ROLLBACK;
      },
      { timeout: 900_000, maxWait: 30_000 },
    );
  } catch (e) {
    if (e !== ROLLBACK && (e as Error).message !== ROLLBACK.message) {
      console.error('\nTEST HARNESS ERROR:', e);
      failures += 1;
    }
  }

  // The rolled-back state lives in Redis now: wipe every key it could be in.
  for (const p of ['ord:one:*', 'ord:list2:*', 'ord:cnt2:*', 'ord:mny2:*', 'ord:fin:*', 'ord:fopt:*', 'act:feed:*', 'wallet:ov:*', 'wallet:t*', 'wallet:life:*', 'wallet:countries*', 'inv:list2:*', 'qs:info:*']) {
    await cache.delMatching(p);
  }
  for (const ns of ['ordlist', 'ordcounts', 'ordmoney', 'wallet-list', 'inv', 'ordone', 'reports', 'insights', 'agentperf']) await cache.bumpVersion(ns);

  console.log(`\n${checks} checks, ${failures} failure(s)  -  ${((performance.now() - t0all) / 1000).toFixed(1)}s total. DATABASE ROLLED BACK.`);
  if (failed.length) {
    console.log('\nFAILED:');
    for (const f of failed.slice(0, 40)) console.log(`  - ${f}`);
  }
  await app.close();
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
