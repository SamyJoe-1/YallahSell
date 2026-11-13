/**
 * Release check for the 00670d2f..HEAD changes, through the real Nest services
 * against the real LOCAL database. Creates test orders, removes them at the end.
 *
 *   npx ts-node -r dotenv/config -r tsconfig-paths/register scripts/changes-e2e.ts
 *
 *   A  Final-price "Send to Review"  (HEAD only — absent from the old build)
 *   B  Cold order auto-call          (old build: order stays pending, 0 calls)
 *   C  Bulk transition + invalidateMany (same outcomes old vs new)
 *   D  Agent-team scope guard        (HEAD only)
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { Prisma } from '../src/prisma/catalog/generated';
import { OrderCreateService } from '../src/orders/order-create.service';
import { OrderItemsService } from '../src/orders/order-items.service';
import { OrderMutationsService } from '../src/orders/order-mutations.service';
import { OrderMoneyRollupService } from '../src/orders/order-money-rollup.service';
import { FinalPriceRequestsService } from '../src/orders/final-price-requests.service';
import * as guardMod from '../src/authz/agent-team';
import { InHouseMerchantsService } from '../src/settings/in-house-merchants.service';

const ACTOR = 95n;
let failures = 0;
function check(label: string, ok: boolean, detail: unknown = ''): void {
  if (!ok) failures += 1;
  console.log(
    `  ${ok ? 'ok  ' : 'FAIL'}  ${label}${!ok ? ` — ${typeof detail === 'string' ? detail : JSON.stringify(detail)}` : ''}`,
  );
}
/* eslint-disable @typescript-eslint/no-explicit-any */
async function rejects(p: Promise<unknown>): Promise<string | null> {
  try {
    await p;
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error'],
  });
  const db = app.get(CatalogPrismaService);
  const main = app.get(PrismaService);
  const create = app.get(OrderCreateService);
  const items = app.get(OrderItemsService);
  const mutations = app.get(OrderMutationsService);
  const rollup = app.get(OrderMoneyRollupService);
  (mutations as any).gates.active = async () => null; // no carrier
  let finalReq: any = null;
  try {
    finalReq = app.get(FinalPriceRequestsService);
  } catch (e) {
    finalReq = null; // old build
    console.log('  (final-price service not resolvable:', (e as Error).message.slice(0, 200), ')');
  }
  const created: bigint[] = [];

  const tpl = await db.order.findFirstOrThrow({
    where: { merchantId: 47n, status: 'delivered' },
    orderBy: { id: 'desc' },
  });
  const tplItems = await db.orderItem.findMany({ where: { orderId: tpl.id } });
  const mk = async (over: Record<string, unknown> = {}): Promise<bigint> => {
    const { id } = await create.create(
      {
        type: tpl.type,
        merchantId: String(tpl.merchantId),
        countryId: tpl.countryId,
        feeProfileId: tpl.feeProfileId ?? undefined,
        clientName: 'E2E-CHANGES client',
        phoneCode: tpl.clientPhoneCode || '+966',
        phone: `5${String(Date.now() + created.length).slice(-8)}`,
        cityId: tpl.clientCityId ? String(tpl.clientCityId) : undefined,
        address: 'Test street 1',
        ...over,
      } as never,
      ACTOR,
    );
    const oid = BigInt(id);
    created.push(oid);
    return oid;
  };
  const priced = async (): Promise<bigint> => {
    const oid = await mk();
    for (const it of tplItems) {
      await items.addItem(
        { orderId: oid, skuId: it.skuId, kind: it.kind as never, qty: it.qty },
        ACTOR,
      );
    }
    await (items as any).setPrimaryTotal(oid, '100.00', ACTOR);
    return oid;
  };
  const row = (id: bigint) => db.order.findUniqueOrThrow({ where: { id } });

  try {
    /* ─────────────── A  final price requests ─────────────── */
    console.log('\nA  Final-price request (Send to Review)');
    if (!finalReq) {
      console.log('  (feature absent in this build)');
    } else {
      const a = await priced();
      const before = await row(a);
      check('order starts with no final override', before.finalTotal === null, before.finalTotal);

      check('below primary refused', !!(await rejects(finalReq.request(a, '50.00', ACTOR))));
      check('negative refused', !!(await rejects(finalReq.request(a, '-1', ACTOR))));
      check('garbage refused', !!(await rejects(finalReq.request(a, 'abc', ACTOR))));
      check('same as current refused', !!(await rejects(finalReq.request(a, '100.00', ACTOR))));
      check('nothing written by refusals', (await db.orderFinalPriceRequest.count({ where: { orderId: a } })) === 0);

      await finalReq.request(a, '120.00', ACTOR);
      await finalReq.request(a, '130.00', ACTOR);
      const live = await db.orderFinalPriceRequest.findMany({ where: { orderId: a } });
      check('new request replaces old (1 live row, 130)', live.length === 1 && live[0].newTotal.toFixed(2) === '130.00' && live[0].status === 'pending', live);
      check('request alone does NOT touch the order', (await row(a)).finalTotal === null);

      // reject
      const rid = live[0].id;
      await finalReq.decide(rid, false, '  too high  ', 1n);
      const rej = await db.orderFinalPriceRequest.findUniqueOrThrow({ where: { id: rid } });
      check('reject stores trimmed reason', rej.status === 'rejected' && rej.rejectReason === 'too high', rej);
      check('reject leaves order untouched', (await row(a)).finalTotal === null);
      check('re-deciding a decided request refused', !!(await rejects(finalReq.decide(rid, true, null, 1n))));
      check('refused re-decide did not apply price', (await row(a)).finalTotal === null);

      // approve + equality with a direct edit
      await finalReq.request(a, '140.00', ACTOR);
      check('rejected row replaced by new request', (await db.orderFinalPriceRequest.count({ where: { orderId: a } })) === 1);
      const pend = await db.orderFinalPriceRequest.findFirstOrThrow({ where: { orderId: a, status: 'pending' } });
      await finalReq.decide(pend.id, true, null, 1n);
      const viaReq = await row(a);
      check('approve applies final_total=140', viaReq.finalTotal?.toFixed(2) === '140.00', viaReq.finalTotal);
      const direct = await priced();
      await items.setFinalTotal(direct, '140.00', 1n);
      const viaDirect = await row(direct);
      const same = ['finalTotal', 'grandTotal', 'primaryTotal', 'liftTotal', 'upsellTotal', 'crosssellTotal'].every(
        (k) => String((viaReq as any)[k]) === String((viaDirect as any)[k]),
      );
      check('approved request == direct edit (same money fields)', same, { viaReq: [viaReq.finalTotal, viaReq.grandTotal], viaDirect: [viaDirect.finalTotal, viaDirect.grandTotal] });

      // race: two supervisors decide at once
      const r2 = await priced();
      await finalReq.request(r2, '150.00', ACTOR);
      const p2 = await db.orderFinalPriceRequest.findFirstOrThrow({ where: { orderId: r2 } });
      const res = await Promise.all([
        rejects(finalReq.decide(p2.id, true, null, 1n)),
        rejects(finalReq.decide(p2.id, true, null, 2n)),
      ]);
      check('double approve: exactly one winner', res.filter((x) => x === null).length === 1, res);

      // race: same agent files two requests at once
      const r3 = await priced();
      await Promise.all([finalReq.request(r3, '111.00', ACTOR), finalReq.request(r3, '112.00', ACTOR)].map((p) => p.catch(() => 0)));
      const live3 = await db.orderFinalPriceRequest.count({ where: { orderId: r3, status: 'pending' } });
      check('two parallel requests leave exactly ONE pending row', live3 === 1, `pending rows = ${live3}`);

      // stale approval: order closed between request and decision
      const r4 = await priced();
      await finalReq.request(r4, '160.00', ACTOR);
      await db.order.update({ where: { id: r4 }, data: { closedAt: new Date() } });
      const p4 = await db.orderFinalPriceRequest.findFirstOrThrow({ where: { orderId: r4 } });
      check('approve on a closed order refused', !!(await rejects(finalReq.decide(p4.id, true, null, 1n))));
      const p4b = await db.orderFinalPriceRequest.findUniqueOrThrow({ where: { id: p4.id } });
      check('failed approve rolled back (request still pending)', p4b.status === 'pending', p4b.status);
      check('closed order price unchanged', (await row(r4)).finalTotal === null);
    }

    /* ─────────────── B  cold order auto call ─────────────── */
    console.log('\nB  Cold order auto-call');
    const inHouse = app.get(InHouseMerchantsService);
    const realIncludes = inHouse.includes.bind(inHouse);
    (inHouse as any).includes = async () => true;
    const ct = await db.order.findFirst({ where: { type: { in: ['call_center', 'full_operation', 'drop_shipping'] as never }, status: 'delivered', deletedAt: null }, orderBy: { id: 'desc' } });
    const coldOver: Record<string, unknown> = ct
      ? { type: ct.type, merchantId: String(ct.merchantId), countryId: ct.countryId, feeProfileId: ct.feeProfileId ?? undefined, dropProfileId: (ct as any).dropProfileId ?? undefined, cityId: ct.clientCityId ? String(ct.clientCityId) : undefined, phoneCode: ct.clientPhoneCode || '+966' }
      : {};
    const coldType = (coldOver.type as string) ?? tpl.type;
    const cold = await mk(coldOver);
    const c = await row(cold);
    const calls = await db.orderContact.findMany({ where: { orderId: cold } });
    console.log(`  (type=${coldType} status=${c.status} calls=${calls.length})`);
    check('cold order has exactly 1 call', calls.length === 1, calls.length);
    check('call is phone/answered under creator', calls[0]?.channel === 'phone' && calls[0]?.result === 'answered' && calls[0]?.agentId === ACTOR, calls[0]);
    check('order moved pending → processing', c.status === 'processing', c.status);
    (inHouse as any).includes = async () => false;
    const warm = await mk(coldOver);
    check('non-cold order: no call, stays pending (unchanged behaviour)', (await db.orderContact.count({ where: { orderId: warm } })) === 0 && (await row(warm)).status === 'pending');
    (inHouse as any).includes = realIncludes;

    /* ─────────────── C  bulk transition ─────────────── */
    console.log('\nC  Bulk transition');
    const ids: bigint[] = [];
    for (let i = 0; i < 5; i++) ids.push(await mk());
    const t0 = Date.now();
    const reason = (await db.$queryRawUnsafe<any[]>('SELECT id FROM reasons LIMIT 1').catch(() => []))[0]?.id ?? 1;
    const out = await mutations.bulkTransition(ids, 'cancelled' as never, ACTOR, Number(reason), null);
    console.log(`  (${Date.now() - t0}ms) moved=${out.moved} skipped=${out.skipped} failed=${out.failed}`);
    check('all 5 moved, none failed', out.moved === 5 && out.failed === 0, out);
    const sts = (await db.order.findMany({ where: { id: { in: ids } }, select: { status: true } })).map((x) => x.status);
    check('all 5 now cancelled in DB', sts.every((s) => s === 'cancelled'), sts);
    const again = await mutations.bulkTransition(ids, 'cancelled' as never, ACTOR, Number(reason), null);
    check('repeat bulk is a no-op (no failures)', again.failed === 0 && again.moved === 0, again);
    const empty = await mutations.bulkTransition([], 'cancelled' as never, ACTOR, null, null);
    check('empty bulk is safe', empty.moved === 0 && empty.failed === 0, empty);

    /* ─────────────── D  agent-team guard ─────────────── */
    console.log('\nD  Agent-team scope');
    let guard: any = null;
    try {
      guard = guardMod;
    } catch (e) {
      console.log('  guard import failed:', (e as Error).message.slice(0, 200));
      guard = null;
    }
    if (!guard) console.log('  (absent in this build)');
    else {
      const users: any[] = await (main as any).user.findMany({
        where: { deletedAt: null },
        select: { id: true, roles: { select: { role: { select: { key: true } } } } },
        take: 400,
      });
      let bad = 0, inTeam = 0, out = 0;
      const keys = ['supervisor', 'agent', 'super-agent'];
      for (const u of users) {
        const rk: string[] = u.roles.map((r: any) => r.role.key);
        const expected = rk.length > 0 && rk.every((k) => keys.includes(k));
        const got = await guard.isAgentTeamMember(main, u.id);
        if (got !== expected) bad++;
        got ? inTeam++ : out++;
      }
      check(`guard agrees with role sets for ${users.length} users (in=${inTeam}, out=${out})`, bad === 0, `mismatches=${bad}`);
    }
  } catch (e) {
    failures += 1;
    console.log(`  FAIL  crashed: ${(e as Error).stack ?? e}`);
  } finally {
    console.log('\ncleanup');
    await rollup.drain();
    for (const id of created) {
      try {
        await db.$transaction(async (tx) => {
          for (const t of ['order_final_price_requests', 'wallet_journal', 'wallet_txn', 'order_fees', 'order_ledger', 'order_phase_applied', 'order_stock_moves', 'order_contacts', 'order_items']) {
            await tx.$executeRawUnsafe(`DELETE FROM \`${t}\` WHERE order_id = ?`, id).catch(() => 0);
          }
          await tx.$executeRaw`DELETE FROM orders WHERE id = ${id}`;
        });
      } catch (e) {
        console.log(`  could not delete #${id}: ${(e as Error).message.slice(0, 120)}`);
      }
    }
    const left = await db.order.count({ where: { id: { in: created } } });
    check('no test order left', left === 0, left);
    await app.close();
  }
  console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED');
  process.exit(failures ? 1 : 0);
}
void main();
