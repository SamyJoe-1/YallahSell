"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const core_1 = require("@nestjs/core");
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
    payment: true,
    currencyCode: true,
    exchangeRate: true,
};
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
        const profiles = await db.profileFee.findMany({
            where: { payment: true },
            select: { id: true },
        });
        const orders = await db.order.findMany({
            where: {
                merchantId: userId,
                deletedAt: null,
                financeManaged: false,
                type: { in: ['logistic', 'full_operation'] },
                feeProfileId: { in: profiles.map((p) => p.id) },
            },
            select: SELECT,
            orderBy: { id: 'asc' },
        });
        const delivered = orders.filter((o) => o.status === 'delivered');
        const rest = orders.filter((o) => o.status !== 'delivered');
        console.log(`${apply ? 'APPLY' : 'DRY RUN'} — user ${userId}: ${orders.length} order(s) in scope ` +
            `(${delivered.length} delivered → re-settle, ${rest.length} other → flag flip)`);
        for (const o of orders) {
            console.log(`  #${o.id}  ${o.type}  ${o.status}  epoch ${o.epoch}  total ${o.primaryTotal}`);
        }
        if (!apply) {
            console.log('\nNothing written. Re-run with --apply.');
            return;
        }
        for (const o of rest) {
            await db.$transaction(async (tx) => {
                await tx.order.update({ where: { id: o.id }, data: { financeManaged: true } });
                const ctx = { ...o, financeManaged: true };
                await svc.refreshProjection(tx, ctx);
            });
            console.log(`flagged #${o.id} (${o.status})`);
        }
        for (const o of delivered) {
            await db.$transaction(async (tx) => {
                await tx.$queryRaw `SELECT id FROM orders WHERE id = ${o.id} FOR UPDATE`;
                const ctxOld = { ...o };
                await svc.reverseFinance(tx, ctxOld);
                await tx.walletTxn.deleteMany({
                    where: { orderId: o.id, epoch: o.epoch, kind: 'order', status: 'rejected' },
                });
                await tx.orderPhaseApplied.deleteMany({
                    where: { orderId: o.id, epoch: o.epoch, phase: 'finance' },
                });
                await tx.order.update({ where: { id: o.id }, data: { financeManaged: true } });
                const fresh = await tx.order.findFirstOrThrow({
                    where: { id: o.id },
                    select: SELECT,
                });
                await svc.settleFinance(tx, fresh, null);
                const after = await tx.order.findFirstOrThrow({
                    where: { id: o.id },
                    select: { marketerPrimaryNet: true, feesTotal: true },
                });
                console.log(`re-settled #${o.id}: primaryNet ${after.marketerPrimaryNet} − fees ${after.feesTotal}`);
            }, { timeout: 30_000 });
        }
        for (const o of orders)
            await cache.del((0, orders_cache_1.orderCacheKey)(o.id), (0, orders_cache_1.orderFinKey)(o.id));
        for (const ns of [orders_cache_1.ORDER_LIST_NS, orders_cache_1.ORDER_COUNTS_NS, wallet_cache_1.WALLET_LIST_NS, invoices_cache_1.INVOICES_LIST_NS, orders_cache_1.REPORTS_CACHE_NS]) {
            await cache.bumpVersion(ns);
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
//# sourceMappingURL=recalc-finance.js.map