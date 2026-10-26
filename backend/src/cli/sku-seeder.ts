/* eslint-disable no-console */
/**
 * SKU seeder — gives every product in products_stock.csv the same two SKUs:
 *
 *   drop-shipping        SA-…      stock = "mega deal"
 *   services (merchant #132)  CS-SA-…   stock = "clickshare"
 *
 *   docker compose exec backend npm run sku:seed                 # DRY RUN (default) — writes nothing
 *   docker compose exec backend npm run sku:seed -- --yes       # execute for real
 *   docker compose exec backend npm run sku:seed -- --sku SA-ET006,87      # only these CSV rows
 *   docker compose exec backend npm run sku:seed -- --csv /path/other.csv  # replace the built-in CSV
 *
 * Stage 1 (always): describe every product (deleted?, type, SKU count, variants,
 * SKUs with stock/type/count/orders). Stage 2: only products that PASS get a
 * plan; with --yes the plan is executed through the SAME services the dashboard
 * uses (setRowCode, adjustStock, the markets-save row create), so activity log
 * (actor #132), caches, stock bands, rollups and the storefront refresh behave
 * exactly as if it were done by hand.
 *
 * Safety: dry-run unless --yes · plan re-computed from a fresh snapshot right
 * before each product is touched · per-product failure never stops the others
 * (5 errors in a row do) · re-running is safe (state-based, idempotent) · never
 * touches products with orders / variants / seller shares / foreign merchants.
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { AppModule } from '../app.module';
import { AdminProductService } from '../admin/admin.product.service';
import { ActivityService } from '../activity/activity.service';
import { CacheService } from '../cache/cache.service';
import { StorefrontPublisherService } from '../cache-admin/storefront-publisher.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { refreshFlags, resolveOrCreate } from '../sku-list/sku-list.store';
import type { SkuRowCodeInput } from '../sku-list/sku-list.models';
import { SEED_CSV } from './sku-seeder/seed-data';
import { decodeCsvBuffer, parseSeedCsv, type SeedRow } from './sku-seeder/seed-csv';
import {
  SERVICES_MERCHANT_ID,
  describeProduct,
  laneOf,
  listKey,
  planProduct,
  stripCs,
  type Lane,
  type ListSnap,
  type Op,
  type PlanResult,
  type ProductInfo,
  type ProductSnap,
  type RowSnap,
} from './sku-seeder/sku-seeder.plan';

const ACTOR = BigInt(SERVICES_MERCHANT_ID); // activity executor = merchant #132
const MAX_CONSECUTIVE_ERRORS = 5;
const CACHE_NAMESPACES = ['catalog', 'admincount', 'export', 'reports', 'insights', 'lp'] as const;

interface Opts {
  yes: boolean;
  csv?: string;
  skus: string[];
  out: string;
}

function parseArgs(argv: string[]): Opts {
  const o: Opts = { yes: false, skus: [], out: join(process.cwd(), 'storage', 'exports', 'sku-seeder') };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--yes' || a === '-y') o.yes = true;
    else if (a === '--dry-run' || a === '--dry') o.yes = false;
    else if (a === '--csv') o.csv = argv[++i];
    else if (a === '--out') o.out = argv[++i];
    else if (a === '--sku' || a === '--skus') o.skus.push(...(argv[++i] ?? '').split(',').map((s) => s.trim()).filter(Boolean));
    else throw new Error(`Unknown argument "${a}". Options: --yes, --dry-run, --sku a,b, --csv path, --out dir`);
  }
  if (argv.includes('--yes') && (argv.includes('--dry-run') || argv.includes('--dry'))) {
    throw new Error('--yes and --dry-run contradict each other.');
  }
  return o;
}

// ── snapshots ────────────────────────────────────────────────────────────────

async function loadSnapshots(db: CatalogPrismaService, ids: number[]): Promise<Map<number, ProductSnap>> {
  const out = new Map<number, ProductSnap>();
  if (ids.length === 0) return out;

  const products = await db.product.findMany({
    where: { id: { in: ids } },
    select: { id: true, deletedAt: true },
  });
  const skuRows = await db.productSku.findMany({
    where: { productId: { in: ids }, deletedAt: null },
    select: {
      id: true,
      productId: true,
      countryId: true,
      saleType: true,
      merchantId: true,
      ownerKey: true,
      stock: true,
      virtualStock: true,
      onRequest: true,
      active: true,
      varietyKey: true,
      varietyJson: true,
      traderPrice: true,
      traderId: true,
      shippingLaneId: true,
      showPrice: true,
      skuListId: true,
      skuList: { select: { code: true } },
    },
    orderBy: { id: 'asc' },
  });

  // Orders that count: neither cancelled nor archived (soft-deleted).
  const orderRows = await db.$queryRaw<Array<{ product_id: number; sku_id: bigint; c: bigint }>>(Prisma.sql`
    SELECT oi.product_id, oi.sku_id, COUNT(DISTINCT o.id) AS c
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
     WHERE oi.product_id IN (${Prisma.join(ids)})
       AND o.deleted_at IS NULL
       AND o.status <> 'cancelled'
     GROUP BY oi.product_id, oi.sku_id`);
  const skuOrders = new Map<string, number>();
  const productOrders = new Map<number, number>();
  for (const r of orderRows) {
    skuOrders.set(r.sku_id.toString(), Number(r.c));
    productOrders.set(Number(r.product_id), (productOrders.get(Number(r.product_id)) ?? 0) + Number(r.c));
  }

  const listIds = [...new Set(skuRows.map((r) => r.skuListId))];
  const perList = listIds.length
    ? await db.productSku.groupBy({
        by: ['skuListId'],
        where: { skuListId: { in: listIds }, deletedAt: null },
        _count: { _all: true },
      })
    : [];
  const rowsOnList = new Map(perList.map((g) => [g.skuListId.toString(), g._count._all]));

  // Every code a plan could want to land on, so collisions are known up front.
  const codes = new Set<string>();
  for (const r of skuRows) {
    const c = r.skuList.code.trim();
    codes.add(c);
    codes.add(stripCs(c));
    codes.add(`CS-${stripCs(c)}`);
  }
  const lists = codes.size
    ? await db.skuList.findMany({
        where: { code: { in: [...codes] } },
        select: {
          code: true,
          countryId: true,
          productId: true,
          rows: { where: { deletedAt: null }, select: { id: true, saleType: true, merchantId: true, varietyKey: true } },
        },
      })
    : [];
  const listMap: Record<string, ListSnap> = {};
  for (const l of lists) {
    listMap[listKey(l.countryId, l.code)] = {
      productId: l.productId,
      seats: l.rows.map((s) => ({
        rowId: s.id.toString(),
        saleType: s.saleType,
        merchantId: s.merchantId === null ? null : s.merchantId.toString(),
        varietyKey: s.varietyKey,
      })),
    };
  }

  for (const id of ids) {
    const p = products.find((x) => x.id === id);
    const rows: RowSnap[] = skuRows
      .filter((r) => r.productId === id)
      .map((r) => ({
        id: r.id.toString(),
        code: r.skuList.code,
        saleType: r.saleType,
        merchantId: r.merchantId === null ? null : r.merchantId.toString(),
        sellerOwned: r.ownerKey !== 0n,
        countryId: r.countryId,
        stock: r.stock,
        virtualStock: r.virtualStock,
        onRequest: r.onRequest,
        active: r.active,
        varietyKey: r.varietyKey,
        varietyJson: r.varietyJson,
        traderPrice: r.traderPrice === null ? null : r.traderPrice.toFixed(2),
        traderId: r.traderId,
        shippingLaneId: r.shippingLaneId,
        showPrice: r.showPrice,
        rowsOnCode: rowsOnList.get(r.skuListId.toString()) ?? 1,
        orderCount: skuOrders.get(r.id.toString()) ?? 0,
      }));
    out.set(id, {
      productId: id,
      found: !!p,
      deleted: !!p?.deletedAt,
      rows,
      productOrderCount: productOrders.get(id) ?? 0,
      lists: listMap,
    });
  }
  return out;
}

// ── execution (through the dashboard's own services) ─────────────────────────

interface Ctx {
  db: CatalogPrismaService;
  products: AdminProductService;
  cache: CacheService;
  activity: ActivityService;
  storefront: StorefrontPublisherService;
}

async function invalidateCaches(ctx: Ctx): Promise<void> {
  await Promise.all(CACHE_NAMESPACES.map((ns) => ctx.cache.bumpVersion(ns)));
  ctx.storefront.publish(['catalog']);
}

/** Mirror of AdminProductService.writeOffer's create branch + its rollups. */
async function createRow(ctx: Ctx, productId: number, op: Extract<Op, { kind: 'create' }>): Promise<string> {
  const t = op.template;
  const isServices = op.lane === 'services';
  const saleType = isServices ? 'wholesale' : 'dropshipping';
  const merchantId = isServices ? ACTOR : null;
  const merchantKey = merchantId ?? 0n;

  const newId = await ctx.db.$transaction(
    async (tx) => {
      const listId = await resolveOrCreate(tx, {
        countryId: t.countryId,
        code: op.code,
        productId,
        varietyKey: t.varietyKey,
      });
      const clash = await tx.productSku.findFirst({
        where: { skuListId: listId, saleType, merchantKey },
        select: { id: true },
      });
      if (clash) throw new Error(`SKU "${op.code}" already has a ${op.lane} row — refusing to create a second.`);

      const created = await tx.productSku.create({
        data: {
          productId,
          countryId: t.countryId,
          skuListId: listId,
          varietyKey: t.varietyKey,
          varietyJson: t.varietyJson,
          ownerKey: 0,
          saleType,
          merchantId,
          merchantKey,
          stock: 0,
          virtualStock: 0,
          traderPrice: op.traderPrice,
          traderId: isServices ? null : t.traderId,
          shippingLaneId: t.shippingLaneId,
          showPrice: op.showPrice,
          active: true,
        },
        select: { id: true },
      });
      await refreshFlags(tx, [listId]);
      await tx.product.update({
        where: { id: productId },
        data: isServices ? { isWholesale: true } : { isDropshipping: true },
      });

      // Offer rollups, same definition as writeOffer (drop-shipping rows only);
      // min/max ignore a 0.00 placeholder so "from 0.00" can never be published.
      const base = { productId, countryId: t.countryId, ownerKey: 0, saleType: 'dropshipping' as const, active: true, deletedAt: null };
      const agg = await tx.productSku.aggregate({ where: base, _count: { _all: true }, _sum: { stock: true } });
      const priced = await tx.productSku.aggregate({
        where: { ...base, traderPrice: { gt: 0 } },
        _min: { traderPrice: true },
        _max: { traderPrice: true },
      });
      await tx.productCountryOffer.update({
        where: { productId_countryId: { productId, countryId: t.countryId } },
        data: {
          skuCount: agg._count._all,
          availableUnits: agg._sum.stock ?? 0,
          minTraderPrice: priced._min.traderPrice ?? null,
          maxTraderPrice: priced._max.traderPrice ?? null,
        },
      });
      const primary = await tx.productCountryOffer.findFirst({
        where: { productId, active: true, deletedAt: null },
        orderBy: [{ sortOrder: 'asc' }, { countryId: 'asc' }],
        select: { minTraderPrice: true, compareAtPrice: true },
      });
      await tx.product.update({
        where: { id: productId },
        data: { price: primary?.minTraderPrice ?? null, compareAtPrice: primary?.compareAtPrice ?? null },
      });
      return created.id;
    },
    { timeout: 20_000 },
  );

  const title = (await ctx.db.product.findUnique({ where: { id: productId }, select: { titleEn: true } }))?.titleEn ?? null;
  ctx.activity.record({
    action: 'product.updated',
    entityType: 'product',
    entityId: productId,
    entityLabel: title,
    summary: `Added ${isServices ? 'Services (merchant #132)' : 'Drop-shipping'} SKU ${op.code} (SKU seeder)`,
    actorId: ACTOR,
    diff: { sku: [null, op.code] },
  });
  await invalidateCaches(ctx);
  return newId.toString();
}

async function executeOps(ctx: Ctx, productId: number, snap: ProductSnap, ops: Op[]): Promise<void> {
  const rowIds: Partial<Record<Lane, string>> = {};
  for (const r of snap.rows) {
    const l = laneOf(r);
    if (l) rowIds[l] = r.id;
  }
  for (const op of ops) {
    if (op.kind === 'rename') {
      await ctx.products.setRowCode({ skuId: op.rowId, code: op.to } as SkuRowCodeInput, ACTOR);
    } else if (op.kind === 'create') {
      rowIds[op.lane] = await createRow(ctx, productId, op);
    } else if (op.kind === 'activate') {
      const id = rowIds[op.lane];
      if (!id) throw new Error(`No ${op.lane} row to activate.`);
      const row = await ctx.db.productSku.update({
        where: { id: BigInt(id) },
        data: { active: true },
        select: { skuList: { select: { code: true } } },
      });
      ctx.activity.record({
        action: 'product.updated',
        entityType: 'product',
        entityId: productId,
        summary: `Re-activated ${op.lane} SKU ${row.skuList.code} (SKU seeder)`,
        actorId: ACTOR,
        diff: { active: [false, true] },
      });
      await invalidateCaches(ctx);
    } else {
      const id = rowIds[op.lane];
      if (!id) throw new Error(`No ${op.lane} row to set stock on.`);
      const cur = await ctx.db.productSku.findUniqueOrThrow({ where: { id: BigInt(id) }, select: { stock: true } });
      await ctx.products.adjustStock(
        productId,
        {
          skuId: id,
          stock: op.target,
          virtualStock: op.target,
          expectedStock: cur.stock,
          reason: `SKU seeder: set ${op.lane === 'services' ? 'ClickShare' : 'Mega Deal'} stock`,
        },
        ACTOR,
      );
    }
  }
}

const describeOp = (o: Op): string =>
  o.kind === 'rename'
    ? `rename ${o.lane} ${o.from} -> ${o.to}`
    : o.kind === 'create'
      ? `create ${o.lane} ${o.code}`
      : o.kind === 'activate'
        ? `activate ${o.lane}`
        : `set ${o.lane} stock = ${o.target}`;

// ── report ───────────────────────────────────────────────────────────────────

type Outcome = 'DONE' | 'WILL CHANGE' | 'ALREADY DONE' | 'NOT PASSED' | 'ERROR';

interface ReportRow {
  seed: SeedRow;
  outcome: Outcome;
  reason: string;
  notes: string;
  ops: string;
  dropSku: string;
  dropStock: string;
  svcSku: string;
  svcStock: string;
}

const csvCell = (v: string | number): string => {
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

function writeReport(rows: ReportRow[], path: string): void {
  const head = [
    'csv_line', 'product_id', 'status', 'reason', 'notes', 'planned_or_done_actions',
    'original_sku', 'mega_deal_sku', 'clickshare_sku', 'mega_deal_stock', 'clickshare_stock',
    'dropshipping_sku', 'dropshipping_stock', 'services_sku', 'services_stock',
  ];
  const lines = [head.join(',')];
  for (const r of rows) {
    lines.push(
      [
        r.seed.line, r.seed.productId, r.outcome, r.reason, r.notes, r.ops,
        r.seed.original, r.seed.megaDealSku, r.seed.clickshareSku, r.seed.megaStock, r.seed.clickshareStock,
        r.dropSku, r.dropStock, r.svcSku, r.svcStock,
      ].map(csvCell).join(','),
    );
  }
  // BOM so Excel opens it as UTF-8.
  writeFileSync(path, `﻿${lines.join('\r\n')}\r\n`, 'utf8');
}

// ── main ─────────────────────────────────────────────────────────────────────

async function main(): Promise<number> {
  const opts = parseArgs(process.argv.slice(2));
  const mode = opts.yes ? 'EXECUTE' : 'DRY RUN';

  let seeds = parseSeedCsv(opts.csv ? decodeCsvBuffer(readFileSync(opts.csv)) : SEED_CSV);
  if (opts.skus.length > 0) {
    const want = opts.skus.map((s) => s.toLowerCase());
    const matched = new Set<string>();
    seeds = seeds.filter((s) => {
      const keys = [s.original, s.megaDealSku, s.clickshareSku, String(s.productId)].map((k) => k.trim().toLowerCase());
      const hit = want.filter((w) => keys.includes(w));
      hit.forEach((h) => matched.add(h));
      return hit.length > 0;
    });
    const missing = want.filter((w) => !matched.has(w));
    if (missing.length > 0) throw new Error(`Not found in the CSV: ${missing.join(', ')} — nothing was touched.`);
  }
  console.log(`\n=== SKU seeder — ${mode} — ${seeds.length} CSV row(s) ===\n`);

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const ctx: Ctx = {
    db: app.get(CatalogPrismaService, { strict: false }),
    products: app.get(AdminProductService, { strict: false }),
    cache: app.get(CacheService, { strict: false }),
    activity: app.get(ActivityService, { strict: false }),
    storefront: app.get(StorefrontPublisherService, { strict: false }),
  };

  let exitCode = 0;
  try {
    const actor = await ctx.db.$queryRaw<Array<{ id: bigint }>>(Prisma.sql`SELECT id FROM users WHERE id = ${ACTOR}`);
    if (actor.length === 0) throw new Error(`User #${SERVICES_MERCHANT_ID} does not exist — aborting.`);

    // A product listed on several CSV lines has no single "right" stock — refuse it.
    const byProduct = new Map<number, SeedRow[]>();
    for (const s of seeds) byProduct.set(s.productId, [...(byProduct.get(s.productId) ?? []), s]);
    const ids = [...byProduct.keys()];

    // ── Stage 1 ──
    const snaps = await loadSnapshots(ctx.db, ids);
    const infos = new Map<number, ProductInfo>();
    for (const id of ids) infos.set(id, describeProduct(snaps.get(id)!));
    console.log('--- STAGE 1: what exists ---');
    for (const s of seeds) {
      const i = infos.get(s.productId)!;
      const skus = i.skus.map((k) => `${k.sku}[${k.type} stock=${k.stock} count=${k.count} orders=${k.orders}]`).join(' | ');
      console.log(`#${i.productId} status=${i.status} type=${i.type} skus=${i.skusCount} variants=${i.variants} :: ${skus || '-'}`);
    }

    // ── Stage 2 ──
    console.log(`\n--- STAGE 2: ${opts.yes ? 'executing' : 'plan (nothing is written)'} ---`);
    const report: ReportRow[] = [];
    const done = new Set<number>();
    let consecutiveErrors = 0;

    for (const seed of seeds) {
      const mk = (outcome: Outcome, reason = '', extra: Partial<ReportRow> = {}): ReportRow => ({
        seed, outcome, reason, notes: '', ops: '', dropSku: '', dropStock: '', svcSku: '', svcStock: '', ...extra,
      });
      const sameProduct = byProduct.get(seed.productId)!;
      if (sameProduct.length > 1) {
        report.push(mk('NOT PASSED', `Product appears on ${sameProduct.length} CSV lines with separate stock figures — ambiguous`));
        continue;
      }
      if (done.has(seed.productId)) continue;
      if (consecutiveErrors >= MAX_CONSECUTIVE_ERRORS) {
        report.push(mk('ERROR', `Skipped: ${MAX_CONSECUTIVE_ERRORS} errors in a row stopped the run`));
        continue;
      }

      // Fresh snapshot right before touching anything.
      const snap = (await loadSnapshots(ctx.db, [seed.productId])).get(seed.productId)!;
      const plan: PlanResult = planProduct(snap, { mega: seed.megaStock, clickshare: seed.clickshareStock });
      if (!plan.pass) {
        report.push(mk('NOT PASSED', plan.reason));
        console.log(`  #${seed.productId}  NOT PASSED — ${plan.reason}`);
        continue;
      }
      const opsText = plan.ops.map(describeOp).join('; ');
      const finalCols = {
        dropSku: plan.final.dropCode,
        dropStock: String(plan.final.dropStock),
        svcSku: plan.final.svcCode,
        svcStock: String(plan.final.svcStock),
      };
      if (plan.alreadyDone) {
        report.push(mk('ALREADY DONE', '', { ...finalCols, notes: plan.notes.join(' / ') }));
        console.log(`  #${seed.productId}  already in target shape`);
        continue;
      }
      if (!opts.yes) {
        report.push(mk('WILL CHANGE', '', { ...finalCols, ops: opsText, notes: plan.notes.join(' / ') }));
        console.log(`  #${seed.productId}  WILL: ${opsText}`);
        continue;
      }
      try {
        await executeOps(ctx, seed.productId, snap, plan.ops);
        // Verify what is actually in the DB now, not what we meant to write.
        const after = (await loadSnapshots(ctx.db, [seed.productId])).get(seed.productId)!;
        const recheck = planProduct(after, { mega: seed.megaStock, clickshare: seed.clickshareStock });
        if (!recheck.pass || !recheck.alreadyDone) {
          throw new Error(`Post-check failed: ${recheck.pass ? recheck.ops.map(describeOp).join('; ') : recheck.reason}`);
        }
        const d = after.rows.find((r) => laneOf(r) === 'dropshipping')!;
        const v = after.rows.find((r) => laneOf(r) === 'services')!;
        report.push(
          mk('DONE', '', {
            ops: opsText,
            notes: plan.notes.join(' / '),
            dropSku: d.code, dropStock: String(d.stock), svcSku: v.code, svcStock: String(v.stock),
          }),
        );
        done.add(seed.productId);
        consecutiveErrors = 0;
        console.log(`  #${seed.productId}  DONE: ${opsText}`);
      } catch (e) {
        consecutiveErrors++;
        const msg = e instanceof Error ? e.message : String(e);
        report.push(mk('ERROR', `${msg} (re-run is safe; it resumes from the current state)`, { ops: opsText }));
        console.error(`  #${seed.productId}  ERROR — ${msg}`);
        exitCode = 1;
      }
    }

    // ── Output ──
    mkdirSync(opts.out, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const tag = opts.yes ? 'executed' : 'dryrun';
    const reportPath = join(opts.out, `sku-seeder-${tag}-${stamp}.csv`);
    const analysisPath = join(opts.out, `sku-seeder-stage1-${stamp}.json`);
    writeReport(report, reportPath);
    writeFileSync(analysisPath, JSON.stringify([...infos.values()], null, 2), 'utf8');

    const count = (o: Outcome): number => report.filter((r) => r.outcome === o).length;
    console.log(
      `\n=== ${mode} summary ===\n` +
        `  ${opts.yes ? 'done' : 'will change'}: ${count(opts.yes ? 'DONE' : 'WILL CHANGE')}\n` +
        `  already done: ${count('ALREADY DONE')}\n` +
        `  not passed:   ${count('NOT PASSED')}\n` +
        `  errors:       ${count('ERROR')}\n` +
        `  report:   ${reportPath}\n  stage 1:  ${analysisPath}\n`,
    );
    if (!opts.yes) console.log('Nothing was written. Re-run with --yes to execute this plan.\n');
  } finally {
    // Activity is buffered; the storefront refresh is debounced and its timer is
    // dropped on shutdown — let both settle before closing.
    await ctx.activity.flushNow();
    if (opts.yes) await new Promise((r) => setTimeout(r, 6000));
    await app.close();
  }
  return exitCode;
}

main()
  .then((code) => process.exit(code))
  .catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
