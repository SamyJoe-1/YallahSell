"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const core_1 = require("@nestjs/core");
const app_module_1 = require("../app.module");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const order_apply_service_1 = require("../orders/order-apply.service");
const cache_service_1 = require("../cache/cache.service");
const sell_price_service_1 = require("../pricing/sell-price.service");
const storefront_publisher_service_1 = require("../cache-admin/storefront-publisher.service");
const order_money_1 = require("../orders/order-money");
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
function arg(name) {
    const i = process.argv.indexOf(`--${name}`);
    return i >= 0 ? process.argv[i + 1] : undefined;
}
async function main() {
    const merchantArg = arg('merchant');
    if (!merchantArg || !/^\d+$/.test(merchantArg))
        throw new Error('--merchant <id> required');
    const merchantId = BigInt(merchantArg);
    const mode = (arg('mode') ?? 'opened').toLowerCase();
    if (mode !== 'opened' && mode !== 'selective')
        throw new Error('--mode opened | selective');
    const apply = process.argv.includes('--apply');
    const skipSkus = process.argv.includes('--skip-skus');
    const skipOrders = process.argv.includes('--skip-orders');
    const app = await core_1.NestFactory.createApplicationContext(app_module_1.AppModule, { logger: ['error', 'warn'] });
    const db = app.get(catalog_prisma_service_1.CatalogPrismaService);
    const svc = app.get(order_apply_service_1.OrderApplyService);
    const cache = app.get(cache_service_1.CacheService);
    try {
        console.log(`${apply ? 'APPLY' : 'DRY RUN'} — merchant #${merchantId}\n`);
        if (!skipSkus) {
            const skus = await db.productSku.findMany({
                where: { merchantId, deletedAt: null, NOT: { crossSellMode: mode } },
                select: { id: true },
            });
            console.log(`[SKUs] ${skus.length} to switch → ${mode}`);
            if (apply && skus.length) {
                const ids = skus.map((s) => s.id);
                await db.productSku.updateMany({ where: { id: { in: ids } }, data: { crossSellMode: mode } });
                await app.get(sell_price_service_1.SellPriceService).invalidateMany(merchantId, ids);
                await Promise.all(['catalog', 'admincount', 'export'].map((n) => cache.bumpVersion(n)));
                app.get(storefront_publisher_service_1.StorefrontPublisherService).publish(['catalog']);
            }
        }
        if (skipOrders)
            return;
        const profiles = await db.profileFee.findMany({
            where: { payment: true },
            select: { id: true, deductCost: true },
        });
        const profDeduct = new Map(profiles.map((p) => [p.id.toString(), p.deductCost]));
        const candidates = await db.order.findMany({
            where: {
                merchantId,
                deletedAt: null,
                type: { in: ['logistic', 'full_operation'] },
                feeProfileId: { in: profiles.map((p) => p.id) },
            },
            select: SELECT,
            orderBy: { id: 'asc' },
        });
        const orders = candidates.filter((o) => !o.financeManaged || o.deductCost !== profDeduct.get(o.feeProfileId.toString()));
        const delivered = orders.filter((o) => o.status === 'delivered');
        const rest = orders.filter((o) => o.status !== 'delivered');
        console.log(`[Orders] ${orders.length} out of sync (${delivered.length} delivered → reverse + re-settle, ` +
            `${rest.length} other → flags/rollups)`);
        for (const o of orders) {
            console.log(`  #${o.id} ${o.status} finance=${o.financeManaged ? 1 : 0} deduct=${o.deductCost ? 1 : 0} ` +
                `→ deduct=${profDeduct.get(o.feeProfileId.toString()) ? 1 : 0}`);
        }
        if (!apply) {
            console.log('\nNothing written. Re-run with --apply.');
            return;
        }
        const align = async (tx, id, deduct) => {
            const ord = await tx.order.findUniqueOrThrow({ where: { id }, select: { primaryTotal: true } });
            const lines = await tx.orderItem.findMany({
                where: { orderId: id },
                select: { kind: true, qty: true, unitCost: true, unitPrice: true },
            });
            const t = (0, order_money_1.rollUp)(lines, ord.primaryTotal, deduct);
            await tx.order.update({
                where: { id },
                data: {
                    financeManaged: true,
                    deductCost: deduct,
                    primaryCostTotal: t.primaryCostTotal,
                    liftTotal: t.liftTotal,
                    liftCostTotal: t.liftCostTotal,
                    freeGiftCost: t.freeGiftCost,
                },
            });
        };
        for (const o of rest) {
            const deduct = profDeduct.get(o.feeProfileId.toString()) ?? true;
            await db.$transaction(async (tx) => {
                await align(tx, o.id, deduct);
                await svc.refreshProjection(tx, { ...o, financeManaged: true, deductCost: deduct });
            });
            console.log(`aligned #${o.id} (${o.status})`);
        }
        for (const o of delivered) {
            const deduct = profDeduct.get(o.feeProfileId.toString()) ?? true;
            await db.$transaction(async (tx) => {
                await tx.$queryRaw `SELECT id FROM orders WHERE id = ${o.id} FOR UPDATE`;
                await svc.reverseFinance(tx, { ...o });
                await tx.walletTxn.deleteMany({
                    where: { orderId: o.id, epoch: o.epoch, kind: 'order', status: 'rejected' },
                });
                await tx.orderPhaseApplied.deleteMany({
                    where: { orderId: o.id, epoch: o.epoch, phase: 'finance' },
                });
                await align(tx, o.id, deduct);
                const fresh = await tx.order.findFirstOrThrow({ where: { id: o.id }, select: SELECT });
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
//# sourceMappingURL=fix-merchant-cost.js.map