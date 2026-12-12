"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const core_1 = require("@nestjs/core");
const app_module_1 = require("../app.module");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const order_apply_service_1 = require("../orders/order-apply.service");
const cache_service_1 = require("../cache/cache.service");
const orders_cache_1 = require("../orders/orders.cache");
const wallet_cache_1 = require("../wallet/wallet.cache");
const invoices_cache_1 = require("../invoices/invoices.cache");
const argOf = (name) => {
    const i = process.argv.indexOf(name);
    return i === -1 ? undefined : process.argv[i + 1];
};
const PRE_CONFIRM = ['pending', 'processing', 'no_answer', 'duplicated', 'delayed'];
const FINAL = ['delivered', 'returned', 'cancelled'];
async function main() {
    const userArg = argOf('--user');
    if (!userArg || !/^\d+$/.test(userArg))
        throw new Error('--user <merchant id> required');
    const apply = process.argv.includes('--apply');
    const app = await core_1.NestFactory.createApplicationContext(app_module_1.AppModule, { logger: ['error', 'warn'] });
    const db = app.get(catalog_prisma_service_1.CatalogPrismaService);
    const svc = app.get(order_apply_service_1.OrderApplyService);
    const cache = app.get(cache_service_1.CacheService);
    try {
        const found = await db.order.findMany({
            where: {
                merchantId: BigInt(userArg),
                deletedAt: null,
                integrationId: { not: null },
                feeProfileId: { not: null },
            },
            select: { id: true, status: true, type: true, countryId: true, feeProfileId: true, integrationId: true },
            orderBy: { id: 'asc' },
        });
        const integs = await db.integration.findMany({
            where: { id: { in: [...new Set(found.map((o) => o.integrationId))] } },
            select: { id: true, feeProfileId: true, feeProfile: { select: { countryId: true, operation: true } } },
        });
        const integ = new Map(integs.map((i) => [i.id, i]));
        const todo = [];
        for (const o of found) {
            const i = integ.get(o.integrationId);
            if (!i || i.feeProfileId === o.feeProfileId)
                continue;
            const tag = `#${o.id} ${o.status}  profile ${o.feeProfileId} -> ${i.feeProfileId}`;
            if (i.feeProfile.countryId !== o.countryId || i.feeProfile.operation !== o.type) {
                console.log(`  SKIP ${tag}  (connection profile is for another country/operation)`);
            }
            else if (FINAL.includes(o.status)) {
                console.log(`  SKIP ${tag}  (${o.status} — fix by hand)`);
            }
            else {
                console.log(`  ${tag}${PRE_CONFIRM.includes(o.status) ? '' : '  (re-book fee + re-settle)'}`);
                todo.push(o);
            }
        }
        console.log(`\n${apply ? 'APPLY' : 'DRY RUN'} — merchant ${userArg}: ${todo.length} order(s) to fix.`);
        if (!apply || todo.length === 0) {
            if (!apply)
                console.log('Nothing written. Re-run with --apply.');
            return;
        }
        for (const o of todo) {
            const newProfileId = integ.get(o.integrationId).feeProfileId;
            const rebook = !PRE_CONFIRM.includes(o.status);
            await db.$transaction(async (tx) => {
                await tx.$queryRaw `SELECT id FROM orders WHERE id = ${o.id} FOR UPDATE`;
                const cur = await tx.order.findFirstOrThrow({ where: { id: o.id } });
                if (cur.status !== o.status || cur.feeProfileId !== o.feeProfileId) {
                    console.log(`#${o.id} changed while running — skipped`);
                    return;
                }
                if (rebook) {
                    await svc.reverseFinance(tx, { ...cur });
                    await tx.walletTxn.deleteMany({
                        where: { orderId: o.id, epoch: cur.epoch, kind: 'order', status: 'rejected' },
                    });
                    await tx.orderPhaseApplied.deleteMany({
                        where: { orderId: o.id, epoch: cur.epoch, phase: 'finance' },
                    });
                }
                await tx.order.update({ where: { id: o.id }, data: { feeProfileId: newProfileId } });
                if (rebook) {
                    const fresh = (await tx.order.findFirstOrThrow({ where: { id: o.id } }));
                    await svc.accrueFee(tx, fresh, 'order.confirmed');
                    await svc.settleFinance(tx, fresh, null);
                    const after = await tx.order.findFirstOrThrow({ where: { id: o.id }, select: { feesTotal: true } });
                    console.log(`#${o.id} done: feesTotal ${after.feesTotal}`);
                }
                else {
                    console.log(`#${o.id} repointed`);
                }
            }, { timeout: 30_000 });
        }
        for (const o of todo)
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
//# sourceMappingURL=repoint-fee-profile.js.map