/**
 * 080 — FULL STATUS MATRIX through the real `transition()` / `reset()` /
 * `bulkMarkPaid()` against the real local database, inside ONE transaction that
 * is ROLLED BACK at the end (nothing is left behind).
 *
 *   npx ts-node -r tsconfig-paths/register scripts/order-paid-matrix.ts [stock]
 *
 * For EVERY order type × Payment ON/OFF × EVERY legal edge (from → to):
 *   reset to the start → walk the shortest legal path to `from` → take the edge
 * and assert the money invariants after every single step. Then, from EVERY
 * reachable status: Reset, and Set-as-paid, and assert the wallet.
 *
 * Invariants (after every step):
 *   I1  wallet delta == Σ the order's merchant ledger base amounts (the wallet
 *       is a projection of the ledger, never ahead of or behind it)
 *   I2  paid ⇒ delivered ∧ Payment ON
 *   I3  delivered ∧ Payment ON ∧ ¬paid ⇒ no ledger rows at this epoch, no
 *       finance_settled_at (delivery moves NOTHING)
 *   I4  delivered ∧ Payment ON ∧ paid ⇒ finance_settled_at set
 *   I5  delivered ∧ Payment OFF ⇒ finance_settled_at set on delivery (unchanged)
 *   I6  returned ⇒ finance_settled_at set regardless of Payment (unchanged)
 *   I7  after Reset: status = start, epoch+1, paid = false, not settled, and the
 *       merchant's all-time ledger nets to 0 and the wallet is back at baseline
 *   I8  Set-as-paid settles ONLY a delivered Payment-ON unpaid order; every
 *       other status is skipped and moves no money
 *
 * Pass `stock` to leave stock_managed ON (stock gates real; edges the template's
 * SKUs cannot satisfy are reported REFUSED, not failed). Default turns stock
 * management OFF so the money paths are exercised for every edge.
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import { Prisma } from '../src/prisma/catalog/generated';
import { OrderMutationsService } from '../src/orders/order-mutations.service';
import {
  INITIAL_STATUS,
  ORDER_STATUSES,
  ORDER_TYPES,
  nextStatuses,
  statusAllowedForType,
  type OrderStatus,
  type OrderType,
} from '../src/orders/order-status';

type Tx = Prisma.TransactionClient;
const D = (v: string | number): Prisma.Decimal => new Prisma.Decimal(v);
const ROLLBACK = new Error('rollback (expected)');
const KEEP_STOCK = process.argv.includes('stock');

let passed = 0;
let refused = 0;
const failures: string[] = [];
function check(label: string, ok: boolean, detail = ''): void {
  if (ok) passed += 1;
  else failures.push(`${label}${detail ? ` — ${detail}` : ''}`);
}

/** Shortest legal path start → target for this type. */
function pathTo(type: OrderType, target: OrderStatus): OrderStatus[] | null {
  const start = INITIAL_STATUS[type];
  if (target === start) return [];
  const q: Array<[OrderStatus, OrderStatus[]]> = [[start, []]];
  const seen = new Set<OrderStatus>([start]);
  while (q.length) {
    const [s, p] = q.shift()!;
    for (const n of nextStatuses(type, s)) {
      if (seen.has(n)) continue;
      const np = [...p, n];
      if (n === target) return np;
      seen.add(n);
      q.push([n, np]);
    }
  }
  return null;
}

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error'],
  });
  const db = app.get(CatalogPrismaService);
  const mutations = app.get(OrderMutationsService);
  const actor = 1n;

  const donor = await db.order.findFirst({
    where: {
      type: 'logistic',
      financeManaged: true,
      deletedAt: null,
      feeProfileId: { not: null },
      items: { some: { kind: 'primary' } },
    },
    orderBy: { id: 'desc' },
  });
  const dropDonor = await db.order.findFirst({
    where: {
      type: 'drop_shipping',
      financeManaged: true,
      deletedAt: null,
      items: { some: { kind: 'primary' } },
    },
    orderBy: { id: 'desc' },
  });
  if (!donor || !dropDonor) throw new Error('need a logistic and a drop_shipping donor order');
  const reason = await db.reason.findFirst({ select: { id: true } });
  if (!reason) throw new Error('need a cancel reason');

  const realTx = db.$transaction.bind(db);
  const realOrder = Object.getOwnPropertyDescriptor(db, 'order');
  const tomorrow = new Date(Date.now() + 86_400_000);

  try {
    await realTx(
      async (tx: Tx) => {
        (db as unknown as { $transaction: unknown }).$transaction = async (
          fn: (t: Tx) => Promise<unknown>,
        ) => fn(tx);
        Object.defineProperty(db, 'order', { value: tx.order, configurable: true });
        (mutations as unknown as { activity: unknown }).activity = { record: () => undefined, recordCritical: async () => undefined };
        (mutations as unknown as { invalidate: unknown }).invalidate = async () => undefined;

        let combos = 0;
        for (const type of ORDER_TYPES) {
          const base = type === 'drop_shipping' ? dropDonor : donor;
          const merchant = base.merchantId;

          const bal = async (): Promise<Prisma.Decimal> =>
            (await tx.walletRollup.findUnique({ where: { userId: merchant } }))?.withdrawnBase ?? D(0);
          const ledgerBase = async (epoch?: number): Promise<Prisma.Decimal> =>
            (
              await tx.orderLedger.aggregate({
                where: { orderId: base.id, userId: merchant, ...(epoch ? { epoch } : {}) },
                _sum: { baseAmount: true },
              })
            )._sum.baseAmount ?? D(0);
          const ledgerRows = (epoch: number): Promise<number> =>
            tx.orderLedger.count({ where: { orderId: base.id, epoch } });
          const row = (): Promise<Prisma.OrderGetPayload<object>> =>
            tx.order.findUniqueOrThrow({ where: { id: base.id } });

          for (const fm of [true, false]) {
            const tag = `${type}/${fm ? 'PayON' : 'PayOFF'}`;

            /** Back to a pristine pending order, on a new unused epoch. */
            const fresh = async (): Promise<number> => {
              const epoch = 900 + Math.floor(Math.random() * 90000);
              await tx.orderPhaseApplied.deleteMany({ where: { orderId: base.id } });
              // The borrowed order carries stock history from earlier scenarios; the
              // stock guard (rightly) refuses an order whose moves disagree with its
              // flag, so each scenario starts with a clean stock ledger.
              await tx.orderStockMove.deleteMany({ where: { orderId: base.id } });
              await tx.order.update({
                where: { id: base.id },
                data: {
                  type,
                  epoch,
                  status: 'pending',
                  payment: 'unpaid',
                  financeManaged: fm,
                  stockManaged: KEEP_STOCK ? base.stockManaged : false,
                  feeProfileId: type === 'drop_shipping' ? null : donor.feeProfileId,
                  dispatchStage: null,
                  stockAppliedAt: null,
                  financeSettledAt: null,
                  feesTotal: null,
                  deliveryFee: D(0),
                  rtoFee: D(0),
                  callcenterFee: D(0),
                  marketerPrimaryNet: null,
                  marketerLiftNet: null,
                  companyLiftNet: null,
                  projectedPayoutBase: null,
                  confirmedAt: null,
                  deliveredAt: null,
                  cancelledAt: null,
                  returnedAt: null,
                  closedAt: null,
                  cancelReasonId: null,
                  delayedTo: null,
                  noAnswerStreak: 0,
                },
              });
              return epoch;
            };

            const step = async (to: OrderStatus): Promise<'ok' | 'refused'> => {
              try {
                await mutations.transition(base.id, to, actor, reason.id, tomorrow);
                return 'ok';
              } catch (e) {
                const m = (e as Error).message;
                if (KEEP_STOCK && /stock|available|units/i.test(m)) return 'refused';
                throw new Error(`transition → ${to}: ${m}`);
              }
            };

            // Ledger rows from earlier scenarios on the borrowed order stay
            // (nothing here deletes history); measure movement SINCE this scenario began.
            let l0 = D(0);
            const invariants = async (label: string, b0: Prisma.Decimal): Promise<void> => {
              const o = await row();
              const delta = (await bal()).sub(b0);
              const net = (await ledgerBase()).sub(l0);
              check(`${label} I1 wallet=ledger`, delta.equals(net), `${delta} vs ${net}`);
              check(`${label} I2 paid⇒delivered∧PayON`, o.payment === 'unpaid' || (o.status === 'delivered' && o.financeManaged));
              if (o.status === 'delivered' && o.financeManaged && o.payment === 'unpaid') {
                check(`${label} I3 delivered/unpaid moves nothing`, (await ledgerRows(o.epoch)) === 0 && o.financeSettledAt === null);
              }
              if (o.status === 'delivered' && o.financeManaged && o.payment === 'paid') {
                check(`${label} I4 paid ⇒ settled`, o.financeSettledAt !== null);
              }
              if (o.status === 'delivered' && !o.financeManaged) {
                check(`${label} I5 PayOFF settles on delivery`, o.financeSettledAt !== null);
              }
              if (o.status === 'returned') {
                check(`${label} I6 returned settles`, o.financeSettledAt !== null);
              }
            };

            /** Walk to `target` through real transitions; null if a stock gate refused. */
            const walk = async (target: OrderStatus): Promise<boolean> => {
              const p = pathTo(type, target);
              if (p === null) return false;
              for (const s of p) {
                if ((await step(s)) === 'refused') {
                  refused += 1;
                  return false;
                }
              }
              return true;
            };

            // ── every legal edge ──────────────────────────────────────────
            for (const from of ORDER_STATUSES) {
              if (!statusAllowedForType(type, from)) continue;
              for (const to of nextStatuses(type, from)) {
                combos += 1;
                const label = `${tag} ${from}→${to}`;
                try {
                  await fresh();
                  const b0 = await bal();
                  l0 = await ledgerBase();
                  if (!(await walk(from))) continue;
                  await invariants(`${label} [at ${from}]`, b0);
                  if ((await step(to)) === 'refused') {
                    refused += 1;
                    continue;
                  }
                  check(`${label} status`, (await row()).status === to);
                  await invariants(label, b0);
                } catch (e) {
                  failures.push(`${label} THREW — ${(e as Error).message}`);
                }
              }
            }

            // ── from EVERY reachable status: Reset, and Set-as-paid ───────
            for (const at of ORDER_STATUSES) {
              if (!statusAllowedForType(type, at)) continue;
              const label = `${tag} @${at}`;
              try {
                await fresh();
                const b0 = await bal();
                l0 = await ledgerBase();
                if (!(await walk(at))) continue;

                const before = await row();
                const bPre = await bal();
                const mp = await mutations.bulkMarkPaid([base.id], actor);
                const shouldSettle = at === 'delivered' && fm;
                check(
                  `${label} I8 set-as-paid ${shouldSettle ? 'settles' : 'skips'}`,
                  shouldSettle ? mp.moved === 1 : mp.moved === 0 && mp.skipped === 1,
                  JSON.stringify(mp.outcomes),
                );
                if (!shouldSettle) {
                  check(`${label} I8 skip moves no money`, (await bal()).equals(bPre));
                }
                void before;
                await invariants(`${label} after set-as-paid`, b0);

                const e0 = (await row()).epoch;
                const rs = await mutations.bulkReset([base.id], actor);
                check(`${label} reset ok`, rs.moved === 1, JSON.stringify(rs.outcomes));
                const o = await row();
                check(`${label} I7 status=start`, o.status === INITIAL_STATUS[type], o.status);
                check(`${label} I7 epoch+1`, o.epoch === e0 + 1);
                check(`${label} I7 paid=false`, o.payment === 'unpaid');
                check(`${label} I7 not settled`, o.financeSettledAt === null);
                check(`${label} I7 ledger nets 0`, (await ledgerBase()).isZero(), `${await ledgerBase()}`);
                check(`${label} I7 wallet back to baseline`, (await bal()).equals(b0), `${await bal()} vs ${b0}`);
              } catch (e) {
                failures.push(`${label} THREW — ${(e as Error).message}`);
              }
            }
          }
        }
        console.log(`edges exercised per type×mode combos: ${combos}`);
        throw ROLLBACK;
      },
      { timeout: 600_000, maxWait: 30_000 },
    );
  } catch (e) {
    if (e !== ROLLBACK) throw e;
  } finally {
    (db as unknown as { $transaction: unknown }).$transaction = realTx;
    if (realOrder) Object.defineProperty(db, 'order', realOrder);
  }

  console.log(`\nchecks passed: ${passed}   refused (stock gate): ${refused}   FAILED: ${failures.length}`);
  for (const f of failures.slice(0, 60)) console.log(`  FAIL  ${f}`);
  await app.close();
  process.exit(failures.length === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
