/**
 * POS Fees — END-TO-END CHECK through the real Nest services against the real
 * local database, inside ONE transaction that is ROLLED BACK at the end.
 *
 *   npx ts-node -r tsconfig-paths/register scripts/pos-fee-e2e.ts
 *
 * For a drop-shipping, a logistic and (when one exists) a full-operation order it
 * settles the SAME order at POS 0% (control) and at 2.5% / 1.37% and proves the
 * only difference anywhere is the POS amount, on EVERY surface:
 *
 *   order_fees row · orders.fees_total · merchant `fees` ledger row · wallet txn
 *   payout · Available card · Total Fees card · wallet detail breakdown + the
 *   "Fees Details" source · order view-page totalProfit (drop) · Estimated card
 *   projection · Reset (exact) · re-settle · idempotency · Refund (fees kept)
 *
 * and the NEGATIVE cases: Payment OFF, returned, delivered-but-unpaid,
 * env unset / garbage.
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import { Prisma } from '../src/prisma/catalog/generated';
import { OrderApplyService, type ApplyContext } from '../src/orders/order-apply.service';
import { OrderMutationsService } from '../src/orders/order-mutations.service';
import { OrdersService } from '../src/orders/orders.service';
import { OrdersMapper } from '../src/orders/orders.mappers';
import { WalletService } from '../src/wallet/wallet.service';
import { CacheService } from '../src/cache/cache.service';
import { orderCacheKey } from '../src/orders/orders.cache';
import { INITIAL_STATUS, type OrderType } from '../src/orders/order-status';
import { posFeeAmount } from '../src/orders/pos-fee';
import { walletFeesNs } from '../src/wallet/wallet.cache';

type Tx = Prisma.TransactionClient;
const D = (v: string | number): Prisma.Decimal => new Prisma.Decimal(v);
const ROLLBACK = new Error('rollback (expected)');
const actor = 1n;

let failures = 0;
let passes = 0;
function check(label: string, ok: boolean, detail = ''): void {
  if (ok) passes += 1;
  else failures += 1;
  console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${label}${!ok && detail ? ` — ${detail}` : ''}`);
}
const near = (a: Prisma.Decimal, b: Prisma.Decimal, tol = '0.01'): boolean =>
  a.sub(b).abs().lte(D(tol));

interface Run {
  pos: Prisma.Decimal;
  feesTotal: Prisma.Decimal;
  payout: Prisma.Decimal; // wallet txn grossSrc (order currency)
  availDelta: Prisma.Decimal; // Available card (base) moved by settling
  feesBaseDelta: Prisma.Decimal; // Total Fees card (base) moved by settling
  cod: Prisma.Decimal;
}

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const db = app.get(CatalogPrismaService);
  const apply = app.get(OrderApplyService);
  const mutations = app.get(OrderMutationsService);
  const orders = app.get(OrdersService);
  const mapper = app.get(OrdersMapper);
  const wallet = app.get(WalletService);
  const cache = app.get(CacheService);
  const viewerW = { id: actor, canViewAll: true } as never;
  const viewerO = { id: actor, canViewAll: true } as never;

  const pick = async (type: OrderType) =>
    db.order.findFirst({
      where: {
        type,
        financeManaged: true,
        deletedAt: null,
        items: { some: { kind: 'primary' } },
        ...(type !== 'drop_shipping' ? { feeProfileId: { not: null } } : {}),
      },
      orderBy: { id: 'desc' },
    });
  const templates = [
    ['drop_shipping', await pick('drop_shipping')],
    ['logistic', await pick('logistic')],
    ['full_operation', await pick('full_operation')],
  ] as const;

  const realTx = db.$transaction.bind(db);
  const patched = [
    'order', 'orderFee', 'orderItem', 'orderLedger', 'orderPhaseApplied', 'orderStockMove',
    'walletTxn', 'walletRollup', 'walletJournal', '$queryRaw', '$executeRaw',
  ] as const;
  const saved = patched.map((k) => [k, Object.getOwnPropertyDescriptor(db, k)] as const);
  const touchedOrders: bigint[] = [];
  const touchedUsers: bigint[] = [];

  try {
    await realTx(
      async (tx: Tx) => {
        (db as unknown as { $transaction: unknown }).$transaction = async (
          fn: (t: Tx) => Promise<unknown>,
        ) => fn(tx);
        for (const k of patched) {
          const v = (tx as never)[k];
          Object.defineProperty(db, k, {
            value: typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(tx) : v,
            configurable: true,
          });
        }
        (mutations as unknown as { activity: unknown }).activity = {
          record: () => undefined,
          recordCritical: async () => undefined,
        };

        for (const [label, o] of templates) {
          if (!o) {
            console.log(`\n[${label}] no template order locally — skipped`);
            continue;
          }
          console.log(`\n══ ${label} (template #${o.id}) ══`);
          touchedOrders.push(o.id);
          touchedUsers.push(o.merchantId);
          const merchant = o.merchantId;
          const start = INITIAL_STATUS[o.type as OrderType];
          let epochSeq = 3000 + Math.floor(Math.random() * 500);
          // The template may carry a REAL historical settlement from its own
          // epoch (local data). This script forces new epochs, so Reset would
          // reverse that old ledger row while its old wallet txn stays — a test
          // artifact, not a product behaviour. Start from a clean order (the
          // whole transaction is rolled back).
          await tx.orderLedger.deleteMany({ where: { orderId: o.id } });
          await tx.walletTxn.deleteMany({ where: { orderId: o.id } });
          await tx.orderFee.deleteMany({ where: { orderId: o.id } });

          const ctxOf = async (): Promise<ApplyContext> =>
            ({ ...(await tx.order.findUniqueOrThrow({ where: { id: o.id } })) }) as unknown as ApplyContext;
          const restate = (data: Prisma.OrderUncheckedUpdateInput) =>
            tx.order.update({ where: { id: o.id }, data });
          // Always read the card fresh: Redis is not part of the rolled-back
          // transaction, so a cached copy would test the cache, not the money.
          const overview = async () => {
            await wallet.invalidateOverview(merchant);
            await wallet.invalidateLists();
            await cache.bumpVersion(walletFeesNs(merchant)).catch(() => undefined);
            return wallet.overview(viewerW, merchant.toString());
          };
          const fresh = async (extra: Prisma.OrderUncheckedUpdateInput = {}): Promise<number> => {
            epochSeq += 1;
            await restate({
              epoch: epochSeq,
              status: 'dip',
              payment: 'unpaid',
              financeManaged: true,
              feeFree: false,
              finalTotal: null,
              financeSettledAt: null,
              feesTotal: null,
              deliveryFee: D(0),
              rtoFee: D(0),
              callcenterFee: D(0),
              marketerPrimaryNet: null,
              marketerLiftNet: null,
              companyLiftNet: null,
              ...(o.type === 'logistic' ? { dispatchStage: null } : {}),
              ...extra,
            });
            await tx.orderPhaseApplied.deleteMany({ where: { orderId: o.id } });
            return epochSeq;
          };
          const toDelivered = async (): Promise<void> => {
            await restate({ status: 'delivered', deliveredAt: new Date() });
            await apply.onStatusEntered(tx, await ctxOf(), actor);
          };
          const posRows = (epoch: number) =>
            tx.orderFee.findMany({ where: { orderId: o.id, epoch, feeKey: 'order.pos' } });

          // One full settlement at a given percent → every figure that moved.
          const settleAt = async (pct: string, finalTotal: Prisma.Decimal | null): Promise<Run> => {
            process.env.POS_FEES_PERCENT = pct;
            const epoch = await fresh({ finalTotal });
            const ord0 = await tx.order.findUniqueOrThrow({ where: { id: o.id } });
            const base = finalTotal ?? ord0.grandTotal;
            const expectPos = pct === '' ? D(0) : posFeeAmount(base, D(pct));
            const tag = `[pct ${pct || 'unset'}${finalTotal ? ' final ' + finalTotal : ''}]`;

            await toDelivered();
            check(`${tag} delivered/unpaid: NO pos row, nothing settled`,
              (await posRows(epoch)).length === 0 &&
                (await tx.order.findUniqueOrThrow({ where: { id: o.id } })).financeSettledAt === null);

            const ov0 = await overview();
            const res = await mutations.bulkMarkPaid([o.id], actor);
            check(`${tag} Set as paid moved`, res.moved === 1, JSON.stringify(res.outcomes));
            const ov1 = await overview();

            const rows = await posRows(epoch);
            const pos = rows[0]?.amount ?? D(0);
            check(`${tag} pos rows = ${expectPos.isZero() ? 0 : 1}`, rows.length === (expectPos.isZero() ? 0 : 1), `${rows.length}`);
            check(`${tag} pos amount = ${expectPos.toFixed(2)} (base ${base})`, pos.equals(expectPos), pos.toFixed(2));
            if (rows[0]) check(`${tag} label is "POS Fees"`, rows[0].label === 'POS Fees');

            const ord = await tx.order.findUniqueOrThrow({ where: { id: o.id } });
            const sumRows = (
              await tx.orderFee.aggregate({ where: { orderId: o.id, epoch }, _sum: { amount: true } })
            )._sum.amount ?? D(0);
            check(`${tag} orders.fees_total = Σ order_fees`, (ord.feesTotal ?? D(0)).equals(sumRows), `${ord.feesTotal} vs ${sumRows}`);
            const ledFees = await tx.orderLedger.aggregate({
              where: { orderId: o.id, epoch, userId: o.feePayerId ?? merchant, account: 'fees', reason: 'settle' },
              _sum: { amount: true },
            });
            check(`${tag} merchant fees ledger = −fees_total`, (ledFees._sum.amount ?? D(0)).equals(sumRows.negated()), `${ledFees._sum.amount}`);

            const txn = await tx.walletTxn.findFirstOrThrow({
              where: { orderId: o.id, epoch, kind: 'order', userId: merchant },
            });
            const payout = txn.grossSrc ?? D(0);
            const expectedPayout = (ord.marketerPrimaryNet ?? D(0)).add(ord.marketerLiftNet ?? D(0)).sub(ord.feesTotal ?? D(0));
            check(`${tag} wallet payout = primaryNet + liftNet − fees_total`, payout.equals(expectedPayout), `${payout} vs ${expectedPayout}`);

            // wallet detail (drawer / print source)
            const det = await wallet.detail(viewerW, txn.id.toString());
            const b = det.breakdown;
            check(`${tag} detail.breakdown.feesTotal = fees_total`, !!b && D(b.feesTotal).equals(sumRows), b?.feesTotal);
            check(`${tag} detail.breakdown.payout = wallet payout`, !!b && D(b.payout).equals(payout), b?.payout);
            const detPos = det.fees.filter((f) => f.feeKey === 'order.pos');
            check(`${tag} Fees Details has ${rows.length} POS line(s)`, detPos.length === rows.length);
            if (rows[0]) check(`${tag} Fees Details POS line = "POS Fees" ${pos.toFixed(2)}`, detPos[0]?.label === 'POS Fees' && D(detPos[0].amount).equals(pos));
            // "Other fees charged" row = fees_total − lift fees must contain the POS amount.
            if (b) {
              const other = D(b.feesTotal).sub(D(b.liftFeesTotal));
              check(`${tag} "Other fees charged" ≥ POS`, other.gte(pos), other.toFixed(2));
            }

            // Order view page (drop): Total profit must equal what the wallet paid out.
            if (o.type === 'drop_shipping') {
              await cache.del(orderCacheKey(o.id));
              // The resolver's own path: the cached document through the real mapper.
              const doc = await orders.detail(viewerO, o.id);
              const view = mapper.toDetail({
                ...doc,
                shipFail: null,
                can: {} as never,
                merchantLabel: null,
              } as never) as unknown as {
                money: { totalProfit: string; feesTotal: string | null };
                fees: Array<{ feeKey: string }>;
              };
              check(`${tag} order view totalProfit = wallet payout`, D(view.money.totalProfit).equals(payout), `${view.money.totalProfit} vs ${payout}`);
              check(`${tag} order view lists POS row`, view.fees.filter((f) => f.feeKey === 'order.pos').length === rows.length);
              await cache.del(orderCacheKey(o.id));
            }

            // idempotent
            const again = await mutations.bulkMarkPaid([o.id], actor);
            check(`${tag} 2nd Set as paid skipped`, again.skipped === 1 && again.moved === 0);
            check(`${tag} still ${rows.length} pos row(s)`, (await posRows(epoch)).length === rows.length);

            return {
              pos,
              feesTotal: ord.feesTotal ?? D(0),
              payout,
              availDelta: D(ov1.withdrawnBase).sub(D(ov0.withdrawnBase)),
              feesBaseDelta: D(ov1.feesBase).sub(D(ov0.feesBase)),
              cod: ord.grandTotal,
            };
          };

          const resetExact = async (tag: string): Promise<void> => {
            const bal0 = D((await overview()).withdrawnBase);
            await mutations.bulkReset([o.id], actor);
            const after = await tx.order.findUniqueOrThrow({ where: { id: o.id } });
            check(`${tag} reset: back to ${start}, unpaid`, after.status === start && after.payment === 'unpaid', after.status);
            const net = await tx.orderLedger.aggregate({ where: { orderId: o.id }, _sum: { amount: true } });
            check(`${tag} reset: ledger nets to zero (POS reversed too)`, (net._sum.amount ?? D(0)).isZero(), `${net._sum.amount}`);
            void bal0;
            if (process.env.DIAG) {
              const j = (v: unknown): string => JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? x.toString() : x));
              console.log('   DIAG txns', j(await tx.walletTxn.findMany({ where: { orderId: o.id }, select: { id: true, kind: true, status: true, epoch: true, grossSrc: true, grossBase: true, userId: true } })));
              console.log('   DIAG ledger', j(await tx.orderLedger.findMany({ where: { orderId: o.id }, select: { epoch: true, userId: true, account: true, reason: true, amount: true } })));
            }
          };

          // ── A. control (0%) vs POS runs ────────────────────────────────────
          const control = await settleAt('0', null);
          // Available before this control run (for the exact-reset check below)
          const bStart = D((await overview()).withdrawnBase).sub(control.availDelta);
          check('[0%] no POS charged at all', control.pos.isZero());
          await resetExact('[0%]');
          check('[0%] reset: Available card back to the start EXACTLY', D((await overview()).withdrawnBase).equals(bStart),
            `${(await overview()).withdrawnBase} vs ${bStart}`);

          for (const [pct, fin] of [
            ['2.5', null],
            ['1.37', null],
            ['2.5', D(0).add(control.cod).add(20)], // a FINAL PRICE override
          ] as const) {
            const tag = `[${pct}%${fin ? ' final' : ''}]`;
            // A control at the SAME base (a final-price override changes the base).
            let ctl = control;
            if (fin) {
              ctl = await settleAt('0', fin);
              await resetExact(tag + ' ctl');
            }
            const run = await settleAt(pct, fin);
            check(`${tag} fees_total = control + POS`, run.feesTotal.equals(ctl.feesTotal.add(run.pos)), `${run.feesTotal} vs ${ctl.feesTotal}+${run.pos}`);
            check(`${tag} wallet payout = control − POS`, run.payout.equals(ctl.payout.sub(run.pos)), `${run.payout} vs ${ctl.payout}-${run.pos}`);
            const ord = await tx.order.findUniqueOrThrow({ where: { id: o.id } });
            const posBase = ord.exchangeRate.isZero() ? run.pos : run.pos.div(ord.exchangeRate);
            check(`${tag} Available card = control − POS(base)`, near(run.availDelta, ctl.availDelta.sub(posBase)), `${run.availDelta} vs ${ctl.availDelta}-${posBase}`);
            check(`${tag} Total Fees card = control + POS(base)`, near(run.feesBaseDelta, ctl.feesBaseDelta.add(posBase)), `${run.feesBaseDelta} vs ${ctl.feesBaseDelta}+${posBase}`);

            // reset → exact reversal, re-settle → one fresh POS row
            await resetExact(tag);
            check(`${tag} reset: Available card back EXACTLY`, D((await overview()).withdrawnBase).equals(bStart));
            process.env.POS_FEES_PERCENT = pct;
            const re = await settleAt(pct, fin);
            check(`${tag} re-settle after reset: same POS`, re.pos.equals(run.pos), `${re.pos} vs ${run.pos}`);

            // Refund keeps the fees (revenue reversed, fees stay) — POS included.
            const r = await mutations.bulkRefund([o.id], actor);
            if (r.moved === 1) {
              const left = await tx.orderLedger.aggregate({
                where: { orderId: o.id, userId: merchant, account: 'fees' },
                _sum: { amount: true },
              });
              check(`${tag} refund: merchant still carries fees incl. POS`, (left._sum.amount ?? D(0)).lte(re.pos.negated()), `${left._sum.amount}`);
            }
            await restate({ payment: 'unpaid', status: 'dip' });
            await resetExact(tag + ' end');
          }

          // ── B. negative cases (2.5%) ───────────────────────────────────────
          process.env.POS_FEES_PERCENT = '2.5';
          {
            const e = await fresh({ financeManaged: false });
            await toDelivered();
            check('[Payment OFF] no POS row', (await posRows(e)).length === 0);
            await resetExact('[Payment OFF]');
          }
          {
            const e = await fresh({ feeFree: true });
            await toDelivered();
            await mutations.bulkMarkPaid([o.id], actor);
            const ff = await tx.order.findUniqueOrThrow({ where: { id: o.id } });
            const ffPos = await posRows(e);
            check('[fee-free] POS STILL charged on COD', ffPos.length === 1 && ffPos[0].amount.equals(posFeeAmount(ff.grandTotal, D('2.5'))), `${ffPos.map((p) => p.amount)}`);
            await resetExact('[fee-free]');
          }
          {
            const e = await fresh();
            await restate({ status: 'returned', returnedAt: new Date() });
            await apply.onStatusEntered(tx, await ctxOf(), actor);
            check('[returned] no POS row', (await posRows(e)).length === 0);
            await resetExact('[returned]');
          }
          for (const bad of ['', 'abc', '-3', '150']) {
            process.env.POS_FEES_PERCENT = bad;
            const e = await fresh();
            await toDelivered();
            await mutations.bulkMarkPaid([o.id], actor);
            check(`[env "${bad || 'unset'}"] no POS row`, (await posRows(e)).length === 0);
            await resetExact(`[env ${bad}]`);
          }

          // ── C. Estimated card projection carries POS before settlement ─────
          {
            const proj = async (pct: string): Promise<Prisma.Decimal> => {
              process.env.POS_FEES_PERCENT = pct;
              await fresh();
              await restate({ status: 'dip' });
              await apply.refreshProjection(tx, await ctxOf());
              return (await tx.order.findUniqueOrThrow({ where: { id: o.id } })).projectedPayoutBase ?? D(0);
            };
            const p0 = await proj('0');
            const p25 = await proj('2.5');
            const ord = await tx.order.findUniqueOrThrow({ where: { id: o.id } });
            const posBase = posFeeAmount(ord.grandTotal, D('2.5')).div(ord.exchangeRate.isZero() ? 1 : ord.exchangeRate);
            check('[projection] Estimated card = control − POS(base)', near(p0.sub(p25), posBase), `${p0} - ${p25} vs ${posBase}`);
            await resetExact('[projection]');
          }
        }

        // ── D. REAL existing orders, nothing restated ─────────────────────────
        console.log('\n══ existing orders (real rows, untouched) ══');
        process.env.POS_FEES_PERCENT = '2.5';
        const unpaid = await tx.order.findMany({
          where: {
            status: 'delivered',
            payment: 'unpaid',
            financeManaged: true,
            feeFree: false,
            deletedAt: null,
            financeSettledAt: null,
            type: { in: ['drop_shipping', 'logistic', 'full_operation'] },
          },
          orderBy: { id: 'desc' },
          take: 8,
        });
        console.log(`  ${unpaid.length} delivered-but-unpaid Payment-ON order(s) found locally`);
        for (const o of unpaid) {
          const tag = `[existing #${o.id} ${o.type}]`;
          touchedOrders.push(o.id);
          touchedUsers.push(o.merchantId);
          const base = o.finalTotal ?? o.grandTotal;
          const expect = posFeeAmount(base, D('2.5'));
          const res = await mutations.bulkMarkPaid([o.id], actor);
          if (res.moved !== 1) {
            console.log(`  skip  ${tag} not settleable here: ${JSON.stringify(res.outcomes)}`);
            continue;
          }
          const rows = await tx.orderFee.findMany({ where: { orderId: o.id, epoch: o.epoch } });
          const pos = rows.filter((r) => r.feeKey === 'order.pos');
          const others = rows.filter((r) => r.feeKey !== 'order.pos').reduce((s, r) => s.add(r.amount), D(0));
          const ord = await tx.order.findUniqueOrThrow({ where: { id: o.id } });
          check(`${tag} POS ${expect.toFixed(2)} on base ${base}`, expect.isZero() ? pos.length === 0 : pos.length === 1 && pos[0].amount.equals(expect), `${pos.map((p) => p.amount)}`);
          check(`${tag} fees_total = existing fees ${others.toFixed(2)} + POS`, (ord.feesTotal ?? D(0)).equals(others.add(pos[0]?.amount ?? D(0))), `${ord.feesTotal}`);
          const txn = await tx.walletTxn.findFirst({ where: { orderId: o.id, epoch: o.epoch, kind: 'order', userId: o.feePayerId ? undefined : o.merchantId } });
          if (txn) {
            const want = (ord.marketerPrimaryNet ?? D(0)).add(ord.marketerLiftNet ?? D(0)).sub(ord.feesTotal ?? D(0));
            check(`${tag} wallet payout = nets − fees_total`, (txn.grossSrc ?? D(0)).equals(want), `${txn.grossSrc} vs ${want}`);
            const det = await wallet.detail(viewerW, txn.id.toString());
            check(`${tag} detail payout/fees agree`, !!det.breakdown && D(det.breakdown.payout).equals(want) && D(det.breakdown.feesTotal).equals(ord.feesTotal ?? D(0)));
          }
        }
        // Already-paid orders from before this feature: untouched by it.
        const prePaid = await tx.order.findMany({
          where: {
            payment: 'paid',
            status: 'delivered',
            deletedAt: null,
            financeSettledAt: { not: null },
            // not the ones this very run just settled above
            id: { notIn: [...unpaid.map((u) => u.id), ...touchedOrders] },
          },
          orderBy: { id: 'desc' },
          take: 30,
          select: { id: true, epoch: true, feesTotal: true, type: true },
        });
        let withPos = 0;
        for (const p of prePaid) {
          const rows = await tx.orderFee.findMany({ where: { orderId: p.id, epoch: p.epoch } });
          if (rows.some((r) => r.feeKey === 'order.pos')) withPos += 1;
          const sum = rows.reduce((s, r) => s.add(r.amount), D(0));
          if (!(p.feesTotal ?? D(0)).equals(sum) && p.type !== 'drop_shipping') {
            check(`[already paid #${p.id}] fees_total matches its fee rows`, false, `${p.feesTotal} vs ${sum}`);
          }
        }
        check(`[already paid] ${prePaid.length} orders sampled: none carries a POS row`, withPos === 0, `${withPos}`);

        throw ROLLBACK;
      },
      { timeout: 280_000, maxWait: 30_000 },
    );
  } catch (e) {
    if (e !== ROLLBACK) throw e;
  } finally {
    (db as unknown as { $transaction: unknown }).$transaction = realTx;
    for (const [k, d] of saved) if (d) Object.defineProperty(db, k, d);
    // Redis is not rolled back: drop anything the rolled-back run cached.
    for (const id of touchedOrders) await cache.del(orderCacheKey(id));
    for (const u of touchedUsers) await wallet.invalidateOverview(u);
    await wallet.invalidateLists();
    delete process.env.POS_FEES_PERCENT;
  }

  console.log(
    failures === 0
      ? `\nALL ${passes} CHECKS PASSED (rolled back — database unchanged)`
      : `\n${failures} CHECK(S) FAILED, ${passes} passed (rolled back)`,
  );
  await app.close();
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
