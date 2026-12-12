"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const core_1 = require("@nestjs/core");
const generated_1 = require("../prisma/catalog/generated");
const app_module_1 = require("../app.module");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const order_apply_service_1 = require("../orders/order-apply.service");
const cache_service_1 = require("../cache/cache.service");
const orders_cache_1 = require("./../orders/orders.cache");
const wallet_cache_1 = require("../wallet/wallet.cache");
const invoices_cache_1 = require("../invoices/invoices.cache");
const SELECT = {
    id: true,
    epoch: true,
    type: true,
    status: true,
    merchantId: true,
    countryId: true,
    stockManaged: true,
    financeManaged: true,
    deductCost: true,
    feeFree: true,
    feePayerId: true,
    feeProfileId: true,
    primaryTotal: true,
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
class NoChange extends Error {
}
async function main() {
    const userArg = process.argv[process.argv.indexOf('--user') + 1];
    if (!userArg || !/^\d+$/.test(userArg))
        throw new Error('--user <id> required');
    const userId = BigInt(userArg);
    const apply = process.argv.includes('--apply');
    const app = await core_1.NestFactory.createApplicationContext(app_module_1.AppModule, {
        logger: ['error', 'warn'],
    });
    const db = app.get(catalog_prisma_service_1.CatalogPrismaService);
    const svc = app.get(order_apply_service_1.OrderApplyService);
    const cache = app.get(cache_service_1.CacheService);
    try {
        const base = {
            merchantId: userId,
            deletedAt: null,
            financeManaged: true,
            liftTotal: { gt: 0 },
        };
        const settled = await db.order.findMany({
            where: {
                ...base,
                status: 'delivered',
                financeSettledAt: { not: null },
            },
            select: SELECT,
            orderBy: { id: 'asc' },
        });
        const open = await db.order.findMany({
            where: { ...base, status: { in: ['confirmed', 'wfd', 'dip'] } },
            select: SELECT,
            orderBy: { id: 'asc' },
        });
        console.log(`${apply ? 'APPLY' : 'DRY RUN'} — user ${userId}: ${settled.length} settled order(s) to re-settle, ` +
            `${open.length} open order(s) to refresh`);
        let oldSum = 0;
        let deltaSum = 0;
        for (const o of settled) {
            const c = Number(o.companyLiftNet ?? 0);
            oldSum += c;
            const items = await db.orderItem.findMany({
                where: { orderId: o.id },
                select: { kind: true, qty: true, unitCost: true, unitPrice: true },
            });
            const qty = (k) => items.filter((i) => i.kind === k).reduce((n, i) => n + i.qty, 0);
            const lineSum = (k, f) => items.filter((i) => i.kind === k).reduce((n, i) => n.add(f(i)), new generated_1.Prisma.Decimal(0));
            const liftTotal = lineSum('up_sell', (i) => (i.unitPrice ?? new generated_1.Prisma.Decimal(0)).mul(i.qty)).add(lineSum('cross_sell', (i) => (i.unitPrice ?? new generated_1.Prisma.Decimal(0)).mul(i.qty)));
            const liftCost = lineSum('up_sell', (i) => i.unitCost.mul(i.qty)).add(lineSum('cross_sell', (i) => i.unitCost.mul(i.qty)));
            const giftCost = lineSum('free_gift', (i) => i.unitCost.mul(i.qty));
            const liftRaw = liftTotal.sub(liftCost).sub(giftCost);
            const liftNetAfter = liftRaw.isNegative() ? new generated_1.Prisma.Decimal(0) : liftRaw;
            const profileId = await svc.unitFeeProfileId(db, { ...o });
            const prof = profileId === null ? null : await db.profileFee.findUnique({ where: { id: profileId }, select: { details: true } });
            const cc = (prof?.details ?? {}).call_center ?? {};
            const rateUp = cc['order.upsell'];
            const rateCross = cc['order.crosssell'];
            const feeShould = new generated_1.Prisma.Decimal(rateUp ?? 0).mul(qty('up_sell')).add(new generated_1.Prisma.Decimal(rateCross ?? 0).mul(qty('cross_sell')));
            const feePresent = (await db.orderFee.aggregate({
                where: { orderId: o.id, epoch: o.epoch, feeKey: { in: ['order.upsell', 'order.crosssell'] } },
                _sum: { amount: true },
            }))._sum.amount ?? new generated_1.Prisma.Decimal(0);
            const feeAdd = feeShould.sub(feePresent);
            const txn = await db.walletTxn.findFirst({
                where: { orderId: o.id, epoch: o.epoch, kind: 'order', status: 'approved' },
                select: { grossSrc: true },
            });
            const now = txn?.grossSrc ?? new generated_1.Prisma.Decimal(0);
            const after = (o.marketerPrimaryNet ?? new generated_1.Prisma.Decimal(0))
                .add(liftNetAfter)
                .sub((o.feesTotal ?? new generated_1.Prisma.Decimal(0)).add(feeAdd));
            deltaSum += Number(after.sub(now));
            console.log(`  #${o.id}  ${o.currencyCode}  commission now ${now.toFixed(2)} → after ${after.toFixed(2)} (${after.sub(now).isNegative() ? '' : '+'}${after.sub(now).toFixed(2)})` +
                `  | lift to merchant ${Number(o.marketerLiftNet ?? 0).toFixed(2)} → ${liftNetAfter.toFixed(2)}, company share ${c.toFixed(2)} → 0.00` +
                `  | up/cross-sell fee: ${qty('up_sell')} up + ${qty('cross_sell')} cross, rate ${rateUp ?? 'NONE'}/${rateCross ?? 'NONE'}, ` +
                `charged ${feePresent.toFixed(2)}, should be ${feeShould.toFixed(2)} → add ${feeAdd.toFixed(2)}`);
        }
        console.log(`  company lift share to hand back (mixed currencies summed raw): ${oldSum.toFixed(2)}`);
        console.log(`  total commission change for this user (mixed currencies summed raw): ${deltaSum.toFixed(2)}`);
        if (!apply) {
            console.log('\nNothing written. Re-run with --apply.');
            return;
        }
        for (const o of open) {
            await db.$transaction(async (tx) => {
                await svc.refreshProjection(tx, { ...o });
            });
            console.log(`refreshed projection #${o.id} (${o.status})`);
        }
        const skipped = [];
        const unchanged = [];
        for (const o of settled) {
            try {
                await db.$transaction(async (tx) => {
                    await tx.$queryRaw `SELECT id FROM orders WHERE id = ${o.id} FOR UPDATE`;
                    const liftFeeWhere = {
                        orderId: o.id,
                        epoch: o.epoch,
                        feeKey: { in: ['order.upsell', 'order.crosssell'] },
                    };
                    const feeBefore = (await tx.orderFee.aggregate({ where: liftFeeWhere, _sum: { amount: true } }))._sum.amount ?? new generated_1.Prisma.Decimal(0);
                    const items = await tx.orderItem.findMany({
                        where: { orderId: o.id },
                        select: { kind: true, qty: true },
                    });
                    const qty = (k) => items.filter((i) => i.kind === k).reduce((s, i) => s + i.qty, 0);
                    const ctx = { ...o };
                    await svc.accrueUnitFee(tx, ctx, 'order.upsell', qty('up_sell'));
                    await svc.accrueUnitFee(tx, ctx, 'order.crosssell', qty('cross_sell'));
                    const feeAfter = (await tx.orderFee.aggregate({ where: liftFeeWhere, _sum: { amount: true } }))._sum.amount ?? new generated_1.Prisma.Decimal(0);
                    const feeAdded = feeAfter.sub(feeBefore);
                    if (feeAdded.isZero() && (o.companyLiftNet ?? new generated_1.Prisma.Decimal(0)).isZero()) {
                        unchanged.push(o.id);
                        throw new NoChange();
                    }
                    await svc.reverseFinance(tx, { ...o });
                    await tx.walletTxn.deleteMany({
                        where: { orderId: o.id, epoch: o.epoch, kind: 'order', status: 'rejected' },
                    });
                    await tx.orderPhaseApplied.deleteMany({
                        where: { orderId: o.id, epoch: o.epoch, phase: 'finance' },
                    });
                    const fresh = await tx.order.findFirstOrThrow({
                        where: { id: o.id },
                        select: SELECT,
                    });
                    await svc.settleFinance(tx, fresh, null);
                    const after = await tx.order.findFirstOrThrow({
                        where: { id: o.id },
                        select: SELECT,
                    });
                    if (!after.marketerPrimaryNet?.equals(o.marketerPrimaryNet ?? 0) ||
                        !after.feesTotal?.equals((o.feesTotal ?? new generated_1.Prisma.Decimal(0)).add(feeAdded))) {
                        throw new Error(`primary net / fees changed beyond the new up/cross-sell fee (${o.marketerPrimaryNet} → ${after.marketerPrimaryNet}, ` +
                            `fees ${o.feesTotal} + ${feeAdded} → ${after.feesTotal})`);
                    }
                    console.log(`re-settled #${o.id}: lift ${o.marketerLiftNet} → ${after.marketerLiftNet}, company ${after.companyLiftNet}, ` +
                        `up/cross-sell fee +${feeAdded}, total fees ${after.feesTotal}`);
                }, { timeout: 30_000 });
            }
            catch (e) {
                if (e instanceof NoChange)
                    continue;
                skipped.push(o.id);
                console.error(`SKIPPED #${o.id} (rolled back): ${e.message}`);
            }
        }
        for (const o of [...settled, ...open])
            await cache.del((0, orders_cache_1.orderCacheKey)(o.id), (0, orders_cache_1.orderFinKey)(o.id));
        for (const ns of [orders_cache_1.ORDER_LIST_NS, orders_cache_1.ORDER_COUNTS_NS, wallet_cache_1.WALLET_LIST_NS, invoices_cache_1.INVOICES_LIST_NS, orders_cache_1.REPORTS_CACHE_NS]) {
            await cache.bumpVersion(ns);
        }
        console.log(`\nDone. Caches invalidated. Left alone (nothing to change): ${unchanged.length}.${skipped.length ? ` Skipped (rolled back): ${skipped.join(', ')}` : ''}`);
    }
    finally {
        await app.close();
    }
}
main().catch((e) => {
    console.error(e);
    process.exit(1);
});
//# sourceMappingURL=resettle-lift.js.map