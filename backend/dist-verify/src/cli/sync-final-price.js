"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const core_1 = require("@nestjs/core");
const app_module_1 = require("../app.module");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const order_apply_service_1 = require("../orders/order-apply.service");
const cache_service_1 = require("../cache/cache.service");
const orders_cache_1 = require("../orders/orders.cache");
const order_money_rollup_service_1 = require("../orders/order-money-rollup.service");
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
    try {
        const all = await db.order.findMany({
            where: {
                merchantId,
                deletedAt: null,
                financeManaged: true,
                feeProfileId: { not: null },
                type: { in: ['logistic', 'full_operation'] },
                status: { notIn: ['cancelled', 'returned'] },
                finalTotal: { not: null },
            },
            select: SELECT,
            orderBy: { id: 'asc' },
        });
        const orders = all.filter((o) => o.finalTotal !== null &&
            o.finalTotal.greaterThanOrEqualTo(o.primaryTotal) &&
            !o.primaryTotal.add(o.liftTotal).equals(o.finalTotal));
        const delivered = orders.filter((o) => o.status === 'delivered');
        console.log(`${apply ? 'APPLY' : 'DRY RUN'} — merchant #${merchantId}: ${orders.length} order(s) ` +
            `(${delivered.length} delivered → re-settle, ${orders.length - delivered.length} open → projection)`);
        for (const o of orders) {
            console.log(`  #${o.id} ${o.status}  primary ${o.primaryTotal} + lift ${o.liftTotal}  → final ${o.finalTotal}`);
        }
        if (!apply) {
            console.log('\nNothing written. Re-run with --apply.');
            return;
        }
        for (const o of orders) {
            const final = o.finalTotal;
            const newLift = final.sub(o.primaryTotal);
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
                await tx.order.update({
                    where: { id: o.id },
                    data: { liftTotal: newLift, grandTotal: final },
                });
                const fresh = await tx.order.findFirstOrThrow({ where: { id: o.id }, select: SELECT });
                if (isDelivered) {
                    await svc.settleFinance(tx, fresh, null);
                }
                else {
                    await svc.refreshProjection(tx, fresh);
                }
                console.log(`fixed #${o.id}: lift ${o.liftTotal} → ${newLift}`);
            }, { timeout: 30_000 });
        }
        for (const o of orders)
            await cache.del((0, orders_cache_1.orderCacheKey)(o.id), (0, orders_cache_1.orderFinKey)(o.id));
        for (const ns of [orders_cache_1.ORDER_LIST_NS, orders_cache_1.ORDER_COUNTS_NS, wallet_cache_1.WALLET_LIST_NS, invoices_cache_1.INVOICES_LIST_NS, orders_cache_1.REPORTS_CACHE_NS]) {
            await cache.bumpVersion(ns);
        }
        await app.get(order_money_rollup_service_1.OrderMoneyRollupService).syncMany(orders.map((o) => o.id));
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
//# sourceMappingURL=sync-final-price.js.map