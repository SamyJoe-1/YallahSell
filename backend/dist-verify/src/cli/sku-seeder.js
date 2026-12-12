"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const core_1 = require("@nestjs/core");
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const app_module_1 = require("../app.module");
const admin_product_service_1 = require("../admin/admin.product.service");
const activity_service_1 = require("../activity/activity.service");
const cache_service_1 = require("../cache/cache.service");
const storefront_publisher_service_1 = require("../cache-admin/storefront-publisher.service");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const sku_list_store_1 = require("../sku-list/sku-list.store");
const seed_data_1 = require("./sku-seeder/seed-data");
const seed_csv_1 = require("./sku-seeder/seed-csv");
const sku_seeder_plan_1 = require("./sku-seeder/sku-seeder.plan");
const ACTOR = BigInt(sku_seeder_plan_1.SERVICES_MERCHANT_ID);
const MAX_CONSECUTIVE_ERRORS = 5;
const CACHE_NAMESPACES = ['catalog', 'admincount', 'export', 'reports', 'insights', 'lp'];
function parseArgs(argv) {
    const o = { yes: false, skus: [], out: (0, node_path_1.join)(process.cwd(), 'storage', 'exports', 'sku-seeder') };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '--yes' || a === '-y')
            o.yes = true;
        else if (a === '--dry-run' || a === '--dry')
            o.yes = false;
        else if (a === '--csv')
            o.csv = argv[++i];
        else if (a === '--out')
            o.out = argv[++i];
        else if (a === '--sku' || a === '--skus')
            o.skus.push(...(argv[++i] ?? '').split(',').map((s) => s.trim()).filter(Boolean));
        else
            throw new Error(`Unknown argument "${a}". Options: --yes, --dry-run, --sku a,b, --csv path, --out dir`);
    }
    if (argv.includes('--yes') && (argv.includes('--dry-run') || argv.includes('--dry'))) {
        throw new Error('--yes and --dry-run contradict each other.');
    }
    return o;
}
async function loadSnapshots(db, ids) {
    const out = new Map();
    if (ids.length === 0)
        return out;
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
    const orderRows = await db.$queryRaw(generated_1.Prisma.sql `
    SELECT oi.product_id, oi.sku_id, COUNT(DISTINCT o.id) AS c
      FROM order_items oi
      JOIN orders o ON o.id = oi.order_id
     WHERE oi.product_id IN (${generated_1.Prisma.join(ids)})
       AND o.deleted_at IS NULL
       AND o.status <> 'cancelled'
     GROUP BY oi.product_id, oi.sku_id`);
    const skuOrders = new Map();
    const productOrders = new Map();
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
    const codes = new Set();
    for (const r of skuRows) {
        const c = r.skuList.code.trim();
        codes.add(c);
        codes.add((0, sku_seeder_plan_1.stripCs)(c));
        codes.add(`CS-${(0, sku_seeder_plan_1.stripCs)(c)}`);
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
    const listMap = {};
    for (const l of lists) {
        listMap[(0, sku_seeder_plan_1.listKey)(l.countryId, l.code)] = {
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
        const rows = skuRows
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
async function invalidateCaches(ctx) {
    await Promise.all(CACHE_NAMESPACES.map((ns) => ctx.cache.bumpVersion(ns)));
    ctx.storefront.publish(['catalog']);
}
async function createRow(ctx, productId, op) {
    const t = op.template;
    const isServices = op.lane === 'services';
    const saleType = isServices ? 'wholesale' : 'dropshipping';
    const merchantId = isServices ? ACTOR : null;
    const merchantKey = merchantId ?? 0n;
    const newId = await ctx.db.$transaction(async (tx) => {
        const listId = await (0, sku_list_store_1.resolveOrCreate)(tx, {
            countryId: t.countryId,
            code: op.code,
            productId,
            varietyKey: t.varietyKey,
        });
        const clash = await tx.productSku.findFirst({
            where: { skuListId: listId, saleType, merchantKey },
            select: { id: true },
        });
        if (clash)
            throw new Error(`SKU "${op.code}" already has a ${op.lane} row — refusing to create a second.`);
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
        await (0, sku_list_store_1.refreshFlags)(tx, [listId]);
        await tx.product.update({
            where: { id: productId },
            data: isServices ? { isWholesale: true } : { isDropshipping: true },
        });
        const base = { productId, countryId: t.countryId, ownerKey: 0, saleType: 'dropshipping', active: true, deletedAt: null };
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
    }, { timeout: 20_000 });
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
async function executeOps(ctx, productId, snap, ops) {
    const rowIds = {};
    for (const r of snap.rows) {
        const l = (0, sku_seeder_plan_1.laneOf)(r);
        if (l)
            rowIds[l] = r.id;
    }
    for (const op of ops) {
        if (op.kind === 'rename') {
            await ctx.products.setRowCode({ skuId: op.rowId, code: op.to }, ACTOR);
        }
        else if (op.kind === 'create') {
            rowIds[op.lane] = await createRow(ctx, productId, op);
        }
        else if (op.kind === 'activate') {
            const id = rowIds[op.lane];
            if (!id)
                throw new Error(`No ${op.lane} row to activate.`);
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
        }
        else {
            const id = rowIds[op.lane];
            if (!id)
                throw new Error(`No ${op.lane} row to set stock on.`);
            const cur = await ctx.db.productSku.findUniqueOrThrow({ where: { id: BigInt(id) }, select: { stock: true } });
            await ctx.products.adjustStock(productId, {
                skuId: id,
                stock: op.target,
                virtualStock: op.target,
                expectedStock: cur.stock,
                reason: `SKU seeder: set ${op.lane === 'services' ? 'ClickShare' : 'Mega Deal'} stock`,
            }, ACTOR);
        }
    }
}
const describeOp = (o) => o.kind === 'rename'
    ? `rename ${o.lane} ${o.from} -> ${o.to}`
    : o.kind === 'create'
        ? `create ${o.lane} ${o.code}`
        : o.kind === 'activate'
            ? `activate ${o.lane}`
            : `set ${o.lane} stock = ${o.target}`;
const csvCell = (v) => {
    const s = String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
function writeReport(rows, path) {
    const head = [
        'csv_line', 'product_id', 'status', 'reason', 'notes', 'planned_or_done_actions',
        'original_sku', 'mega_deal_sku', 'clickshare_sku', 'mega_deal_stock', 'clickshare_stock',
        'dropshipping_sku', 'dropshipping_stock', 'services_sku', 'services_stock',
    ];
    const lines = [head.join(',')];
    for (const r of rows) {
        lines.push([
            r.seed.line, r.seed.productId, r.outcome, r.reason, r.notes, r.ops,
            r.seed.original, r.seed.megaDealSku, r.seed.clickshareSku, r.seed.megaStock, r.seed.clickshareStock,
            r.dropSku, r.dropStock, r.svcSku, r.svcStock,
        ].map(csvCell).join(','));
    }
    (0, node_fs_1.writeFileSync)(path, `﻿${lines.join('\r\n')}\r\n`, 'utf8');
}
async function main() {
    const opts = parseArgs(process.argv.slice(2));
    const mode = opts.yes ? 'EXECUTE' : 'DRY RUN';
    let seeds = (0, seed_csv_1.parseSeedCsv)(opts.csv ? (0, seed_csv_1.decodeCsvBuffer)((0, node_fs_1.readFileSync)(opts.csv)) : seed_data_1.SEED_CSV);
    if (opts.skus.length > 0) {
        const want = opts.skus.map((s) => s.toLowerCase());
        const matched = new Set();
        seeds = seeds.filter((s) => {
            const keys = [s.original, s.megaDealSku, s.clickshareSku, String(s.productId)].map((k) => k.trim().toLowerCase());
            const hit = want.filter((w) => keys.includes(w));
            hit.forEach((h) => matched.add(h));
            return hit.length > 0;
        });
        const missing = want.filter((w) => !matched.has(w));
        if (missing.length > 0)
            throw new Error(`Not found in the CSV: ${missing.join(', ')} — nothing was touched.`);
    }
    console.log(`\n=== SKU seeder — ${mode} — ${seeds.length} CSV row(s) ===\n`);
    const app = await core_1.NestFactory.createApplicationContext(app_module_1.AppModule, { logger: ['error', 'warn'] });
    const ctx = {
        db: app.get(catalog_prisma_service_1.CatalogPrismaService, { strict: false }),
        products: app.get(admin_product_service_1.AdminProductService, { strict: false }),
        cache: app.get(cache_service_1.CacheService, { strict: false }),
        activity: app.get(activity_service_1.ActivityService, { strict: false }),
        storefront: app.get(storefront_publisher_service_1.StorefrontPublisherService, { strict: false }),
    };
    let exitCode = 0;
    try {
        const actor = await ctx.db.$queryRaw(generated_1.Prisma.sql `SELECT id FROM users WHERE id = ${ACTOR}`);
        if (actor.length === 0)
            throw new Error(`User #${sku_seeder_plan_1.SERVICES_MERCHANT_ID} does not exist — aborting.`);
        const byProduct = new Map();
        for (const s of seeds)
            byProduct.set(s.productId, [...(byProduct.get(s.productId) ?? []), s]);
        const ids = [...byProduct.keys()];
        const snaps = await loadSnapshots(ctx.db, ids);
        const infos = new Map();
        for (const id of ids)
            infos.set(id, (0, sku_seeder_plan_1.describeProduct)(snaps.get(id)));
        console.log('--- STAGE 1: what exists ---');
        for (const s of seeds) {
            const i = infos.get(s.productId);
            const skus = i.skus.map((k) => `${k.sku}[${k.type} stock=${k.stock} count=${k.count} orders=${k.orders}]`).join(' | ');
            console.log(`#${i.productId} status=${i.status} type=${i.type} skus=${i.skusCount} variants=${i.variants} :: ${skus || '-'}`);
        }
        console.log(`\n--- STAGE 2: ${opts.yes ? 'executing' : 'plan (nothing is written)'} ---`);
        const report = [];
        const done = new Set();
        let consecutiveErrors = 0;
        for (const seed of seeds) {
            const mk = (outcome, reason = '', extra = {}) => ({
                seed, outcome, reason, notes: '', ops: '', dropSku: '', dropStock: '', svcSku: '', svcStock: '', ...extra,
            });
            const sameProduct = byProduct.get(seed.productId);
            if (sameProduct.length > 1) {
                report.push(mk('NOT PASSED', `Product appears on ${sameProduct.length} CSV lines with separate stock figures — ambiguous`));
                continue;
            }
            if (done.has(seed.productId))
                continue;
            if (consecutiveErrors >= MAX_CONSECUTIVE_ERRORS) {
                report.push(mk('ERROR', `Skipped: ${MAX_CONSECUTIVE_ERRORS} errors in a row stopped the run`));
                continue;
            }
            const snap = (await loadSnapshots(ctx.db, [seed.productId])).get(seed.productId);
            const plan = (0, sku_seeder_plan_1.planProduct)(snap, { mega: seed.megaStock, clickshare: seed.clickshareStock });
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
                const after = (await loadSnapshots(ctx.db, [seed.productId])).get(seed.productId);
                const recheck = (0, sku_seeder_plan_1.planProduct)(after, { mega: seed.megaStock, clickshare: seed.clickshareStock });
                if (!recheck.pass || !recheck.alreadyDone) {
                    throw new Error(`Post-check failed: ${recheck.pass ? recheck.ops.map(describeOp).join('; ') : recheck.reason}`);
                }
                const d = after.rows.find((r) => (0, sku_seeder_plan_1.laneOf)(r) === 'dropshipping');
                const v = after.rows.find((r) => (0, sku_seeder_plan_1.laneOf)(r) === 'services');
                report.push(mk('DONE', '', {
                    ops: opsText,
                    notes: plan.notes.join(' / '),
                    dropSku: d.code, dropStock: String(d.stock), svcSku: v.code, svcStock: String(v.stock),
                }));
                done.add(seed.productId);
                consecutiveErrors = 0;
                console.log(`  #${seed.productId}  DONE: ${opsText}`);
            }
            catch (e) {
                consecutiveErrors++;
                const msg = e instanceof Error ? e.message : String(e);
                report.push(mk('ERROR', `${msg} (re-run is safe; it resumes from the current state)`, { ops: opsText }));
                console.error(`  #${seed.productId}  ERROR — ${msg}`);
                exitCode = 1;
            }
        }
        (0, node_fs_1.mkdirSync)(opts.out, { recursive: true });
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        const tag = opts.yes ? 'executed' : 'dryrun';
        const reportPath = (0, node_path_1.join)(opts.out, `sku-seeder-${tag}-${stamp}.csv`);
        const analysisPath = (0, node_path_1.join)(opts.out, `sku-seeder-stage1-${stamp}.json`);
        writeReport(report, reportPath);
        (0, node_fs_1.writeFileSync)(analysisPath, JSON.stringify([...infos.values()], null, 2), 'utf8');
        const count = (o) => report.filter((r) => r.outcome === o).length;
        console.log(`\n=== ${mode} summary ===\n` +
            `  ${opts.yes ? 'done' : 'will change'}: ${count(opts.yes ? 'DONE' : 'WILL CHANGE')}\n` +
            `  already done: ${count('ALREADY DONE')}\n` +
            `  not passed:   ${count('NOT PASSED')}\n` +
            `  errors:       ${count('ERROR')}\n` +
            `  report:   ${reportPath}\n  stage 1:  ${analysisPath}\n`);
        if (!opts.yes)
            console.log('Nothing was written. Re-run with --yes to execute this plan.\n');
    }
    finally {
        await ctx.activity.flushNow();
        if (opts.yes)
            await new Promise((r) => setTimeout(r, 6000));
        await app.close();
    }
    return exitCode;
}
main()
    .then((code) => process.exit(code))
    .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
});
//# sourceMappingURL=sku-seeder.js.map