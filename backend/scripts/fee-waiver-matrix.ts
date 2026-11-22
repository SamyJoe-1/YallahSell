/**
 * Fee-waiver FULL MATRIX: every order door x every waiver state, then delivery +
 * settlement, then the wallet and the reports.
 *
 *   doors  : single create form | bulk import | integration intake (Shopify webhook)
 *   states : A waiver OFF (no row) | A2 exhausted (row 0 left) | B free still IN |
 *            C free runs OUT mid-batch
 *
 * One transaction, ROLLED BACK. Redis is bypassed (cache methods are stubbed to
 * run the loader) so nothing real is read from or written to the cache, and every
 * model delegate is redirected to the transaction so the wallet / reports services
 * read the uncommitted rows.
 *
 *   npx ts-node -r tsconfig-paths/register scripts/fee-waiver-matrix.ts
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import { CacheService } from '../src/cache/cache.service';
import { Prisma } from '../src/prisma/catalog/generated';
import { OrderCreateService } from '../src/orders/order-create.service';
import { OrderImportService } from '../src/orders/order-import.service';
import { OrderIngestService } from '../src/orders/order-ingest.service';
import { OrderMutationsService } from '../src/orders/order-mutations.service';
import { WalletService } from '../src/wallet/wallet.service';
import { ReportsService } from '../src/reports/reports.service';
import { rollUp } from '../src/orders/order-money';

type Tx = Prisma.TransactionClient;
const D = (v: string | number): Prisma.Decimal => new Prisma.Decimal(v);
const ROLLBACK = new Error('rollback');
let fails = 0;
let checks = 0;
const check = (label: string, ok: boolean, detail = ''): void => {
  checks++;
  if (!ok) fails++;
  console.log(`   ${ok ? 'ok  ' : 'FAIL'}  ${label}${detail ? `  [${detail}]` : ''}`);
};

const MERCHANT = 196n; // owner of the active Shopify integration 2091115
const INTEGRATION = '2091115';
const COUNTRY = 1;
const SKU = 'SA-17-PR-80';
const COD = '100.00';

let phoneSeq = Math.floor(Math.random() * 1e6);
const nat = (): string => `5${String(10_000_000 + ((phoneSeq += 7919) % 89_999_999)).slice(0, 8)}`; // 9 digits, KSA mobile

(async () => {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const db = app.get(CatalogPrismaService);
  const cache = app.get(CacheService);
  const creates = app.get(OrderCreateService);
  const importer = app.get(OrderImportService);
  const ingest = app.get(OrderIngestService);
  const mutations = app.get(OrderMutationsService);
  const wallet = app.get(WalletService);
  const reports = app.get(ReportsService);
  for (const svc of [creates, importer, ingest, mutations]) {
    (svc as unknown as { activity: unknown }).activity = { record: () => undefined };
  }
  (mutations as unknown as { invalidate: unknown }).invalidate = async () => undefined;
  (mutations as unknown as { invalidateMany: unknown }).invalidateMany = async () => undefined;

  const realTx = db.$transaction.bind(db);
  const dbAny = db as unknown as Record<string, unknown>;
  const cacheAny = cache as unknown as Record<string, unknown>;
  const savedCache: Record<string, unknown> = {};

  try {
    await realTx(
      async (tx: Tx) => {
        // ── redirect every model + raw call to the transaction ──────────────────
        for (const k of Object.keys(tx)) {
          const v = (tx as unknown as Record<string, unknown>)[k];
          if (v && typeof v === 'object' && typeof (v as { findMany?: unknown }).findMany === 'function') {
            Object.defineProperty(db, k, { value: v, configurable: true });
          }
        }
        for (const k of ['$queryRaw', '$executeRaw', '$queryRawUnsafe', '$executeRawUnsafe']) {
          Object.defineProperty(db, k, { value: (tx as unknown as Record<string, (...a: unknown[]) => unknown>)[k].bind(tx), configurable: true });
        }
        dbAny.$transaction = async (fn: (t: Tx) => Promise<unknown>) => fn(tx);
        // ── bypass Redis completely ─────────────────────────────────────────────
        const stub: Record<string, unknown> = {
          getOrLoad: async (_k: string, _t: number, loader: () => Promise<unknown>) => loader(),
          get: async () => null,
          set: async () => undefined,
          setNx: async () => true,
          getDel: async () => null,
          del: async () => undefined,
          bumpVersion: async () => undefined,
          version: async () => 1,
          mgetStrings: async (keys: string[]) => keys.map(() => null),
          msetEx: async () => undefined,
          hincrBatch: async () => undefined,
          incrWindow: async () => 1,
          hgetall: async () => null,
        };
        for (const [k, v] of Object.entries(stub)) {
          savedCache[k] = cacheAny[k];
          cacheAny[k] = v;
        }

        const reasonRow = (await tx.$queryRaw<Array<{ id: number }>>`SELECT id FROM reasons LIMIT 1`)[0];
        const skuRow = await tx.productSku.findFirstOrThrow({
          where: { skuList: { code: SKU }, saleType: 'dropshipping', countryId: COUNTRY, merchantKey: 0, deletedAt: null },
          select: { id: true, productId: true, traderPrice: true },
        });
        const setRow = async (enabled: number, left: number | null): Promise<void> => {
          await tx.$executeRaw`DELETE FROM user_fee_waiver WHERE user_id = ${MERCHANT}`;
          if (left !== null) {
            await tx.$executeRaw`INSERT INTO user_fee_waiver (user_id, enabled, free_left, granted) VALUES (${MERCHANT}, ${enabled}, ${left}, ${left})`;
          }
        };
        const rowNow = async (): Promise<string> => {
          const r = (await tx.$queryRaw<Array<{ enabled: bigint; free_left: bigint }>>`SELECT enabled, free_left FROM user_fee_waiver WHERE user_id = ${MERCHANT}`)[0];
          return r ? `${r.enabled}/${r.free_left}` : 'none';
        };

        // ── the three doors ────────────────────────────────────────────────────
        const door = {
          create: async (): Promise<bigint> => {
            const r = await creates.create(
              { type: 'drop_shipping', merchantId: MERCHANT, countryId: COUNTRY, clientName: 'MATRIX create', phoneCode: '966', phone: nat() },
              1n,
            );
            return BigInt(r.id);
          },
          import: async (n: number): Promise<bigint[]> => {
            const groups = Array.from({ length: n }, (_v, i) => {
              const m = `0${nat()}`;
              return { key: `p:${m}:${i}`, rows: [{ row: i + 1, product: SKU, name: `MATRIX import ${i}`, mobile: m, address: 'Riyadh test street', quantity: '1', codAmount: COD }] };
            });
            const res = await importer.importChunk({ type: 'drop_shipping', countryId: COUNTRY, merchantId: MERCHANT, feeProfileId: null }, groups, [], 1n);
            const bad = res.outcomes.filter((o) => !o.ok);
            if (bad.length) throw new Error(`import skipped: ${bad.map((b) => `${b.reason}:${b.message}`).join('; ')}`);
            return res.outcomes.map((o) => BigInt(o.orderId as string));
          },
          ingest: async (): Promise<bigint> => {
            const payload = {
              id: 9_000_000 + Math.floor(Math.random() * 999_999),
              order_number: 9_000_000 + Math.floor(Math.random() * 999_999),
              total_price: COD,
              customer: { first_name: 'MATRIX' },
              shipping_address: { first_name: 'MATRIX', last_name: 'ingest', phone: `+966${nat()}`, city: 'Riyadh', address1: 'Test street' },
              line_items: [{ sku: SKU, quantity: 1, price: COD }],
            };
            const raw = JSON.stringify(payload);
            const job = await tx.integrationIntakeJob.create({ data: { integrationId: INTEGRATION, source: 'shopify', eventId: `matrix-${payload.id}`, rawPayload: raw, headersJson: {} } });
            const r = await ingest.run({ id: job.id, integrationId: INTEGRATION, source: 'shopify', rawPayload: raw, headersJson: {} });
            return BigInt(r.orderId);
          },
        };

        // ── helpers: flags, settlement, per-order checks ───────────────────────
        const flagsOf = async (ids: bigint[]): Promise<string> => {
          const rows = await tx.order.findMany({ where: { id: { in: ids } }, select: { id: true, feeFree: true }, orderBy: { id: 'asc' } });
          return rows.map((r) => (r.feeFree ? 'F' : 'P')).join('');
        };
        const settle = async (ids: bigint[]): Promise<void> => {
          for (const id of ids) {
            const o = await tx.order.findUniqueOrThrow({ where: { id }, select: { primaryTotal: true } });
            const has = await tx.orderItem.count({ where: { orderId: id } });
            if (!has) {
              await tx.orderItem.create({
                data: { orderId: id, merchantKey: 0n, skuId: skuRow.id, productId: skuRow.productId, kind: 'primary', qty: 1, unitCost: skuRow.traderPrice as Prisma.Decimal, unitPrice: null, lineTotal: D(0) },
              });
            }
            const lines = await tx.orderItem.findMany({ where: { orderId: id }, select: { kind: true, qty: true, unitCost: true, unitPrice: true } });
            const primaryTotal = o.primaryTotal.isZero() ? D(COD) : o.primaryTotal;
            const t = rollUp(lines as never, primaryTotal);
            await tx.order.update({
              where: { id },
              data: {
                status: 'dip', payment: 'unpaid', financeSettledAt: null, feesTotal: null,
                primaryTotal, finalTotal: primaryTotal, grandTotal: primaryTotal.add(t.liftTotal),
                primaryCostTotal: t.primaryCostTotal, liftTotal: t.liftTotal, liftCostTotal: t.liftCostTotal, freeGiftCost: t.freeGiftCost,
                deliveryFee: D(0), rtoFee: D(0), callcenterFee: D(0),
              },
            });
            await mutations.transition(id, 'delivered', 1n);
          }
          await mutations.bulkMarkPaid(ids, 1n);
        };
        const verifyOrders = async (state: string, ids: bigint[]): Promise<{ free: number; paid: number; cod: Prisma.Decimal; commission: Prisma.Decimal; fees: Prisma.Decimal }> => {
          let free = 0, paid = 0;
          let cod = D(0), commission = D(0), fees = D(0);
          for (const id of ids) {
            const o = await tx.order.findUniqueOrThrow({ where: { id } });
            const wt = await tx.walletTxn.findFirst({ where: { orderId: id, epoch: o.epoch, kind: 'order', status: 'approved', userId: MERCHANT } });
            const of = await tx.orderFee.count({ where: { orderId: id, epoch: o.epoch } });
            const lf = await tx.orderLedger.count({ where: { orderId: id, epoch: o.epoch, account: 'fees' } });
            const legs = o.deliveryFee.add(o.callcenterFee).add(o.rtoFee);
            const expected = o.primaryTotal.sub(o.primaryCostTotal).sub(legs);
            const tag = `[${state}] order ${id} ${o.feeFree ? 'FREE' : 'PAID'}`;
            check(`${tag}: settled + wallet txn exists`, !!wt && o.status === 'delivered' && o.payment === 'paid', `status=${o.status} payment=${o.payment}`);
            check(`${tag}: commission = COD - cost - fees`, !!wt && (wt.grossSrc ?? D(0)).equals(expected), `${wt?.grossSrc} vs ${expected}`);
            if (o.feeFree) {
              free++;
              check(`${tag}: ZERO fees (legs ${legs}, order_fees ${of}, ledger fee rows ${lf})`, legs.isZero() && of === 0 && lf === 0);
            } else {
              paid++;
              check(`${tag}: fees charged (delivery+call-center legs ${legs}, carried inside the merchant net)`, legs.gt(0), `legs=${legs}`);
              fees = fees.add(legs);
            }
            cod = cod.add(o.primaryTotal);
            commission = commission.add(wt?.grossSrc ?? D(0));
          }
          return { free, paid, cod, commission, fees };
        };

        const viewer = { id: MERCHANT, canViewAll: false };
        const win = { from: new Date(Date.now() - 86_400_000).toISOString().slice(0, 10), to: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10) };
        const snapshot = async (): Promise<{ count: number; cod: Prisma.Decimal; fees: Prisma.Decimal; commission: Prisma.Decimal; rOrders: number; rDelivered: number; rRevenue: Prisma.Decimal; rMargin: Prisma.Decimal }> => {
          const tot = await wallet.totals(viewer, {} as never);
          const sar = tot.find((t) => t.currencyCode === tot[0]?.currencyCode) ?? { count: 0, cod: '0', fees: '0', commission: '0' };
          const rep = await reports.report({ ...win, dateField: 'CREATION', merchantId: MERCHANT.toString() } as never);
          return {
            count: tot.reduce((s, t) => s + t.count, 0),
            cod: tot.reduce((s, t) => s.add(D(t.cod)), D(0)),
            fees: tot.reduce((s, t) => s.add(D(t.fees)), D(0)),
            commission: tot.reduce((s, t) => s.add(D(t.commission)), D(0)),
            rOrders: rep.summary.orders,
            rDelivered: rep.summary.delivered,
            rRevenue: D(rep.summary.revenue),
            rMargin: D(rep.summary.marginProfit),
          } as never;
          void sar;
        };

        const runState = async (
          name: string,
          setup: () => Promise<void>,
          plan: Array<{ door: 'create' | 'import' | 'ingest'; n?: number; expect: string }>,
          rowAfter: string,
        ): Promise<{ delta: Awaited<ReturnType<typeof snapshot>>; v: Awaited<ReturnType<typeof verifyOrders>> }> => {
          console.log(`\n=== STATE ${name} ===`);
          await setup();
          console.log(`   waiver row before: ${await rowNow()}`);
          const before = await snapshot();
          const all: bigint[] = [];
          for (const step of plan) {
            let ids: bigint[];
            if (step.door === 'create') ids = [await door.create()];
            else if (step.door === 'ingest') ids = [await door.ingest()];
            else ids = await door.import(step.n ?? 1);
            const flags = await flagsOf(ids);
            check(`${step.door}${step.n ? ' x' + step.n : ''}: flags ${flags}`, flags.length === ids.length && (step.door === 'import' ? [...flags].sort().join('') === [...step.expect].sort().join('') : flags === step.expect), `expected ${step.expect}`);
            all.push(...ids);
          }
          check(`waiver row after creation = ${rowAfter}`, (await rowNow()) === rowAfter, await rowNow());
          await settle(all);
          const v = await verifyOrders(name, all);
          const after = await snapshot();
          const d = {
            count: after.count - before.count,
            cod: after.cod.sub(before.cod),
            fees: after.fees.sub(before.fees),
            commission: after.commission.sub(before.commission),
            rOrders: after.rOrders - before.rOrders,
            rDelivered: after.rDelivered - before.rDelivered,
            rRevenue: after.rRevenue.sub(before.rRevenue),
            rMargin: after.rMargin.sub(before.rMargin),
          };
          console.log(`   wallet delta  : ${d.count} txns, COD ${d.cod}, fees(+cost) ${d.fees}, commission ${d.commission}`);
          console.log(`   reports delta : orders ${d.rOrders}, delivered ${d.rDelivered}, revenue ${d.rRevenue}, margin ${d.rMargin}`);
          check(`wallet: ${all.length} new txns`, d.count === all.length, String(d.count));
          check('wallet: COD delta = sum of order COD', d.cod.equals(v.cod), `${d.cod} vs ${v.cod}`);
          check('wallet: COD - fees = commission (the wallet invariant)', d.cod.sub(d.fees).equals(d.commission), `${d.cod} - ${d.fees} vs ${d.commission}`);
          check('wallet: commission delta = sum of per-order commissions', d.commission.equals(v.commission), `${d.commission} vs ${v.commission}`);
          check('reports: new orders and delivered counted', d.rOrders === all.length && d.rDelivered === all.length, `${d.rOrders}/${d.rDelivered}`);
          check('reports: merchant margin delta = wallet commission delta', d.rMargin.equals(d.commission), `${d.rMargin} vs ${d.commission}`);
          check('reports: revenue delta = sum of COD', d.rRevenue.equals(v.cod), `${d.rRevenue} vs ${v.cod}`);
          // wallet drawer for one free and one paid order of this state
          for (const id of all) {
            const o = await tx.order.findUniqueOrThrow({ where: { id }, select: { feeFree: true, epoch: true } });
            const wt = await tx.walletTxn.findFirst({ where: { orderId: id, epoch: o.epoch, kind: 'order', userId: MERCHANT } });
            if (!wt) continue;
            const det = (await wallet.detail(viewer, wt.id.toString())) as { breakdown?: { deliveryFee: string; callcenterFee: string; feesTotal: string } } | null;
            const b = det?.breakdown;
            if (b) {
              const legs = D(b.deliveryFee).add(D(b.feesTotal));
              check(`wallet drawer order ${id} (${o.feeFree ? 'FREE' : 'PAID'}) shows ${o.feeFree ? 'no' : 'the'} fees`, o.feeFree ? legs.isZero() : legs.gt(0), `delivery ${b.deliveryFee} fees ${b.feesTotal}`);
            }
            break;
          }
          return { delta: d, v };
        };

        // ── STATE A: waiver OFF (no row at all) — every door ────────────────────
        const A = await runState('A: waiver OFF', () => setRow(0, null), [
          { door: 'create', expect: 'P' }, { door: 'create', expect: 'P' },
          { door: 'import', n: 3, expect: 'PPP' },
          { door: 'ingest', expect: 'P' }, { door: 'ingest', expect: 'P' },
        ], 'none');

        // ── STATE A2: exhausted / disabled row ──────────────────────────────────
        await runState('A2: waiver EXHAUSTED (row 0/0)', () => setRow(0, 0), [
          { door: 'create', expect: 'P' }, { door: 'import', n: 2, expect: 'PP' }, { door: 'ingest', expect: 'P' },
        ], '0/0');

        // ── STATE B: free still IN, plenty left ─────────────────────────────────
        const B = await runState('B: free still IN (100 left)', () => setRow(1, 100), [
          { door: 'create', expect: 'F' }, { door: 'create', expect: 'F' },
          { door: 'import', n: 3, expect: 'FFF' },
          { door: 'ingest', expect: 'F' }, { door: 'ingest', expect: 'F' },
        ], '1/93');

        // ── STATE C: free runs OUT in the middle of a batch ────────────────────
        await runState('C: free runs OUT mid-batch (4 left)', () => setRow(1, 4), [
          { door: 'create', expect: 'F' },
          { door: 'import', n: 4, expect: 'FFFP' }, // 3 slots left: 3 free, 1 paid, grant hits 0
          { door: 'ingest', expect: 'P' },
          { door: 'create', expect: 'P' },
        ], '0/0');

        // ── STATE D: FEE-PROFILE orders (full operation) via the create form, 3 states ──
        console.log('\n=== STATE D: fee-profile order (call-center / logistic / full operation), 3 waiver states ===');
        const ptpl = await tx.order.findFirst({
          where: { feeProfileId: { not: null }, type: { not: 'drop_shipping' }, deletedAt: null, items: { some: { kind: 'primary' } } },
          orderBy: { id: 'desc' },
          include: { items: { where: { kind: 'primary' }, take: 1 } },
        });
        if (!ptpl) {
          console.log('   (no fee-profile order locally - skipped)');
        } else {
          const pm = ptpl.merchantId;
          await tx.profileFee.update({
            where: { id: ptpl.feeProfileId as number },
            data: {
              details: {
                call_center: { 'order.handling': '5.00', 'order.confirmed': '12.00', 'contact.call': '1.50' },
                logistic: { 'order.fulfilled': '6.00', 'order.delivered': '8.00', 'order.returned': '4.00', 'order.rto_unpacking': '2.00' },
              } as Prisma.InputJsonValue,
            },
          });
          const setRowFor = async (enabled: number, left: number | null): Promise<void> => {
            await tx.$executeRaw`DELETE FROM user_fee_waiver WHERE user_id = ${pm}`;
            if (left !== null) await tx.$executeRaw`INSERT INTO user_fee_waiver (user_id, enabled, free_left, granted) VALUES (${pm}, ${enabled}, ${left}, ${left})`;
          };
          const sk = ptpl.items[0];
          const dState = async (label: string, setup: () => Promise<void>, expect: string): Promise<void> => {
            await setup();
            const ids: bigint[] = [];
            for (let i = 0; i < expect.length; i++) {
              const r = await creates.create(
                { type: ptpl.type, merchantId: pm, countryId: ptpl.countryId, feeProfileId: ptpl.feeProfileId, clientName: 'MATRIX profile', phoneCode: ptpl.clientPhoneCode || '966', phone: nat() },
                1n,
              );
              ids.push(BigInt(r.id));
            }
            const flags = await flagsOf(ids);
            check(`[D ${label}] create x${expect.length}: flags ${flags}`, flags === expect, `expected ${expect}`);
            for (const id of ids) {
              await tx.orderItem.create({ data: { orderId: id, merchantKey: sk.merchantKey, skuId: sk.skuId, productId: sk.productId, kind: 'primary', qty: 1, unitCost: sk.unitCost, unitPrice: null, lineTotal: D(0) } });
              const lines = await tx.orderItem.findMany({ where: { orderId: id }, select: { kind: true, qty: true, unitCost: true, unitPrice: true } });
              const t = rollUp(lines as never, D(COD));
              await tx.order.update({ where: { id }, data: { status: 'dip', payment: 'unpaid', primaryTotal: D(COD), finalTotal: D(COD), grandTotal: D(COD).add(t.liftTotal), primaryCostTotal: t.primaryCostTotal, liftTotal: t.liftTotal, liftCostTotal: t.liftCostTotal, freeGiftCost: t.freeGiftCost } });
              await mutations.transition(id, 'delivered', 1n);
              await mutations.bulkMarkPaid([id], 1n);
              const o = await tx.order.findUniqueOrThrow({ where: { id } });
              const of = await tx.orderFee.findMany({ where: { orderId: id, epoch: o.epoch } });
              const lf = await tx.orderLedger.count({ where: { orderId: id, epoch: o.epoch, account: 'fees' } });
              const tag = `[D ${label}] order ${id} ${o.feeFree ? 'FREE' : 'PAID'} (${o.type})`;
              if (o.feeFree) check(`${tag}: ZERO fees (order_fees ${of.length}, ledger fee rows ${lf})`, of.length === 0 && lf === 0);
              else check(`${tag}: fees charged AND posted to the ledger (order_fees ${of.length} = ${of.reduce((x, f) => x.add(f.amount), D(0))}, ledger fee rows ${lf})`, of.length > 0 && lf === 2);
              if (!o.feeFree && of.length > 0) check(`${tag}: fees total on the order = sum of fee rows`, (o.feesTotal ?? D(0)).equals(of.reduce((x, f) => x.add(f.amount), D(0))), `feesTotal ${o.feesTotal}`);
            }
            console.log(`   waiver row after: ${(await tx.$queryRaw<Array<{ enabled: bigint; free_left: bigint }>>`SELECT enabled, free_left FROM user_fee_waiver WHERE user_id = ${pm}`).map((r) => r.enabled + '/' + r.free_left).join('') || 'none'}`);
          };
          await dState('OFF', () => setRowFor(0, null), 'PP');
          await dState('IN', () => setRowFor(1, 10), 'FF');
          await dState('OUT mid-batch', () => setRowFor(1, 2), 'FFPP');
        }

        // ── the finance view must differ between A (paid) and B (free), same orders ─
        console.log('\n=== CROSS-CHECK (same 7 orders, paid vs free) ===');
        check('A and B had the same number of orders and COD', A.v.paid + A.v.free === B.v.paid + B.v.free && A.v.cod.equals(B.v.cod));
        check('free state paid MORE commission than paid state by exactly the fees', B.v.commission.sub(A.v.commission).equals(A.v.fees), `${B.v.commission} - ${A.v.commission} vs ${A.v.fees}`);
        check('reports: merchant margin is HIGHER in the free state by exactly the fees', B.delta.rMargin.sub(A.delta.rMargin).equals(A.v.fees), `${B.delta.rMargin} - ${A.delta.rMargin} vs ${A.v.fees}`);

        throw ROLLBACK;
      },
      { timeout: 900_000 },
    );
  } catch (e) {
    if (e !== ROLLBACK) throw e;
  } finally {
    for (const [k, v] of Object.entries(savedCache)) cacheAny[k] = v;
  }
  console.log(`\n${checks} checks, ${fails} failure(s)`);
  await app.close();
  process.exit(fails ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
