/**
 * Orders → wallet → journal, END TO END through the real Nest services against
 * the real local database. Proves the wallet changes of this release (journal
 * 078/079, statement, totals) did not disturb the order flow and that every
 * balance figure agrees with the order's own money.
 *
 *   npx ts-node -r tsconfig-paths/register scripts/wallet-order-flow-e2e.ts [templateOrderId]
 *
 * Copies a delivered order (default: merchant #47's latest) — same merchant,
 * type, country, city, fee profile and items — into fresh test orders and walks:
 *
 *   A  pending → processing → confirmed → wfd → dip → delivered, then RESET
 *   B  … → dip → returned, then RESET
 *   C  pending → processing → cancelled
 *
 * After every step it asserts, against the database:
 *   • wallet credit = the merchant's order_ledger rows for that epoch (USD + SAR)
 *   • wallet_rollup moved by exactly that amount
 *   • exactly one journal line, right event, delta = the credit, balance_after =
 *     live balance, local (SAR) chain = previous + this
 *   • a cancel before settlement writes nothing
 * Then the statement for the run window reconciles, and cleanup proves the
 * balance, journal chain, order-money cards and stock are back where they were.
 *
 * QS is stubbed off (no carrier calls). Everything created is removed at the end.
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import { Prisma } from '../src/prisma/catalog/generated';
import { OrderCreateService } from '../src/orders/order-create.service';
import { OrderItemsService } from '../src/orders/order-items.service';
import { OrderMutationsService } from '../src/orders/order-mutations.service';
import { OrderMoneyRollupService } from '../src/orders/order-money-rollup.service';
import { WalletStatementService } from '../src/wallet/wallet-statement.service';
import { CacheService } from '../src/cache/cache.service';
import { nextStatuses } from '../src/orders/order-status';
import { walletOverviewKey } from '../src/wallet/wallet.cache';

const ACTOR = 95n;
const TAG = 'E2E-WALLET';
let failures = 0;
function check(label: string, ok: boolean, detail: unknown = ''): void {
  if (!ok) failures += 1;
  console.log(
    `  ${ok ? 'ok  ' : 'FAIL'}  ${label}${!ok ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`,
  );
}
const D = (v: Prisma.Decimal | null | undefined): Prisma.Decimal =>
  v ?? new Prisma.Decimal(0);

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error'],
  });
  const db = app.get(CatalogPrismaService);
  const create = app.get(OrderCreateService);
  const items = app.get(OrderItemsService);
  const mutations = app.get(OrderMutationsService);
  const moneyRollup = app.get(OrderMoneyRollupService);
  const statements = app.get(WalletStatementService);
  const cache = app.get(CacheService);
  // No carrier: the DIP gate (QS) is answered locally.
  const gates = (
    mutations as unknown as { gates: { active: () => Promise<unknown> } }
  ).gates;
  gates.active = async () => null;

  const templateId = process.argv[2]
    ? BigInt(process.argv[2])
    : (
        await db.order.findFirstOrThrow({
          where: { merchantId: 47n, status: 'delivered' },
          orderBy: { id: 'desc' },
          select: { id: true },
        })
      ).id;
  const tpl = await db.order.findUniqueOrThrow({ where: { id: templateId } });
  const tplItems = await db.orderItem.findMany({
    where: { orderId: templateId },
  });
  const merchant = tpl.merchantId;
  console.log(
    `\ntemplate order #${templateId} — merchant #${merchant}, ${tpl.type}, ${tplItems.length} item line(s)`,
  );

  // Baselines.
  const rollupOf = async (): Promise<Prisma.Decimal> =>
    D(
      (await db.walletRollup.findUnique({ where: { userId: merchant } }))
        ?.withdrawnBase,
    );
  const lastJournal = async () =>
    db.walletJournal.findFirst({
      where: { userId: merchant },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
  const baseBalance = await rollupOf();
  const baseJournal = await lastJournal();
  const baseStock = new Map<string, number>();
  for (const it of tplItems) {
    const s = await db.productSku.findUnique({
      where: { id: it.skuId },
      select: { stock: true },
    });
    baseStock.set(String(it.skuId), s?.stock ?? 0);
  }
  const runStart = new Date(Date.now() - 1000);
  const orderIds: bigint[] = [];

  /** The merchant's settlement for an order epoch, straight from order_ledger. */
  const ledgerFor = async (orderId: bigint, epoch: number) => {
    const g = await db.orderLedger.aggregate({
      where: { orderId, epoch, userId: merchant },
      _sum: { baseAmount: true, amount: true },
    });
    return { base: D(g._sum.baseAmount), src: D(g._sum.amount) };
  };

  /** One step: exactly the journal lines expected, balances right, chains right. */
  const expectJournal = async (
    label: string,
    since: bigint,
    expected: Array<{
      event: string;
      delta: Prisma.Decimal;
      src: Prisma.Decimal;
    }>,
    balanceBefore: Prisma.Decimal,
  ): Promise<void> => {
    const rows = await db.walletJournal.findMany({
      where: { userId: merchant, id: { gt: since } },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    check(
      `${label}: ${expected.length} journal line(s) [${expected.map((e) => `${e.event} ${e.delta.toFixed(2)}`).join(', ')}]`,
      rows.length === expected.length &&
        rows.every(
          (r, i) =>
            r.event === expected[i].event &&
            r.deltaBase.equals(expected[i].delta),
        ),
      rows.map((r) => [r.event, r.deltaBase.toFixed(2)]),
    );
    const live = await rollupOf();
    const sum = expected.reduce(
      (s, e) => s.add(e.delta),
      new Prisma.Decimal(0),
    );
    check(
      `${label}: balance moved by exactly ${sum.toFixed(2)} (${balanceBefore.toFixed(2)} → ${live.toFixed(2)})`,
      live.equals(balanceBefore.add(sum)),
    );
    if (rows.length) {
      check(
        `${label}: last line's balance_after = live balance`,
        rows[rows.length - 1].balanceAfterBase.equals(live),
      );
      check(
        `${label}: local amounts match the ledger (${expected.map((e) => e.src.toFixed(2)).join(', ')})`,
        rows.every((r, i) => D(r.deltaSrc).equals(expected[i].src)),
        rows.map((r) => r.deltaSrc?.toFixed(2)),
      );
    }
  };

  const newOrder = async (): Promise<bigint> => {
    const { id } = await create.create(
      {
        type: tpl.type,
        merchantId: String(merchant),
        countryId: tpl.countryId,
        feeProfileId: tpl.feeProfileId ?? undefined,
        clientName: `${TAG} client`,
        phoneCode: tpl.clientPhoneCode || '+966',
        phone: `5${String(Date.now()).slice(-8)}`,
        cityId: tpl.clientCityId ? String(tpl.clientCityId) : undefined,
        address: 'Test street 1',
      } as never,
      ACTOR,
    );
    const oid = BigInt(id);
    orderIds.push(oid);
    for (const it of tplItems) {
      await items.addItem(
        { orderId: oid, skuId: it.skuId, kind: it.kind as never, qty: it.qty },
        ACTOR,
      );
    }
    // The template's real COD, so the merchant's share is a real settlement
    // (not just fees).
    if (!tpl.primaryTotal.isZero()) {
      await (
        items as unknown as {
          setPrimaryTotal: (
            o: bigint,
            v: string,
            a: bigint,
          ) => Promise<unknown>;
        }
      ).setPrimaryTotal(oid, tpl.primaryTotal.toFixed(2), ACTOR);
    }
    return oid;
  };
  /**
   * Walk the order to `target` along the REAL transition rules for its type
   * (shortest path through `nextStatuses`), never a hard-coded path — a
   * logistic order skips the call-centre statuses, for instance.
   */
  const move = async (oid: bigint, target: string): Promise<void> => {
    const from = (
      await db.order.findUniqueOrThrow({
        where: { id: oid },
        select: { status: true },
      })
    ).status as string;
    const prev = new Map<string, string>();
    const queue = [from];
    const seen = new Set([from]);
    while (queue.length && !seen.has(target)) {
      const cur = queue.shift()!;
      for (const n of nextStatuses(
        tpl.type as never,
        cur as never,
      ) as string[]) {
        if (seen.has(n)) continue;
        seen.add(n);
        prev.set(n, cur);
        queue.push(n);
      }
    }
    if (!seen.has(target))
      throw new Error(`no path ${from} → ${target} for ${tpl.type}`);
    const path: string[] = [];
    for (let at = target; at !== from; at = prev.get(at)!) path.unshift(at);
    console.log(`  path: ${from} → ${path.join(' → ')}`);
    for (const to of path) {
      // A cancel needs a reason (business rule) — use any existing one.
      const reason =
        to === 'cancelled'
          ? ((await db.reason.findFirst({ select: { id: true } }))?.id ?? null)
          : null;
      await mutations.transition(oid, to as never, ACTOR, reason);
    }
  };
  const epochOf = async (oid: bigint): Promise<number> =>
    (
      await db.order.findUniqueOrThrow({
        where: { id: oid },
        select: { epoch: true },
      })
    ).epoch;
  const cursor = async (): Promise<bigint> => (await lastJournal())?.id ?? 0n;

  try {
    // ── A: delivered, then reset ───────────────────────────────────────────
    console.log('\nA  delivered → reset');
    const a = await newOrder();
    let since = await cursor();
    let bal = await rollupOf();
    await move(a, 'wfd');
    await expectJournal('A up to wfd (no settlement yet)', since, [], bal);
    since = await cursor();
    await move(a, 'delivered');
    const aEpoch = await epochOf(a);
    const aLedger = await ledgerFor(a, aEpoch);
    const aTxn = await db.walletTxn.findFirst({
      where: { orderId: a, epoch: aEpoch, kind: 'order' },
    });
    check(
      `A delivered: wallet credit = order_ledger share (${aLedger.base.toFixed(2)} USD / ${aLedger.src.toFixed(2)} ${tpl.currencyCode})`,
      !!aTxn &&
        aTxn.grossBase.equals(aLedger.base) &&
        D(aTxn.grossSrc).equals(aLedger.src),
      aTxn && [aTxn.grossBase.toFixed(2), aTxn.grossSrc?.toFixed(2)],
    );
    await expectJournal(
      'A delivered',
      since,
      [{ event: 'order_settled', delta: aLedger.base, src: aLedger.src }],
      bal,
    );
    since = await cursor();
    bal = await rollupOf();
    await mutations.reset(a, ACTOR);
    await expectJournal(
      'A reset',
      since,
      [
        {
          event: 'order_reversed',
          delta: aLedger.base.negated(),
          src: aLedger.src.negated(),
        },
      ],
      bal,
    );

    // ── B: returned, then reset ────────────────────────────────────────────
    console.log('\nB  returned → reset');
    const b = await newOrder();
    await move(b, 'dip');
    since = await cursor();
    bal = await rollupOf();
    await move(b, 'returned');
    const bEpoch = await epochOf(b);
    const bLedger = await ledgerFor(b, bEpoch);
    const bSettles = !bLedger.base.isZero();
    console.log(
      `  (returned ${tpl.type} order settles ${bLedger.base.toFixed(2)} USD for the merchant)`,
    );
    await expectJournal(
      'B returned',
      since,
      bSettles
        ? [{ event: 'order_settled', delta: bLedger.base, src: bLedger.src }]
        : [],
      bal,
    );
    since = await cursor();
    bal = await rollupOf();
    await mutations.reset(b, ACTOR);
    await expectJournal(
      'B reset',
      since,
      bSettles
        ? [
            {
              event: 'order_reversed',
              delta: bLedger.base.negated(),
              src: bLedger.src.negated(),
            },
          ]
        : [],
      bal,
    );

    // ── C: cancelled before any settlement ─────────────────────────────────
    console.log('\nC  cancelled');
    const c = await newOrder();
    since = await cursor();
    bal = await rollupOf();
    await move(c, 'cancelled');
    await expectJournal('C cancelled', since, [], bal);

    // ── Balance + statement over the run ───────────────────────────────────
    console.log('\nafter all flows');
    check(
      `balance back to the start (${baseBalance.toFixed(2)})`,
      (await rollupOf()).equals(baseBalance),
    );
    const st = await statements.compute(merchant, {
      gte: runStart,
      lt: new Date(Date.now() + 60_000),
    });
    check(
      `statement over the run reconciles (opening ${st.opening?.toFixed(2)} + net ${st.credits.add(st.debits).toFixed(2)} = closing ${st.closing?.toFixed(2)})`,
      st.reconciled,
    );
    check(
      `statement prints in ${st.local?.currency ?? 'USD'}; local opening = local closing (net zero run)`,
      !st.local || st.local.opening.equals(st.local.closing),
      st.local && [st.local.opening.toFixed(2), st.local.closing.toFixed(2)],
    );
  } catch (e) {
    // A crash in a flow is a failure — never let the cleanup below hide it.
    failures += 1;
    console.log(`  FAIL  flow crashed: ${(e as Error).stack ?? String(e)}`);
  } finally {
    // ── Cleanup ────────────────────────────────────────────────────────────
    console.log('\ncleanup');
    await moneyRollup.drain();
    for (const id of orderIds) {
      try {
        await db.$transaction(async (tx) => {
          for (const t of [
            'wallet_journal',
            'wallet_txn',
            'order_fees',
            'order_ledger',
            'order_phase_applied',
            'order_stock_moves',
            'order_contacts',
            'order_items',
          ]) {
            await tx
              .$executeRawUnsafe(`DELETE FROM \`${t}\` WHERE order_id = ?`, id)
              .catch(() => 0); // a table without this order's rows / column is fine
          }
          await tx.$executeRaw`DELETE FROM orders WHERE id = ${id}`;
        });
      } catch (e) {
        console.log(
          `  order ${id} cleanup failed: ${(e as Error).message.split('\n').pop()}`,
        );
      }
    }
    // Take the deleted orders back out of the /orders money cards (074).
    moneyRollup.touch(orderIds);
    await moneyRollup.drain();
    await cache.del(walletOverviewKey(merchant));

    check(
      `cleanup: balance exactly as before (${baseBalance.toFixed(2)})`,
      (await rollupOf()).equals(baseBalance),
    );
    const endJournal = await lastJournal();
    check(
      'cleanup: journal ends on the same line as before, at the live balance',
      endJournal?.id === baseJournal?.id &&
        D(endJournal?.balanceAfterBase).equals(baseBalance),
      [String(endJournal?.id), String(baseJournal?.id)],
    );
    for (const it of tplItems) {
      const s = await db.productSku.findUnique({
        where: { id: it.skuId },
        select: { stock: true },
      });
      check(
        `cleanup: SKU ${it.skuId} stock unchanged (${baseStock.get(String(it.skuId))})`,
        s?.stock === baseStock.get(String(it.skuId)),
        s?.stock,
      );
    }
    const snaps = await db.$queryRaw<{ n: bigint }[]>`
      SELECT COUNT(*) n FROM order_money_snap WHERE order_id IN (${Prisma.join(orderIds.length ? orderIds : [0n])})`;
    check(
      'cleanup: no test order left in the /orders money cards',
      Number(snaps[0].n) === 0,
      String(snaps[0].n),
    );
    const left = await db.order.count({ where: { id: { in: orderIds } } });
    check('cleanup: no test order left', left === 0, left);

    await app.close();
    console.log(failures ? `\n${failures} FAILED` : '\nall passed');
    process.exit(failures ? 1 : 0);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
