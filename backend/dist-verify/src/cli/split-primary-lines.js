"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const core_1 = require("@nestjs/core");
const generated_1 = require("../prisma/catalog/generated");
const app_module_1 = require("../app.module");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const order_apply_service_1 = require("../orders/order-apply.service");
const cache_service_1 = require("../cache/cache.service");
const sell_price_service_1 = require("../pricing/sell-price.service");
const order_money_1 = require("../orders/order-money");
const orders_cache_1 = require("../orders/orders.cache");
const order_money_rollup_service_1 = require("../orders/order-money-rollup.service");
const wallet_cache_1 = require("../wallet/wallet.cache");
const invoices_cache_1 = require("../invoices/invoices.cache");
const ZERO = new generated_1.Prisma.Decimal(0);
const r2 = (d) => d.toDecimalPlaces(2, generated_1.Prisma.Decimal.ROUND_HALF_UP);
const SELECT = {
    id: true,
    epoch: true,
    type: true,
    status: true,
    merchantId: true,
    merchantKey: true,
    countryId: true,
    stockManaged: true,
    financeManaged: true,
    deductCost: true,
    feeFree: true,
    feePayerId: true,
    feeProfileId: true,
    primaryTotal: true,
    grandTotal: true,
    finalTotal: true,
    liftTotal: true,
    deliveryFee: true,
    rtoFee: true,
    callcenterFee: true,
    currencyCode: true,
    exchangeRate: true,
    payment: true,
    marketerPrimaryNet: true,
    marketerLiftNet: true,
    companyLiftNet: true,
    feesTotal: true,
};
async function main() {
    const i = process.argv.indexOf('--merchant');
    const arg = i >= 0 ? process.argv[i + 1] : undefined;
    if (!arg || !/^\d+$/.test(arg))
        throw new Error('--merchant <id> required');
    const merchantId = BigInt(arg);
    const apply = process.argv.includes('--apply');
    const app = await core_1.NestFactory.createApplicationContext(app_module_1.AppModule, { logger: ['error', 'warn'] });
    const db = app.get(catalog_prisma_service_1.CatalogPrismaService);
    const svc = app.get(order_apply_service_1.OrderApplyService);
    const cache = app.get(cache_service_1.CacheService);
    const prices = app.get(sell_price_service_1.SellPriceService);
    try {
        console.log('split-primary v3 (returned/cancelled included, rollup sync, diagnostics)');
        const oi = process.argv.indexOf('--order');
        if (oi >= 0 && /^\d+$/.test(process.argv[oi + 1] ?? '')) {
            const id = BigInt(process.argv[oi + 1]);
            const o = await db.order.findFirst({
                where: { id },
                select: {
                    id: true,
                    merchantId: true,
                    status: true,
                    type: true,
                    financeManaged: true,
                    feeProfileId: true,
                    primaryTotal: true,
                    liftTotal: true,
                    grandTotal: true,
                    finalTotal: true,
                    deletedAt: true,
                },
            });
            console.log(o ?? `order #${id} not found`);
            const lines = await db.orderItem.findMany({
                where: { orderId: id },
                orderBy: { id: 'asc' },
                select: { id: true, kind: true, skuId: true, qty: true, unitCost: true, unitPrice: true },
            });
            for (const l of lines) {
                console.log(`  line ${l.id} ${l.kind} sku ${l.skuId} x${l.qty} cost ${l.unitCost} price ${l.unitPrice}`);
            }
            return;
        }
        const orders = await db.order.findMany({
            where: {
                merchantId,
                deletedAt: null,
                financeManaged: true,
                feeProfileId: { not: null },
                type: { in: ['logistic', 'full_operation'] },
                items: { some: { kind: 'primary' } },
            },
            select: { ...SELECT, items: { select: { id: true, kind: true } } },
            orderBy: { id: 'asc' },
        });
        const multi = orders.filter((o) => o.items.filter((l) => l.kind === 'primary').length > 1);
        const everyMulti = await db.orderItem.groupBy({
            by: ['orderId'],
            where: { kind: 'primary', order: { merchantId } },
            _count: { _all: true },
            having: { orderId: { _count: { gt: 1 } } },
        });
        const matched = new Set(multi.map((o) => o.id.toString()));
        const unmatched = everyMulti.filter((g) => !matched.has(g.orderId.toString()));
        if (unmatched.length) {
            const rows = await db.order.findMany({
                where: { id: { in: unmatched.map((g) => g.orderId) } },
                select: {
                    id: true,
                    status: true,
                    type: true,
                    financeManaged: true,
                    feeProfileId: true,
                    deletedAt: true,
                },
            });
            console.log(`Multi-primary orders NOT in scope (${rows.length}):`);
            for (const r of rows) {
                const why = [];
                if (r.deletedAt)
                    why.push('deleted');
                if (!r.financeManaged)
                    why.push('finance_managed=0');
                if (r.feeProfileId === null)
                    why.push('no fee profile');
                if (r.type !== 'logistic' && r.type !== 'full_operation')
                    why.push(`type ${r.type}`);
                console.log(`  #${r.id} ${r.status} → ${why.join(', ') || 'unknown'}`);
            }
        }
        const plans = [];
        const skipped = [];
        for (const o of multi) {
            const lines = await db.orderItem.findMany({
                where: { orderId: o.id },
                orderBy: { id: 'asc' },
                select: {
                    id: true,
                    kind: true,
                    skuId: true,
                    qty: true,
                    unitCost: true,
                    sku: { select: { countryId: true } },
                },
            });
            const primaries = lines.filter((l) => l.kind === 'primary');
            const first = primaries[0];
            const priced = await prices.resolvePrimary(o.merchantKey, first.skuId, first.unitCost, first.sku.countryId);
            if (!priced.offered) {
                skipped.push(`#${o.id}: first line cannot be priced (${priced.reason})`);
                continue;
            }
            let newPrimary = priced.suggested.mul(first.qty);
            const hasUpSell = lines.some((l) => l.kind === 'up_sell');
            if (!hasUpSell && first.qty > 1) {
                const cfg = await db.productSellPrice.findFirst({
                    where: { merchantKey: o.merchantKey, skuId: first.skuId, active: true, deletedAt: null },
                    select: { sellPrice: true, upSellPrice: true },
                });
                if (cfg?.sellPrice && cfg.upSellPrice) {
                    newPrimary = cfg.sellPrice.add(cfg.upSellPrice.mul(first.qty - 1));
                }
            }
            newPrimary = r2(newPrimary);
            const final = o.finalTotal ?? o.grandTotal;
            if (newPrimary.gt(final)) {
                skipped.push(`#${o.id}: new primary ${newPrimary} exceeds final price ${final}`);
                continue;
            }
            const convert = [];
            for (const l of primaries.slice(1)) {
                const up = await prices.resolve(o.merchantKey, l.skuId, 'up_sell', l.unitCost, l.sku.countryId);
                convert.push({
                    id: l.id,
                    skuId: l.skuId,
                    qty: l.qty,
                    unitPrice: up.offered ? up.unitPrice : ZERO,
                });
            }
            plans.push({ order: o, keepId: first.id, convert, newPrimary, final });
        }
        const delivered = plans.filter((p) => p.order.status === 'delivered');
        console.log(`${apply ? 'APPLY' : 'DRY RUN'} — merchant #${merchantId}: ${multi.length} multi-primary order(s), ` +
            `${plans.length} to fix (${delivered.length} delivered → re-settle), ${skipped.length} skipped`);
        for (const p of plans) {
            console.log(`  #${p.order.id} ${p.order.status}: primary ${p.order.primaryTotal} → ${p.newPrimary}, ` +
                `lift → ${p.final.sub(p.newPrimary)}, final ${p.final} (unchanged), ` +
                `${p.convert.length} line(s) → cross-sell`);
        }
        for (const s of skipped)
            console.log(`  SKIP ${s}`);
        if (!apply) {
            console.log('\nNothing written. Re-run with --apply.');
            return;
        }
        for (const p of plans) {
            const o = p.order;
            await db.$transaction(async (tx) => {
                await tx.$queryRaw `SELECT id FROM orders WHERE id = ${o.id} FOR UPDATE`;
                const isDelivered = o.status === 'delivered';
                if (isDelivered) {
                    await svc.reverseFinance(tx, { ...o });
                    await tx.walletTxn.deleteMany({
                        where: { orderId: o.id, epoch: o.epoch, kind: 'order', status: 'rejected' },
                    });
                    await tx.orderPhaseApplied.deleteMany({
                        where: { orderId: o.id, epoch: o.epoch, phase: 'finance' },
                    });
                }
                for (const c of p.convert) {
                    const existing = await tx.orderItem.findFirst({
                        where: { orderId: o.id, skuId: c.skuId, kind: 'cross_sell' },
                        select: { id: true, qty: true, unitPrice: true },
                    });
                    if (existing) {
                        const qty = existing.qty + c.qty;
                        await tx.orderItem.update({
                            where: { id: existing.id },
                            data: { qty, lineTotal: (existing.unitPrice ?? ZERO).mul(qty) },
                        });
                        await tx.orderItem.delete({ where: { id: c.id } });
                    }
                    else {
                        await tx.orderItem.update({
                            where: { id: c.id },
                            data: { kind: 'cross_sell', unitPrice: c.unitPrice, lineTotal: c.unitPrice.mul(c.qty) },
                        });
                    }
                }
                const lines = await tx.orderItem.findMany({
                    where: { orderId: o.id },
                    select: { kind: true, qty: true, unitCost: true, unitPrice: true },
                });
                const t = (0, order_money_1.rollUp)(lines, p.newPrimary, o.deductCost);
                await tx.order.update({
                    where: { id: o.id },
                    data: {
                        primaryTotal: p.newPrimary,
                        primaryCostTotal: t.primaryCostTotal,
                        liftCostTotal: t.liftCostTotal,
                        freeGiftCost: t.freeGiftCost,
                        finalTotal: p.final,
                        liftTotal: p.final.sub(p.newPrimary),
                        grandTotal: p.final,
                    },
                });
                const fresh = await tx.order.findFirstOrThrow({ where: { id: o.id }, select: SELECT });
                if (isDelivered)
                    await svc.settleFinance(tx, fresh, null);
                else if (o.status !== 'returned' && o.status !== 'cancelled') {
                    await svc.refreshProjection(tx, fresh);
                }
                console.log(`fixed #${o.id}: primary ${p.newPrimary}, lift ${p.final.sub(p.newPrimary)}, final ${p.final}`);
            }, { timeout: 30_000 });
        }
        for (const p of plans)
            await cache.del((0, orders_cache_1.orderCacheKey)(p.order.id), (0, orders_cache_1.orderFinKey)(p.order.id));
        for (const ns of [orders_cache_1.ORDER_LIST_NS, orders_cache_1.ORDER_COUNTS_NS, wallet_cache_1.WALLET_LIST_NS, invoices_cache_1.INVOICES_LIST_NS, orders_cache_1.REPORTS_CACHE_NS]) {
            await cache.bumpVersion(ns);
        }
        await app.get(order_money_rollup_service_1.OrderMoneyRollupService).syncMany(plans.map((p) => p.order.id));
        for (const p of plans) {
            const v = await db.order.findFirstOrThrow({
                where: { id: p.order.id },
                select: { id: true, primaryTotal: true, liftTotal: true, finalTotal: true, grandTotal: true },
            });
            const prim = await db.orderItem.count({ where: { orderId: v.id, kind: 'primary' } });
            const ok = prim === 1 &&
                v.primaryTotal.add(v.liftTotal).equals(v.finalTotal ?? v.grandTotal) &&
                v.grandTotal.equals(p.final);
            console.log(`VERIFY #${v.id}: ${ok ? 'OK' : 'MISMATCH'} primary ${v.primaryTotal} + lift ${v.liftTotal} = final ${v.finalTotal} (primary lines: ${prim})`);
        }
        console.log('\nDone. Caches invalidated.');
    }
    finally {
        await app.close();
    }
}
main().catch((e) => {
    console.error(e);
    process.exit(1);
});
//# sourceMappingURL=split-primary-lines.js.map