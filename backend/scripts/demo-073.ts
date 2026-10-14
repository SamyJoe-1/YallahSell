/**
 * 073 DEMO — a realistic, KEPT dataset + a full functional test over it.
 *
 *   npx ts-node -r tsconfig-paths/register scripts/demo-073.ts           seed + test (keeps data)
 *   npx ts-node -r tsconfig-paths/register scripts/demo-073.ts --purge   remove every DEMO073 row
 *
 * Builds, through the real Nest services (only QS's network is faked):
 *   • 8 live local merchants as owners
 *   • 5 products (all approved): shared by drop-shipping + several merchants,
 *     shared by merchants only, single-merchant, drop-shipping only
 *   • 40 orders over all 4 order types and their fee profiles, walked to a mix
 *     of statuses (pending … delivered, returned, cancelled)
 *   • a QS sync (pooled + single owner) and allocations
 *
 * Then proves, for EVERY demo SKU and owner row, against the ledger itself:
 *   row stock  = seeded + Σ order_stock_moves + Σ allocations
 *   total      = seeded + Σ order moves on its rows + Σ total changes
 *   unallocated = total − Σ live rows   (only sync/total-edit/allocation move it)
 * plus order states, stock flags, the GraphQL-facing reads, and that nothing
 * outside the demo moved.
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { CatalogPrismaService } from '../src/prisma/catalog-prisma.service';
import { AdminProductService } from '../src/admin/admin.product.service';
import { OrderCreateService } from '../src/orders/order-create.service';
import { OrderItemsService } from '../src/orders/order-items.service';
import { OrderMutationsService } from '../src/orders/order-mutations.service';
import { QsStockSyncService } from '../src/qs-integration/qs-stock-sync.service';
import { QsAccountRouter } from '../src/qs-integration/qs-account-router.service';
import { QsDispatchService } from '../src/qs-integration/qs-dispatch.service';
import { StockReportService } from '../src/stock-report/stock-report.service';
import { CacheService } from '../src/cache/cache.service';
import { walletOverviewKey } from '../src/wallet/wallet.cache';
import { randomUUID } from 'node:crypto';
import { Prisma } from '../src/prisma/catalog/generated';

const ACTOR = 95n;
const COUNTRY = 1;
const TAG = 'DEMO073';
const PROFILE = { logistic: 90002, call_center: 90003, full_operation: 90004 } as const;

let passes = 0;
let failures = 0;
const json = (v: unknown) => JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? x.toString() : x));
function check(label: string, ok: boolean, detail?: unknown): void {
  if (ok) passes++;
  else failures++;
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok || detail === undefined ? '' : ' ' + json(detail)}`);
}

type OrderType = 'drop_shipping' | 'logistic' | 'call_center' | 'full_operation';
type Plan = { type: OrderType; merchant: number; lines: Array<[string, string, number]>; walk: string[] };

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const db = app.get(CatalogPrismaService);
  const cache = app.get(CacheService);
  try {
    if (process.argv.includes('--purge')) {
      await purge(db, cache);
      return;
    }
    await purge(db, cache, true);
    await run(app, db);
  } finally {
    await app.close();
  }
  console.log(`\n${passes} passed, ${failures} failed`);
  process.exit(failures ? 1 : 0);
}

async function run(app: Awaited<ReturnType<typeof NestFactory.createApplicationContext>>, db: CatalogPrismaService): Promise<void> {
  const products = app.get(AdminProductService);
  const orderCreate = app.get(OrderCreateService);
  const orderItems = app.get(OrderItemsService);
  const mutations = app.get(OrderMutationsService);
  const qsSync = app.get(QsStockSyncService);
  const router = app.get(QsAccountRouter);
  const dispatch = app.get(QsDispatchService);
  const report = app.get(StockReportService);

  const outside = async (): Promise<string> => {
    const [r] = await db.$queryRaw<{ n: bigint; t: bigint; s: bigint }[]>`
      SELECT COUNT(*) n, COALESCE(SUM(l.stock),0) t,
             (SELECT COALESCE(SUM(s.stock),0) FROM product_skus s JOIN sku_list x ON x.id = s.sku_list_id WHERE x.code NOT LIKE ${TAG + '%'}) s
        FROM sku_list l WHERE l.code NOT LIKE ${TAG + '%'}`;
    return `${r.n}|${r.t}|${r.s}`;
  };
  const baseline = await outside();

  const merchants = (
    await db.$queryRaw<{ id: bigint; username: string }[]>`
      SELECT u.id, u.username FROM users u JOIN roles r ON r.id = u.role_id
       WHERE r.\`key\` = 'merchant' AND u.deleted_at IS NULL AND u.active = 1 ORDER BY u.id LIMIT 8`
  ).map((m) => ({ id: m.id.toString(), name: m.username }));
  if (merchants.length < 8) throw new Error('need 8 live merchants');
  const M = merchants.map((m) => m.id);
  const categoryId = (await db.category.findFirstOrThrow({ where: { deletedAt: null }, select: { id: true } })).id;
  const cityId = (await db.city.findFirstOrThrow({ where: { countryId: COUNTRY }, select: { id: true } })).id;
  const cancelReasonId = (await db.reason.findFirstOrThrow({ where: { type: 0, active: true, deletedAt: null }, select: { id: true } })).id;

  // ── 1. Products ──────────────────────────────────────────────────────────
  console.log('\n1. products — shared, merchants-only, single-merchant, drop-shipping-only');
  const color = JSON.stringify([{ key: 'color', type: 'chip', label: { en: 'Color', ar: 'اللون' },
    values: [{ v: 'black', label: { en: 'Black', ar: 'أسود' } }, { v: 'silver', label: { en: 'Silver', ar: 'فضي' } }] }]);
  const row = (code: string, stock: number, merchant?: string, variety = '') => ({
    code, saleType: merchant ? 'wholesale' : 'dropshipping', merchantId: merchant,
    varietyKey: variety ? `color:${variety}` : '', varietyJson: variety ? JSON.stringify({ color: variety }) : undefined,
    traderPrice: '40.00', stock, virtualStock: stock, active: true,
  });
  const make = async (title: string, ds: boolean, sv: boolean, skus: ReturnType<typeof row>[], varieties?: string): Promise<number> => {
    const id = await products.save({
      titleAr: `${TAG} ${title}`, titleEn: `${TAG} ${title}`, titleRu: `${TAG} ${title}`, categoryId, varieties,
      images: [], availability: true, isDropshipping: ds, isWholesale: sv, sortOrder: 0,
      offers: [{ countryId: COUNTRY, shipsFromCountryId: COUNTRY, defaultTraderPrice: '40.00', active: true, sortOrder: 0, skus }],
    } as never, ACTOR);
    await db.product.update({ where: { id }, data: { status: 'accepted_admin' } });
    return id;
  };
  const C = {
    WB: `${TAG}-WATCH-BLK`, WS: `${TAG}-WATCH-SLV`, FR: `${TAG}-FRYER`,
    PF: `${TAG}-PERFUME`, LP: `${TAG}-LAMP`, CS: `${TAG}-CASE`,
  };
  const pWatch = await make('Smart Watch', true, true, [
    row(C.WB, 100, undefined, 'black'), row(C.WS, 80, undefined, 'silver'),
    row(C.WB, 60, M[0], 'black'), row(C.WB, 40, M[1], 'black'), row(C.WB, 30, M[2], 'black'),
    row(C.WS, 50, M[0], 'silver'), row(C.WS, 25, M[3], 'silver'),
  ], color);
  const pFryer = await make('Air Fryer', true, true, [row(C.FR, 120), row(C.FR, 70, M[4]), row(C.FR, 45, M[5])]);
  const pPerfume = await make('Perfume', false, true, [row(C.PF, 90, M[6])]);
  const pLamp = await make('Desk Lamp', true, false, [row(C.LP, 200)]);
  const pCase = await make('Phone Case', false, true, [row(C.CS, 150, M[7]), row(C.CS, 60, M[0])]);
  const productIds = [pWatch, pFryer, pPerfume, pLamp, pCase];

  type Snap = Record<string, { total: number; un: number; rows: Record<string, { id: bigint; stock: number }> }>;
  const snap = async (): Promise<Snap> => {
    const lists = await db.skuList.findMany({
      where: { code: { startsWith: TAG } },
      include: { rows: { where: { deletedAt: null }, select: { id: true, stock: true, saleType: true, merchantId: true } } },
    });
    const out: Snap = {};
    for (const l of lists) {
      const rows: Snap[string]['rows'] = {};
      for (const r of l.rows) rows[r.saleType === 'dropshipping' ? 'DS' : String(r.merchantId)] = { id: r.id, stock: r.stock };
      out[l.code] = { total: l.stock, un: l.stock - l.rows.reduce((a, r) => a + r.stock, 0), rows };
    }
    return out;
  };
  const seeded = await snap();
  check('6 physical SKUs, every one fully allocated at creation',
    Object.keys(seeded).length === 6 && Object.values(seeded).every((s) => s.un === 0), Object.fromEntries(Object.entries(seeded).map(([k, v]) => [k, [v.total, v.un]])));
  check('WATCH-BLK = DS 100 + 60 + 40 + 30 = 230, 4 owners', seeded[C.WB].total === 230 && Object.keys(seeded[C.WB].rows).length === 4, seeded[C.WB]);
  check('FRYER = 120 + 70 + 45 = 235 (DS + 2 merchants)', seeded[C.FR].total === 235);
  check('PERFUME single merchant = 90', seeded[C.PF].total === 90 && Object.keys(seeded[C.PF].rows).length === 1);
  check('CASE merchants-only (2 owners) = 210', seeded[C.CS].total === 210 && !seeded[C.CS].rows.DS);
  const lists = await db.skuList.findMany({ where: { code: { startsWith: TAG } }, select: { code: true, isDropshipping: true, isServices: true } });
  const flag = Object.fromEntries(lists.map((l) => [l.code, `${l.isDropshipping ? 'D' : '-'}${l.isServices ? 'S' : '-'}`]));
  check('lane flags right (DS+S / S only / DS only)', flag[C.WB] === 'DS' && flag[C.PF] === '-S' && flag[C.LP] === 'D-' && flag[C.CS] === '-S', flag);

  // ── 2. Orders ─────────────────────────────────────────────────────────────
  console.log('\n2. 40 orders — 4 types, 3 fee profiles, mixed statuses');
  const qsOn = await dispatch.isActive();
  (dispatch as unknown as { before: unknown }).before = async () => ({ involved: false });
  const ship = qsOn ? ['processing', 'confirmed', 'wfd', 'dip'] : ['processing', 'confirmed', 'wfd'];
  const shipL = qsOn ? ['wfd', 'dip'] : ['wfd'];
  const walks: Record<string, string[]> = {
    pending: [], processing: ['processing'], confirmed: ['processing', 'confirmed'],
    wfd: ['processing', 'confirmed', 'wfd'], dip: [...ship, ...(qsOn ? [] : ['dip'])],
    delivered: [...ship, ...(qsOn ? [] : ['dip']), 'delivered'], returned: [...ship, ...(qsOn ? [] : ['dip']), 'returned'],
    cancelled_wfd: ['processing', 'confirmed', 'wfd', 'cancelled'], cancelled: ['cancelled'],
    L_pending: [], L_wfd: ['wfd'], L_dip: [...shipL, ...(qsOn ? [] : ['dip'])],
    L_delivered: [...shipL, ...(qsOn ? [] : ['dip']), 'delivered'], L_returned: [...shipL, ...(qsOn ? [] : ['dip']), 'returned'],
  };
  const DS = (c: string): [string, string, number] => [c, 'DS', 1];
  const plans: Plan[] = [];
  const dsMix = ['pending', 'processing', 'confirmed', 'wfd', 'dip', 'delivered', 'delivered', 'returned', 'cancelled', 'cancelled_wfd', 'dip', 'delivered'];
  dsMix.forEach((w, i) => plans.push({ type: 'drop_shipping', merchant: i % 8, walk: walks[w],
    lines: [[[C.WB, C.WS, C.FR, C.LP][i % 4], 'DS', 1 + (i % 3)], ...(i % 5 === 0 ? [DS(C.LP)] : [])] }));
  const own: Array<[number, string]> = [[0, C.WB], [1, C.WB], [2, C.WB], [0, C.WS], [3, C.WS], [4, C.FR], [5, C.FR], [6, C.PF], [7, C.CS], [0, C.CS]];
  const lMix = ['L_pending', 'L_wfd', 'L_dip', 'L_delivered', 'L_delivered', 'L_returned', 'L_dip', 'L_delivered', 'L_wfd', 'L_delivered'];
  own.forEach(([m, c], i) => plans.push({ type: 'logistic', merchant: m, walk: walks[lMix[i]], lines: [[c, String(M[m]), 2 + (i % 2)]] }));
  const fMix = ['pending', 'confirmed', 'wfd', 'dip', 'delivered', 'returned', 'delivered', 'cancelled'];
  own.slice(0, 8).forEach(([m, c], i) => plans.push({ type: 'full_operation', merchant: m, walk: walks[fMix[i]], lines: [[c, String(M[m]), 1 + (i % 2)]] }));
  const cMix = ['pending', 'processing', 'confirmed', 'confirmed', 'cancelled', 'processing', 'confirmed', 'cancelled', 'confirmed', 'pending'];
  own.forEach(([m, c], i) => plans.push({ type: 'call_center', merchant: m, walk: walks[cMix[i]], lines: [[c, String(M[m]), 1]] }));

  const before2 = await snap();
  const orderIds: bigint[] = [];
  const intended = new Map<bigint, string>();
  let n = 0;
  for (const p of plans) {
    n++;
    const { id } = await orderCreate.create({
      type: p.type, merchantId: BigInt(M[p.merchant]), countryId: COUNTRY,
      feeProfileId: p.type === 'drop_shipping' ? undefined : PROFILE[p.type],
      clientName: `${TAG} client ${n}`, phoneCode: '+966', phone: `5${String(10_000_000 + n * 7919).slice(-8)}`,
      cityId: BigInt(cityId), address: `Demo street ${n}`,
    } as never, ACTOR);
    const oid = BigInt(id);
    orderIds.push(oid);
    for (const [code, owner, qty] of p.lines) {
      await orderItems.addItem({ orderId: oid, skuId: before2[code].rows[owner].id, kind: 'primary' as never, qty }, ACTOR);
    }
    for (const to of p.walk) {
      await mutations.transition(oid, to as never, ACTOR, to === 'cancelled' ? Number(cancelReasonId) : undefined);
    }
    intended.set(oid, p.walk.at(-1) ?? 'pending');
  }
  check('40 orders created', orderIds.length === 40, orderIds.length);
  const os = await db.order.findMany({ where: { id: { in: orderIds } }, select: { id: true, type: true, status: true, feeProfileId: true, stockAppliedAt: true, stockManaged: true } });
  check('every order ended in its intended status', os.every((o) => o.status === intended.get(o.id)),
    os.filter((o) => o.status !== intended.get(o.id)).map((o) => [o.id, o.status, intended.get(o.id)]));
  const byType = os.reduce<Record<string, number>>((a, o) => ((a[o.type] = (a[o.type] ?? 0) + 1), a), {});
  check('4 order types: 12 DS / 10 logistic / 8 full-op / 10 call-centre', byType.drop_shipping === 12 && byType.logistic === 10 && byType.full_operation === 8 && byType.call_center === 10, byType);
  check('fee profiles: none on DS, matching profile on the rest',
    os.every((o) => (o.type === 'drop_shipping' ? o.feeProfileId === null : o.feeProfileId === PROFILE[o.type as Exclude<OrderType, 'drop_shipping'>])));
  const holding = new Set(qsOn ? ['dip', 'delivered'] : ['wfd', 'dip', 'delivered']);
  check(`stock is held exactly by orders in ${[...holding].join('/')} (stock-managed types)`,
    os.every((o) => !o.stockManaged || (o.stockAppliedAt !== null) === holding.has(o.status)),
    os.filter((o) => o.stockManaged && (o.stockAppliedAt !== null) !== holding.has(o.status)).map((o) => [o.id, o.type, o.status, o.stockAppliedAt]));

  // Ledger proof: every demo row and total moved EXACTLY by its order moves.
  const moves = await db.$queryRaw<{ sku_id: bigint; q: bigint }[]>`
    SELECT m.sku_id, SUM(m.qty) q FROM order_stock_moves m WHERE m.order_id IN (${orderIdsSql(orderIds)}) GROUP BY m.sku_id`;
  const moved = new Map(moves.map((m) => [m.sku_id.toString(), Number(m.q)]));
  const after2 = await snap();
  const rowErr: unknown[] = [];
  const totErr: unknown[] = [];
  for (const [code, s] of Object.entries(after2)) {
    let listMove = 0;
    for (const [owner, r] of Object.entries(s.rows)) {
      const d = moved.get(r.id.toString()) ?? 0;
      listMove += d;
      if (r.stock !== before2[code].rows[owner].stock + d) rowErr.push([code, owner, before2[code].rows[owner].stock, d, r.stock]);
    }
    if (s.total !== before2[code].total + listMove) totErr.push([code, before2[code].total, listMove, s.total]);
  }
  check('every owner row = seeded + Σ its order moves', rowErr.length === 0, rowErr);
  check('every physical total = seeded + Σ order moves of its rows', totErr.length === 0, totErr);
  check('orders never create unallocated stock', Object.values(after2).every((s) => s.un === 0), Object.fromEntries(Object.entries(after2).map(([k, v]) => [k, v.un])));
  check('stock actually moved (some units are out with customers)', [...moved.values()].some((v) => v < 0), [...moved.entries()]);

  // ── 3. QS sync ────────────────────────────────────────────────────────────
  console.log('\n3. QS sync — pooled (several owners) vs single owner');
  const qs: Record<string, number> = {
    [C.WB]: after2[C.WB].total + 50, [C.WS]: after2[C.WS].total - 12, [C.FR]: after2[C.FR].total,
    [C.PF]: after2[C.PF].total + 15, [C.LP]: after2[C.LP].total + 5,
  };
  (router as unknown as { accountsFor: unknown }).accountsFor = async () => [1];
  (router as unknown as { resolveQuantities: unknown }).resolveQuantities = async (_a: number[], codes: string[]) =>
    new Map(codes.map((c) => [c, c in qs ? { found: true as const, accountId: 1, available: qs[c] }
      : { found: false as const, down: false, message: 'Inventory not found on QS' }]));
  const plan = await qsSync.plan();
  const demoIds = (await db.skuList.findMany({ where: { code: { startsWith: TAG } }, select: { id: true } })).map((l) => l.id.toString());
  check('bulk plan includes every demo SKU (approved products)', demoIds.every((i) => plan.skuListIds.includes(i)));
  // BULK IS SCAN → (permission) → APPLY. The scan must not touch stock.
  const stockBefore = JSON.stringify(await snap());
  const scanId = randomUUID();
  const scanned = await qsSync.scan(demoIds, scanId, 0, ACTOR);
  check('the SCAN wrote nothing to stock', JSON.stringify(await snap()) === stockBefore);
  check('scan found 4 owners/3 owners → will_allocate, singles → will_update, equal → unchanged, missing → not_found',
    scanned.filter((o) => o.status === 'will_allocate').length === 2 && scanned.filter((o) => o.status === 'will_update').length === 2 &&
    scanned.some((o) => o.status === 'unchanged') && scanned.some((o) => o.status === 'not_found'), scanned.map((o) => [o.skuCode, o.status]));
  const applied = await qsSync.applyScan(scanId, 0, ACTOR);
  const out = [...scanned.filter((o) => !applied.some((a) => a.skuCode === o.skuCode)), ...applied];
  const st = Object.fromEntries(out.map((o) => [o.skuCode, o]));
  const s3 = await snap();
  check('WATCH-BLK (4 owners) +50 → pooled: total +50, owners untouched, +50 to allocate',
    st[C.WB].status === 'unallocated' && s3[C.WB].un === 50 && s3[C.WB].total === qs[C.WB], st[C.WB]);
  check('WATCH-SLV (3 owners) −12 → pooled: −12 to allocate', st[C.WS].status === 'unallocated' && s3[C.WS].un === -12, st[C.WS]);
  check('FRYER equal → unchanged', st[C.FR].status === 'unchanged' && s3[C.FR].un === 0, st[C.FR]);
  check('PERFUME single owner → row AND total = QS', st[C.PF].status === 'updated' && s3[C.PF].total === qs[C.PF] && s3[C.PF].un === 0, st[C.PF]);
  check('LAMP single owner (drop-shipping) → updated', st[C.LP].status === 'updated' && s3[C.LP].rows.DS.stock === qs[C.LP], st[C.LP]);
  check('CASE not on QS → not_found, untouched', st[C.CS].status === 'not_found' && s3[C.CS].total === after2[C.CS].total, st[C.CS]);

  // ── 4. Allocation ─────────────────────────────────────────────────────────
  console.log('\n4. allocation — bulk, all-or-nothing, over-allocation, negative');
  const L = async (code: string) => (await db.skuList.findFirstOrThrow({ where: { code } })).id.toString();
  const wb = await L(C.WB);
  const ws = await L(C.WS);
  let threw = false;
  try {
    await products.allocate({ items: [
      { skuListId: wb, expectedStock: s3[C.WB].total, moves: [{ skuId: s3[C.WB].rows[M[0]].id.toString(), qty: 60 }] },
    ], confirmExcess: false }, ACTOR);
  } catch { threw = true; }
  check('giving 60 of 50 is refused without confirmation', threw);
  const res = await products.allocate({ items: [
    { skuListId: wb, expectedStock: s3[C.WB].total, moves: [
      { skuId: s3[C.WB].rows.DS.id.toString(), qty: 20 },
      { skuId: s3[C.WB].rows[M[0]].id.toString(), qty: 15 },
      { skuId: s3[C.WB].rows[M[1]].id.toString(), qty: 10 },
      { skuId: s3[C.WB].rows[M[2]].id.toString(), qty: 5 },
    ] },
    { skuListId: ws, expectedStock: s3[C.WS].total, moves: [
      { skuId: s3[C.WS].rows.DS.id.toString(), qty: -8 },
      { skuId: s3[C.WS].rows[M[3]].id.toString(), qty: -4 },
    ] },
  ], confirmExcess: false }, ACTOR);
  check('one save allocates +50 over 4 owners and −12 over 2 owners', res.every((r) => r.unallocated === 0), res.map((r) => [r.code, r.unallocated]));
  const s4 = await snap();
  check('owner rows moved exactly', s4[C.WB].rows.DS.stock === s3[C.WB].rows.DS.stock + 20 && s4[C.WS].rows[M[3]].stock === s3[C.WS].rows[M[3]].stock - 4);
  const conf = await products.allocate({ items: [{ skuListId: wb, expectedStock: s4[C.WB].total, moves: [{ skuId: s4[C.WB].rows[M[1]].id.toString(), qty: 3 }] }], confirmExcess: true }, ACTOR);
  check('confirmed over-allocation +3 raises the physical total by 3', conf[0].stock === s4[C.WB].total + 3 && conf[0].unallocated === 0, conf[0]);

  // ── 5. Managing it from the screens' data ─────────────────────────────────
  console.log('\n5. what the screens read');
  const entries = await products.skuLists({ productId: pWatch }, ACTOR);
  check('product page table: 2 SKUs, owners named, nothing left to allocate',
    entries.length === 2 && entries.every((e) => e.unallocated === 0 && e.owners.every((o) => o.saleType === 'dropshipping' || !!o.merchantName)), entries.map((e) => [e.code, e.owners.length]));
  check('bulk Allocate list contains no demo SKU now',
    !(await products.skuLists({ onlyUnallocated: true }, ACTOR)).some((e) => e.code.startsWith(TAG)));
  const mv = await report.movements({ productId: String(pWatch), from: '2020-01-01T00:00:00.000Z', to: new Date(Date.now() + 86_400_000).toISOString() } as never, { page: 1, pageSize: 100, sortField: 'AT', sortDir: 'DESC' } as never);
  check('Stock Movements shows the watch moves with "By" filled', mv.total > 0 && mv.rows.every((r) => !!r.byName), { total: mv.total, noBy: mv.rows.filter((r) => !r.byName).length });

  // ── 6. Final ledger proof + isolation ─────────────────────────────────────
  console.log('\n6. final proof');
  const fin = await snap();
  check('final: unallocated = total − Σ owners = 0 on every synced+allocated SKU',
    [C.WB, C.WS, C.FR, C.PF, C.LP, C.CS].every((c) => fin[c].un === 0), Object.fromEntries(Object.entries(fin).map(([k, v]) => [k, v.un])));
  check('no demo row negative', Object.values(fin).every((s) => Object.values(s.rows).every((r) => r.stock >= 0)));
  check('nothing outside the demo moved', (await outside()) === baseline, { baseline, now: await outside() });

  console.log(`\n  DATA KEPT — products #${productIds.join(', #')}; orders #${orderIds[0]}–#${orderIds.at(-1)}; merchants: ${merchants.map((m) => `#${m.id} ${m.name}`).join(', ')}`);
  console.log('  Remove it with: npx ts-node -r tsconfig-paths/register scripts/demo-073.ts --purge');
}

function orderIdsSql(ids: bigint[]): Prisma.Sql {
  return Prisma.join(ids);
}

/** Remove every DEMO073 order (all child rows, wallet txns) and product. */
async function purge(db: CatalogPrismaService, cache: CacheService, quiet = false): Promise<void> {
  const orders = await db.$queryRaw<{ id: bigint }[]>`SELECT id FROM orders WHERE client_name LIKE ${TAG + '%'}`;
  const users = new Set<string>();
  for (const { id } of orders) {
    // Give back any stock the order still holds, through the ledger, so the
    // owner rows AND the physical totals return to where they were.
    const held = await db.$queryRaw<{ sku_id: bigint; q: bigint }[]>`
      SELECT sku_id, SUM(qty) q FROM order_stock_moves WHERE order_id = ${id} GROUP BY sku_id HAVING SUM(qty) <> 0`;
    for (const u of await db.$queryRaw<{ user_id: bigint }[]>`SELECT DISTINCT user_id FROM wallet_txn WHERE order_id = ${id}`) users.add(u.user_id.toString());
    await db.$transaction(async (tx) => {
      for (const h of held) {
        await tx.$executeRaw`UPDATE product_skus s JOIN sku_list l ON l.id = s.sku_list_id
           SET s.stock = s.stock - ${Number(h.q)}, l.stock = l.stock - ${Number(h.q)} WHERE s.id = ${h.sku_id}`;
      }
      for (const t of ['wallet_txn', 'order_fees', 'order_ledger', 'order_phase_applied', 'order_stock_moves', 'order_contacts', 'order_items']) {
        await tx.$executeRawUnsafe(`DELETE FROM \`${t}\` WHERE order_id = ?`, id);
      }
      await tx.$executeRaw`DELETE FROM orders WHERE id = ${id}`;
    });
  }
  for (const u of users) await cache.del(walletOverviewKey(BigInt(u)));
  const prods = await db.$queryRaw<{ id: number }[]>`SELECT id FROM products WHERE title_en LIKE ${TAG + '%'}`;
  for (const p of prods) await db.$executeRaw`DELETE FROM products WHERE id = ${p.id}`;
  await cache.bumpVersion('catalog');
  await cache.bumpVersion('reports');
  if (!quiet || orders.length || prods.length) {
    console.log(`purged ${orders.length} demo orders and ${prods.length} demo products`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
