/**
 * 073 sku_list — END-TO-END CHECK against the real local database, through the
 * real Nest services (no mocks except the QS network call).
 *
 *   npx ts-node -r tsconfig-paths/register scripts/sku-list-073-check.ts
 *
 * Builds one big product — 2 variants × (drop-shipping + 3 Services merchants)
 * sharing codes — then walks every stock writer and asserts after EVERY step:
 *
 *   • the physical total and each owner row are exactly what the rules say;
 *   • unallocated = total − Σ live owners, for every SKU of the product;
 *   • nothing outside the test product moved (global baseline).
 *
 * Everything it creates is tagged T073- and removed at the end (also on failure).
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
import { randomUUID } from 'node:crypto';
import { QsDispatchService } from '../src/qs-integration/qs-dispatch.service';
import { CacheService } from '../src/cache/cache.service';
import { walletOverviewKey } from '../src/wallet/wallet.cache';

const ACTOR = 95n; // local developer account
let MERCHANTS: string[] = []; // three live local merchants, read at start
const COUNTRY = 1; // SA
const TAG = `T073-${Date.now().toString(36).toUpperCase()}`;
const BLK = `${TAG}-BLK`;
const WHT = `${TAG}-WHT`;

let failures = 0;
let passes = 0;
function check(label: string, ok: boolean, detail?: unknown): void {
  if (ok) {
    passes++;
    console.log(`  ✓ ${label}`);
  } else {
    failures++;
    console.log(`  ✗ ${label}`, detail === undefined ? '' : JSON.stringify(detail, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)));
  }
}
async function expectError(label: string, fn: () => Promise<unknown>, re: RegExp): Promise<void> {
  try {
    await fn();
    check(label, false, 'no error thrown');
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    check(label, re.test(msg), msg);
  }
}

async function main(): Promise<void> {
  const leftover = process.argv.find((a) => a.startsWith('--cleanup-tag='))?.split('=')[1];
  if (leftover) {
    const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
    const db = app.get(CatalogPrismaService);
    const orders = await db.$queryRaw<{ id: bigint }[]>`SELECT id FROM orders WHERE client_name LIKE ${leftover + '%'}`;
    const prods = await db.$queryRaw<{ id: number }[]>`SELECT id FROM products WHERE title_en LIKE ${leftover + '%'}`;
    await cleanup(db, app.get(CacheService), orders.map((o) => o.id), 0);
    for (const p of prods) await cleanup(db, app.get(CacheService), [], Number(p.id));
    await app.close();
    process.exit(0);
  }

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const db = app.get(CatalogPrismaService);
  const products = app.get(AdminProductService);
  const orderCreate = app.get(OrderCreateService);
  const orderItems = app.get(OrderItemsService);
  const mutations = app.get(OrderMutationsService);
  const qsSync = app.get(QsStockSyncService);
  const router = app.get(QsAccountRouter);

  let productId = 0;
  const orderIds: bigint[] = [];

  const globalOutside = async (): Promise<string> => {
    const [r] = await db.$queryRaw<{ n: bigint; t: bigint; u: bigint }[]>`
      SELECT COUNT(*) n, COALESCE(SUM(l.stock),0) t,
             COALESCE(SUM(l.stock - COALESCE((SELECT SUM(s.stock) FROM product_skus s
               WHERE s.sku_list_id = l.id AND s.deleted_at IS NULL),0)),0) u
        FROM sku_list l WHERE l.code NOT LIKE ${TAG + '%'}`;
    return `${r.n}|${r.t}|${r.u}`;
  };
  const baseline = await globalOutside();
  MERCHANTS = (
    await db.$queryRaw<{ id: bigint }[]>`
      SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id
       WHERE r.\`key\` = 'merchant' AND u.deleted_at IS NULL AND u.active = 1
       ORDER BY u.id LIMIT 3`
  ).map((r) => r.id.toString());
  if (MERCHANTS.length < 3) throw new Error('need 3 live merchants');
  const [MA, MB, MC] = MERCHANTS.map((m) => `M${m}`);
  const categoryId = (await db.category.findFirstOrThrow({ where: { deletedAt: null }, select: { id: true } })).id;
  const cityId = (await db.city.findFirstOrThrow({ where: { countryId: COUNTRY }, select: { id: true } })).id;

  /** Snapshot of the test product: code → {total, unallocated, rows by owner}. */
  const snap = async (): Promise<Record<string, { total: number; un: number; rows: Record<string, number>; ds: boolean; sv: boolean }>> => {
    const lists = await db.skuList.findMany({
      where: { code: { startsWith: TAG } },
      include: { rows: { where: { deletedAt: null }, select: { stock: true, saleType: true, merchantId: true } } },
    });
    const out: Record<string, { total: number; un: number; rows: Record<string, number>; ds: boolean; sv: boolean }> = {};
    for (const l of lists) {
      const rows: Record<string, number> = {};
      for (const r of l.rows) rows[r.saleType === 'dropshipping' ? 'DS' : `M${r.merchantId}`] = r.stock;
      out[l.code] = {
        total: l.stock,
        un: l.stock - l.rows.reduce((a, r) => a + r.stock, 0),
        rows,
        ds: l.isDropshipping,
        sv: l.isServices,
      };
    }
    return out;
  };
  const rowId = async (code: string, owner: string): Promise<bigint> => {
    const r = await db.productSku.findFirstOrThrow({
      where: {
        skuList: { code },
        deletedAt: null,
        ...(owner === 'DS' ? { saleType: 'dropshipping' } : { saleType: 'wholesale', merchantId: BigInt(owner.slice(1)) }),
      },
      select: { id: true },
    });
    return r.id;
  };
  const listId = async (code: string): Promise<string> =>
    (await db.skuList.findFirstOrThrow({ where: { code }, select: { id: true } })).id.toString();

  const varieties = JSON.stringify([
    {
      key: 'color',
      type: 'chip',
      label: { en: 'Color', ar: 'اللون' },
      values: [
        { v: 'black', label: { en: 'Black', ar: 'أسود' } },
        { v: 'white', label: { en: 'White', ar: 'أبيض' } },
      ],
    },
  ]);
  const sku = (code: string, color: string, stock: number, merchant?: string) => ({
    code,
    saleType: merchant ? 'wholesale' : 'dropshipping',
    merchantId: merchant,
    varietyKey: `color:${color}`,
    varietyJson: JSON.stringify({ color }),
    traderPrice: '50.00',
    stock,
    virtualStock: stock,
    active: true,
  });

  try {
    // ── 1. CREATE: one big product, codes shared across lanes/merchants ─────
    console.log('\n1. create — rows grouped by code into physical SKUs');
    productId = await products.save(
      {
        titleAr: `${TAG} منتج`,
        titleEn: `${TAG} Product`,
        titleRu: `${TAG} Product`,
        varieties,
        categoryId,
        images: [],
        availability: true,
        isDropshipping: true,
        isWholesale: true,
        sortOrder: 0,
        offers: [
          {
            countryId: COUNTRY,
            shipsFromCountryId: COUNTRY,
            defaultTraderPrice: '50.00',
            active: true,
            sortOrder: 0,
            skus: [
              sku(BLK, 'black', 40),
              sku(WHT, 'white', 10),
              sku(BLK, 'black', 40, MERCHANTS[0]),
              sku(BLK, 'black', 20, MERCHANTS[1]),
              sku(WHT, 'white', 5, MERCHANTS[0]),
              sku(`${BLK}-M3`, 'black', 7, MERCHANTS[2]),
            ],
          },
        ],
      } as never,
      ACTOR,
    );
    let s = await snap();
    check('3 physical SKUs created (BLK, WHT, BLK-M3)', Object.keys(s).length === 3, Object.keys(s));
    check('BLK total = 40+40+20 = 100, unallocated 0', s[BLK]?.total === 100 && s[BLK]?.un === 0, s[BLK]);
    check('BLK owners DS 40 / A 40 / B 20', s[BLK]?.rows.DS === 40 && s[BLK]?.rows[MA] === 40 && s[BLK]?.rows[MB] === 20, s[BLK]?.rows);
    check('BLK flags drop-shipping + services', s[BLK]?.ds === true && s[BLK]?.sv === true, s[BLK]);
    check('WHT total = 10+5 = 15', s[WHT]?.total === 15 && s[WHT]?.un === 0, s[WHT]);
    check('BLK-M3 single Services owner, total 7, flags services only', s[`${BLK}-M3`]?.total === 7 && !s[`${BLK}-M3`].ds && s[`${BLK}-M3`].sv, s[`${BLK}-M3`]);

    // ── 2. VALIDATION on save ─────────────────────────────────────────────────
    console.log('\n2. save rules');
    const other = await db.skuList.findFirstOrThrow({ where: { productId: { not: productId }, countryId: COUNTRY }, select: { code: true, productId: true } });
    await expectError(
      'a code owned by ANOTHER product is refused',
      () => products.save({ titleAr: `${TAG} x`, titleEn: `${TAG} X2`, titleRu: 'x', categoryId, images: [], availability: true, isDropshipping: true, isWholesale: false, sortOrder: 0,
        offers: [{ countryId: COUNTRY, shipsFromCountryId: COUNTRY, defaultTraderPrice: '50.00', active: true, sortOrder: 0, skus: [{ ...sku(other.code, 'x', 1), varietyKey: '' }] }] } as never, ACTOR),
      /already belongs to product/,
    );

    // ── 3. TOTAL EDIT + ALLOCATION: the owner's worked example ───────────────
    console.log("\n3. owner's example: 40/40/20 → QS-style total 140 → allocate");
    const blk = await listId(BLK);
    let e = await products.setSkuListTotal({ skuListId: blk, stock: 140, expectedStock: 100 }, ACTOR);
    check('total 140 with 3 owners → unallocated +40, owners untouched', e.stock === 140 && e.unallocated === 40, e);
    const ds = (await rowId(BLK, 'DS')).toString();
    const m2 = (await rowId(BLK, MA)).toString();
    const m4 = (await rowId(BLK, MB)).toString();
    let [a] = await products.allocate({ items: [{ skuListId: blk, expectedStock: 140, moves: [{ skuId: m4, qty: 10 }] }], confirmExcess: false }, ACTOR);
    check('#M4 +10 → unallocated 30, total 140', a.unallocated === 30 && a.stock === 140, a);
    [a] = await products.allocate({ items: [{ skuListId: blk, expectedStock: 140, moves: [{ skuId: m2, qty: 30 }] }], confirmExcess: false }, ACTOR);
    check('#M2 +30 → unallocated 0', a.unallocated === 0 && a.stock === 140, a);
    await expectError(
      '#DS +5 with nothing unallocated is REFUSED without confirmation',
      () => products.allocate({ items: [{ skuListId: blk, expectedStock: 140, moves: [{ skuId: ds, qty: 5 }] }], confirmExcess: false }, ACTOR),
      /Only 0 units are unallocated/,
    );
    [a] = await products.allocate({ items: [{ skuListId: blk, expectedStock: 140, moves: [{ skuId: ds, qty: 5 }] }], confirmExcess: true }, ACTOR);
    check('confirmed → total 145, unallocated 0', a.stock === 145 && a.unallocated === 0, a);
    s = await snap();
    check('rows now DS 45 / A 70 / B 30', s[BLK].rows.DS === 45 && s[BLK].rows[MA] === 70 && s[BLK].rows[MB] === 30, s[BLK].rows);
    await expectError('stale expectedStock is refused (someone else moved it)',
      () => products.allocate({ items: [{ skuListId: blk, expectedStock: 140, moves: [{ skuId: ds, qty: 1 }] }], confirmExcess: true }, ACTOR),
      /changed while/);
    await expectError('taking more than an owner holds is refused',
      () => products.allocate({ items: [{ skuListId: blk, expectedStock: 145, moves: [{ skuId: m4, qty: -31 }] }], confirmExcess: true }, ACTOR),
      /holds only 30/);

    // ── 4. NEGATIVE unallocated ───────────────────────────────────────────────
    console.log('\n4. negative unallocated (QS says fewer than the owners hold)');
    e = await products.setSkuListTotal({ skuListId: blk, stock: 120, expectedStock: 145 }, ACTOR);
    check('total 120 → unallocated −25', e.unallocated === -25, e);
    [a] = await products.allocate({ items: [{ skuListId: blk, expectedStock: 120, moves: [{ skuId: m2, qty: -20 }, { skuId: m4, qty: -5 }] }], confirmExcess: false }, ACTOR);
    check('−20 M2, −5 M4 → unallocated 0, total 120', a.unallocated === 0 && a.stock === 120, a);

    // ── 5. MANUAL ROW EDIT moves row + total together ─────────────────────────
    console.log('\n5. manual Edit of one owner row');
    const dsRow = await db.productSku.findUniqueOrThrow({ where: { id: BigInt(ds) }, select: { stock: true, virtualStock: true } });
    await products.adjustStock(productId, { skuId: ds, stock: dsRow.stock + 10, virtualStock: dsRow.virtualStock + 10, expectedStock: dsRow.stock }, ACTOR);
    s = await snap();
    check('DS +10 → total +10 (130), unallocated still 0', s[BLK].total === 130 && s[BLK].un === 0 && s[BLK].rows.DS === 55, s[BLK]);

    // ── 5b. DIRECT ROW EDIT (the stock box on an owner row) ──────────────────
    console.log('\n5b. direct row edit — confirm only when it changes the physical total');
    const dsCur = await db.productSku.findUniqueOrThrow({ where: { id: BigInt(ds) }, select: { stock: true } });
    await expectError('multi-owner, nothing unallocated: +4 is refused without confirmation',
      () => products.setRowStock({ skuId: ds, stock: dsCur.stock + 4, expectedStock: dsCur.stock, confirmExcess: false }, ACTOR),
      /Only 0 units are unallocated/);
    s = await snap();
    check('…and nothing was written', s[BLK].rows.DS === dsCur.stock && s[BLK].total === 130, s[BLK]);
    let r5 = await products.setRowStock({ skuId: ds, stock: dsCur.stock + 4, expectedStock: dsCur.stock, confirmExcess: true }, ACTOR);
    check('confirmed: row +4 AND physical total +4', r5.stock === 134 && r5.unallocated === 0, r5);
    await products.setSkuListTotal({ skuListId: blk, stock: 144, expectedStock: 134 }, ACTOR); // +10 unallocated
    r5 = await products.setRowStock({ skuId: ds, stock: dsCur.stock + 4 + 6, expectedStock: dsCur.stock + 4, confirmExcess: false }, ACTOR);
    check('within the unallocated budget: +6 needs NO confirmation, total unchanged', r5.stock === 144 && r5.unallocated === 4, r5);
    const dsNow5 = dsCur.stock + 10;
    r5 = await products.setRowStock({ skuId: ds, stock: dsNow5 - 3, expectedStock: dsNow5, confirmExcess: false }, ACTOR).catch((e: Error) => e as never);
    check('taking units back with a positive balance changes the total → needs confirmation', r5 instanceof Error && /would lower the physical stock/.test(r5.message), (r5 as unknown as Error).message);
    await expectError('a stale expected value is refused', () => products.setRowStock({ skuId: ds, stock: 1, expectedStock: 999, confirmExcess: true }, ACTOR), /changed while the page was open/);
    const m3 = (await rowId(`${BLK}-M3`, MC)).toString();
    const m3cur = await db.productSku.findUniqueOrThrow({ where: { id: BigInt(m3) }, select: { stock: true } });
    const r6 = await products.setRowStock({ skuId: m3, stock: m3cur.stock + 3, expectedStock: m3cur.stock, confirmExcess: false }, ACTOR);
    check('sole owner: row and total follow, no confirmation', r6.stock === m3cur.stock + 3 && r6.unallocated === 0, r6);
    // put the BLK state back where section 6 expects it (total 130, nothing unallocated)
    await products.setSkuListTotal({ skuListId: blk, stock: 134, expectedStock: 144 }, ACTOR);
    await products.setRowStock({ skuId: ds, stock: dsCur.stock, expectedStock: dsNow5, confirmExcess: true }, ACTOR);
    s = await snap();
    check('state restored for the next sections', s[BLK].total === 130 && s[BLK].un === 0 && s[BLK].rows.DS === dsCur.stock, s[BLK]);

    // ── 5c. STOCK PAGE EDIT: public stock exactly, and the SKU code ──────────
    console.log('\n5c. stock page — public stock set exactly, SKU code change');
    const dsPub = await db.productSku.findUniqueOrThrow({ where: { id: BigInt(ds) }, select: { stock: true, virtualStock: true } });
    await products.setRowStock({ skuId: ds, stock: dsPub.stock, expectedStock: dsPub.stock, virtualStock: Math.max(0, dsPub.stock - 7), confirmExcess: false }, ACTOR);
    const dsAfterPub = await db.productSku.findUniqueOrThrow({ where: { id: BigInt(ds) }, select: { stock: true, virtualStock: true } });
    s = await snap();
    check('public stock only: virtual set exactly, real stock and total untouched', dsAfterPub.virtualStock === Math.max(0, dsPub.stock - 7) && dsAfterPub.stock === dsPub.stock && s[BLK].total === 130, { dsAfterPub, total: s[BLK].total });
    const m3b = await db.productSku.findUniqueOrThrow({ where: { id: BigInt(m3) }, select: { stock: true } });
    await products.setRowStock({ skuId: m3, stock: m3b.stock + 2, expectedStock: m3b.stock, virtualStock: 1, confirmExcess: false }, ACTOR);
    const m3c = await db.productSku.findUniqueOrThrow({ where: { id: BigInt(m3) }, select: { stock: true, virtualStock: true } });
    check('sole owner: stock +2 and public = exactly 1 in one edit', m3c.stock === m3b.stock + 2 && m3c.virtualStock === 1, m3c);
    const RENAMED = `${TAG}-RENAMED`;
    const ren = await products.setRowCode({ skuId: m3, code: RENAMED }, ACTOR);
    s = await snap();
    check('sole owner: changing the code renames the physical SKU, units follow', ren.code === RENAMED && s[RENAMED]?.total === m3c.stock && !s[`${BLK}-M3`], { ren: ren.code, keys: Object.keys(s) });
    await expectError('a code owned by ANOTHER product is refused', () => products.setRowCode({ skuId: m3, code: other.code }, ACTOR), /already belongs to product/);
    await expectError('a code of a different variant is refused', () => products.setRowCode({ skuId: m3, code: WHT }, ACTOR), /different variant|already used/);
    // a SHARED row moves alone: owner A's BLK row to a new code, others keep BLK
    const aRow = (await rowId(BLK, MA)).toString();
    const aCur = await db.productSku.findUniqueOrThrow({ where: { id: BigInt(aRow) }, select: { stock: true } });
    const before5c = (await snap())[BLK].total;
    await products.setRowCode({ skuId: aRow, code: `${TAG}-A-ONLY` }, ACTOR);
    s = await snap();
    check('shared SKU: only that owner moves; the others keep the old code and their units',
      s[`${TAG}-A-ONLY`]?.total === aCur.stock && s[BLK].total === before5c - aCur.stock && !s[BLK].rows[MA] && s[BLK].un === 0, { moved: s[`${TAG}-A-ONLY`], rest: s[BLK] });
    await products.setRowCode({ skuId: aRow, code: BLK }, ACTOR);
    s = await snap();
    check('…and moving back restores it, the temporary SKU is gone', s[BLK].total === before5c && s[BLK].rows[MA] === aCur.stock && !s[`${TAG}-A-ONLY`], Object.keys(s));
    await products.setRowCode({ skuId: m3, code: `${BLK}-M3` }, ACTOR);

    // ── 6. PRODUCT EDIT (Markets & SKUs save) ─────────────────────────────────
    console.log('\n6. edit save: stock change, code change (move), illegal moves');
    const form = await (products as unknown as { readProduct: (id: number, pii: boolean) => Promise<{ offers: Array<{ id?: number; skus: Array<{ id?: string; code?: string; saleType: string; merchantId?: string | null; varietyKey: string; varietyJson?: string | null; traderPrice?: string | null; stock: number; virtualStock: number; active: boolean }> }> }> }).readProduct(productId, true);
    const offer = form.offers[0];
    const toInput = (sk: (typeof offer.skus)[number], patch: Record<string, unknown> = {}) => ({
      id: sk.id, code: sk.code, saleType: sk.saleType, merchantId: sk.merchantId ?? undefined,
      varietyKey: sk.varietyKey, varietyJson: sk.varietyJson ?? undefined, traderPrice: sk.traderPrice ?? '50.00',
      stock: sk.stock, virtualStock: sk.virtualStock, active: sk.active, ...patch,
    });
    const editInput = (skus: unknown[]) => ({
      id: productId, varieties, isDropshipping: true, isWholesale: true, showPrice: true, showRequest: true,
      offers: [{ id: offer.id, countryId: COUNTRY, shipsFromCountryId: COUNTRY, defaultTraderPrice: '50.00', active: true, sortOrder: 0, skus }],
    });
    const find = (code: string, merchant?: string) =>
      offer.skus.find((x) => x.code === code && (merchant ? x.merchantId === merchant : x.saleType === 'dropshipping'))!;
    const base = () => offer.skus.map((x) => toInput(x));
    // B's BLK row 25 → 35 through the Markets & SKUs save
    let skus = base().map((x) => (x.id === find(BLK, MERCHANTS[1]).id ? { ...x, stock: 35, virtualStock: 35 } : x));
    await products.saveMarkets(editInput(skus) as never, ACTOR, true, true);
    s = await snap();
    check('edit save: B 25 → 35 → BLK total +10 (140), unallocated 0', s[BLK].rows[MB] === 35 && s[BLK].total === 140 && s[BLK].un === 0, s[BLK]);
    // M2's WHT row moves to a brand-new code
    const f2 = await (products as unknown as { readProduct: (id: number, pii: boolean) => Promise<{ offers: Array<{ id?: number; skus: Array<{ id?: string; code?: string; saleType: string; merchantId?: string | null; varietyKey: string; varietyJson?: string | null; traderPrice?: string | null; stock: number; virtualStock: number; active: boolean }> }> }> }).readProduct(productId, true);
    offer.skus = f2.offers[0].skus;
    skus = base().map((x) => (x.id === find(WHT, MERCHANTS[0]).id ? { ...x, code: `${WHT}-2` } : x));
    await products.saveMarkets(editInput(skus) as never, ACTOR, true, true);
    s = await snap();
    check('code change moves the row: WHT 15 → 10, new WHT-2 = 5', s[WHT].total === 10 && s[`${WHT}-2`]?.total === 5 && s[WHT].un === 0 && s[`${WHT}-2`].un === 0, { a: s[WHT], b: s[`${WHT}-2`] });
    const f3 = await (products as unknown as { readProduct: (id: number, pii: boolean) => Promise<{ offers: Array<{ id?: number; skus: Array<{ id?: string; code?: string; saleType: string; merchantId?: string | null; varietyKey: string; varietyJson?: string | null; traderPrice?: string | null; stock: number; virtualStock: number; active: boolean }> }> }> }).readProduct(productId, true);
    offer.skus = f3.offers[0].skus;
    await expectError('moving a WHITE row onto the BLACK code is refused (different variant)',
      () => products.saveMarkets(editInput(base().map((x) => (x.id === find(`${WHT}-2`, MERCHANTS[0]).id ? { ...x, code: BLK } : x))) as never, ACTOR, true, true),
      /different variant/);
    await expectError('two rows of the same merchant on one code are refused',
      () => products.saveMarkets(editInput(base().map((x) => (x.id === find(`${BLK}-M3`, MERCHANTS[2]).id ? x : x)).concat([{ ...toInput(find(BLK, MERCHANTS[0])), id: undefined, varietyKey: 'color:black' } as never])) as never, ACTOR, true, true),
      /.+/);
    s = await snap();
    check('failed saves changed nothing', s[BLK].total === 140 && s[WHT].total === 10 && s[`${WHT}-2`].total === 5, s);
    // Move WHT-2 back onto WHT (an existing code of the same variant) — the
    // emptied WHT-2 entry must be dropped.
    skus = base().map((x) => (x.id === find(`${WHT}-2`, MERCHANTS[0]).id ? { ...x, code: WHT } : x));
    await products.saveMarkets(editInput(skus) as never, ACTOR, true, true);
    s = await snap();
    check('moved back: WHT = 15, the empty WHT-2 entry was removed', s[WHT].total === 15 && !s[`${WHT}-2`], Object.keys(s));

    // ── 7. ORDERS: deduct on WFD, give back on return ─────────────────────────
    console.log('\n7. orders — drop-shipping deduct + return, physical total follows');
    // QS master switch decides WHERE stock leaves the shelf (on: WFD -> DIP,
    // off: entry to WFD). Only QS's network answer is faked; the gate, the
    // transition and the stock writer are the real ones.
    const dispatch = app.get(QsDispatchService);
    const qsOn = await dispatch.isActive();
    (dispatch as unknown as { before: unknown }).before = async () => ({ involved: false });
    console.log(`  (QS master switch is ${qsOn ? 'ON: stock moves on DIP' : 'OFF: stock moves on WFD'})`);
    const before7 = (await snap())[BLK];
    const { id: oid } = await orderCreate.create(
      { type: 'drop_shipping', merchantId: BigInt(MERCHANTS[0]), countryId: COUNTRY, clientName: `${TAG} client`, phoneCode: '+966', phone: `5${String(Date.now()).slice(-8)}`, cityId: BigInt(cityId), address: 'Test street 1' } as never,
      ACTOR,
    );
    orderIds.push(BigInt(oid));
    await orderItems.addItem({ orderId: BigInt(oid), skuId: BigInt(ds), kind: 'primary' as never, qty: 3 }, ACTOR);
    for (const to of ['processing', 'confirmed', 'wfd'] as const) await mutations.transition(BigInt(oid), to as never, ACTOR);
    if (qsOn) await mutations.transition(BigInt(oid), 'dip' as never, ACTOR);
    s = await snap();
    check((qsOn ? 'DIP' : 'WFD') + ': DS −3 and physical total −3 together', s[BLK].rows.DS === before7.rows.DS - 3 && s[BLK].total === before7.total - 3 && s[BLK].un === 0, { before: before7, after: s[BLK] });
    for (const to of (qsOn ? ['returned'] : ['dip', 'returned']) as never[]) await mutations.transition(BigInt(oid), to, ACTOR);
    s = await snap();
    check('returned: DS +3 and total +3 — back to where it was', s[BLK].rows.DS === before7.rows.DS && s[BLK].total === before7.total, s[BLK]);

    // ── 8. ARCHIVE an owner row → its units become unallocated ───────────────
    console.log('\n8. archive / restore one owner row');
    await db.productSku.update({ where: { id: BigInt(m4) }, data: { deletedAt: new Date() } });
    s = await snap();
    check('archived B (35) → unallocated +35, total unchanged', s[BLK].un === 35 && s[BLK].total === before7.total, s[BLK]);
    await db.productSku.update({ where: { id: BigInt(m4) }, data: { deletedAt: null } });
    s = await snap();
    check('restored → unallocated 0', s[BLK].un === 0, s[BLK]);

    // ── 9. QS SYNC (QS network faked; everything else real) ───────────────────
    console.log('\n9. QS sync — one owner vs several');
    const qsQty: Record<string, number> = { [BLK]: 200, [`${BLK}-M3`]: 15 };
    (router as unknown as { accountsFor: unknown }).accountsFor = async () => [1];
    (router as unknown as { resolveQuantities: unknown }).resolveQuantities = async (_a: number[], codes: string[]) =>
      new Map(codes.map((c) => [c, c in qsQty
        ? { found: true as const, accountId: 1, available: qsQty[c] }
        : { found: false as const, down: false, message: 'Inventory not found on QS' }]));
    const lm3 = await listId(`${BLK}-M3`);
    const lwht = await listId(WHT);
    // The bulk scan only covers APPROVED admin products.
    check('bulk plan skips a product that is not approved by admin', !(await qsSync.plan()).skuListIds.includes(blk));
    await db.product.update({ where: { id: productId }, data: { status: 'accepted_admin' } });
    // SCAN first — it must change nothing.
    const beforeScan = JSON.stringify(await snap());
    const scanId = randomUUID();
    const scanned = await qsSync.scan([blk, lm3, lwht], scanId, 0, ACTOR);
    check('SCAN writes nothing to stock', JSON.stringify(await snap()) === beforeScan);
    const sc = Object.fromEntries(scanned.map((r) => [r.skuCode, r]));
    check('scan reports: BLK (3 owners) will_allocate, M3 (1 owner) will_update, WHT not_found',
      sc[BLK].status === 'will_allocate' && sc[`${BLK}-M3`].status === 'will_update' && sc[WHT].status === 'not_found', scanned.map((r) => [r.skuCode, r.status]));
    await expectError('APPLY of an unknown scan id is refused (nothing changes)', () => qsSync.applyScan(randomUUID(), 0, ACTOR), /expired|not found/);
    await expectError('APPLY by someone else than the scanner is refused', () => qsSync.applyScan(scanId, 0, 1n), /belongs to someone else/);
    // a SKU that moves AFTER the scan is skipped, never overwritten
    const m3now = await db.productSku.findUniqueOrThrow({ where: { id: BigInt(m3) }, select: { stock: true, virtualStock: true } });
    await products.adjustStock(productId, { skuId: m3, stock: m3now.stock + 1, virtualStock: m3now.virtualStock + 1, expectedStock: m3now.stock }, ACTOR);
    const res = await qsSync.applyScan(scanId, 0, ACTOR);
    const by = Object.fromEntries([...scanned.filter((o) => !res.some((a) => a.skuCode === o.skuCode)), ...res].map((r) => [r.skuCode, r]));
    check('a SKU edited after the scan is reported as conflict and NOT overwritten', by[`${BLK}-M3`].status === 'conflict' && (await db.productSku.findUniqueOrThrow({ where: { id: BigInt(m3) }, select: { stock: true } })).stock === m3now.stock + 1, by[`${BLK}-M3`]);
    await expectError('a chunk can be applied only once', () => qsSync.applyScan(scanId, 0, ACTOR), /expired|not found/);
    // fresh scan + apply for the real assertions below
    const scanId2 = randomUUID();
    await qsSync.scan([blk, lm3, lwht], scanId2, 0, ACTOR);
    const res2b = await qsSync.applyScan(scanId2, 0, ACTOR);
    for (const r of res2b) by[r.skuCode] = r;
    s = await snap();
    check('several owners: total = 200, owners untouched, unallocated = 200 − 140', by[BLK].status === 'unallocated' && s[BLK].total === 200 && s[BLK].un === 60, { r: by[BLK], s: s[BLK] });
    check('one owner: row AND total = 15', by[`${BLK}-M3`].status === 'updated' && s[`${BLK}-M3`].total === 15 && s[`${BLK}-M3`].rows[MC] === 15 && s[`${BLK}-M3`].un === 0, { r: by[`${BLK}-M3`], s: s[`${BLK}-M3`] });
    check('unknown on QS: not_found, nothing changed', by[WHT].status === 'not_found' && s[WHT].total === 15, by[WHT]);
    const res2 = await qsSync.syncOne(lm3, ACTOR);
    check('re-sync with same QS figure → unchanged', res2[0].status === 'unchanged', res2[0]);
    check('once approved, the bulk plan includes it', (await qsSync.plan()).skuListIds.includes(blk));

    // ── 10. MULTI-SKU ALLOCATION in one transaction (bulk pop-up) ─────────────
    console.log('\n10. bulk allocate across SKUs — all or nothing');
    await products.setSkuListTotal({ skuListId: lwht, stock: 25, expectedStock: 15 }, ACTOR); // WHT +10 unallocated
    const dsW = (await rowId(WHT, 'DS')).toString();
    await expectError('one bad SKU fails the WHOLE batch',
      () => products.allocate({ items: [
        { skuListId: blk, expectedStock: 200, moves: [{ skuId: ds, qty: 60 }] },
        { skuListId: lwht, expectedStock: 25, moves: [{ skuId: dsW, qty: 11 }] },
      ], confirmExcess: false }, ACTOR),
      /Only 10 units/);
    s = await snap();
    check('…and nothing was written', s[BLK].un === 60 && s[WHT].un === 10, { b: s[BLK], w: s[WHT] });
    const done = await products.allocate({ items: [
      { skuListId: blk, expectedStock: 200, moves: [{ skuId: ds, qty: 30 }, { skuId: m2, qty: 30 }] },
      { skuListId: lwht, expectedStock: 25, moves: [{ skuId: dsW, qty: 10 }] },
    ], confirmExcess: false }, ACTOR);
    check('both SKUs fully allocated', done.every((d) => d.unallocated === 0), done.map((d) => [d.code, d.unallocated]));

    // ── 11. CONCURRENCY ───────────────────────────────────────────────────────
    console.log('\n11. concurrency');
    await products.setSkuListTotal({ skuListId: blk, stock: 210, expectedStock: 200 }, ACTOR); // +10
    const racers = await Promise.allSettled(
      Array.from({ length: 6 }, () => products.allocate({ items: [{ skuListId: blk, expectedStock: 210, moves: [{ skuId: m4, qty: 10 }] }], confirmExcess: false }, ACTOR)),
    );
    const won = racers.filter((r) => r.status === 'fulfilled').length;
    s = await snap();
    check('6 allocations of the same 10 units at once → exactly ONE wins', won === 1 && s[BLK].un === 0 && s[BLK].total === 210, { won, s: s[BLK] });
    const dsNow = await db.productSku.findUniqueOrThrow({ where: { id: BigInt(ds) }, select: { stock: true } });
    const m2Now = await db.productSku.findUniqueOrThrow({ where: { id: BigInt(m2) }, select: { stock: true } });
    // Two DIFFERENT owner rows of the same physical SKU edited at once.
    await Promise.all([
      products.adjustStock(productId, { skuId: ds, stock: dsNow.stock + 4, virtualStock: dsNow.stock + 4, expectedStock: dsNow.stock }, ACTOR),
      products.adjustStock(productId, { skuId: m2, stock: m2Now.stock + 6, virtualStock: m2Now.stock + 6, expectedStock: m2Now.stock }, ACTOR),
    ]);
    s = await snap();
    check('two rows edited in parallel → total +10 exactly, unallocated 0', s[BLK].total === 220 && s[BLK].un === 0, s[BLK]);

    // ── 12. Untouched world ───────────────────────────────────────────────────
    console.log('\n12. nothing outside the test product moved');
    check('global SKU totals/unallocated outside the test = baseline', (await globalOutside()) === baseline, { baseline, now: await globalOutside() });
  } finally {
    console.log('\ncleanup');
    // `--keep`: leave the product in place (UI checks); orders still go.
    await cleanup(db, app.get(CacheService), orderIds, process.argv.includes('--keep') ? 0 : productId);
    if (process.argv.includes('--keep')) console.log(`  kept product ${productId} (${TAG})`);
    const left = await db.skuList.count({ where: { code: { startsWith: TAG } } });
    console.log(`  test SKUs left: ${left}`);
    await app.close();
  }
  console.log(`\n${passes} passed, ${failures} failed`);
  process.exit(failures ? 1 : 0);
}

/**
 * Remove EVERYTHING the run created, in FK order, in one transaction per
 * order: wallet txn, fees, ledger, phase marks, stock moves (net must be 0 —
 * the order was returned), contacts, lines, then the order. Then the product
 * (its rows and physical SKUs cascade). The merchant's wallet overview cache
 * is dropped so the removed txn never shows. Audit rows (activity_log) stay —
 * they are history, not state.
 */
async function cleanup(
  db: CatalogPrismaService,
  cache: CacheService,
  orderIds: bigint[],
  productId: number,
): Promise<void> {
  for (const id of orderIds) {
    try {
      const [net] = await db.$queryRaw<{ n: bigint | null }[]>`SELECT SUM(qty) n FROM order_stock_moves WHERE order_id = ${id}`;
      if (net && net.n !== null && Number(net.n) !== 0) {
        console.log(`  order ${id}: stock still out (${net.n}) — left in place`);
        continue;
      }
      const users = await db.$queryRaw<{ user_id: bigint }[]>`SELECT DISTINCT user_id FROM wallet_txn WHERE order_id = ${id}`;
      await db.$transaction(async (tx) => {
        for (const t of ['wallet_txn', 'order_fees', 'order_ledger', 'order_phase_applied', 'order_stock_moves', 'order_contacts', 'order_items']) {
          await tx.$executeRawUnsafe(`DELETE FROM \`${t}\` WHERE order_id = ?`, id);
        }
        await tx.$executeRaw`DELETE FROM orders WHERE id = ${id}`;
      });
      for (const u of users) await cache.del(walletOverviewKey(BigInt(u.user_id)));
      console.log(`  order ${id} removed`);
    } catch (e) {
      console.log(`  order ${id} cleanup failed: ${(e as Error).message.split('\n').pop()}`);
    }
  }
  if (productId) {
    try {
      await db.$executeRaw`DELETE FROM products WHERE id = ${productId}`;
      console.log(`  product ${productId} removed`);
    } catch (e) {
      console.log(`  product cleanup failed: ${(e as Error).message.split('\n').pop()}`);
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
