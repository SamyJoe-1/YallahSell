"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const core_1 = require("@nestjs/core");
const app_module_1 = require("../app.module");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const order_money_rollup_service_1 = require("../orders/order-money-rollup.service");
const order_money_summary_1 = require("../orders/order-money-summary");
async function main() {
    const app = await core_1.NestFactory.createApplicationContext(app_module_1.AppModule, { logger: ['error'] });
    const db = app.get(catalog_prisma_service_1.CatalogPrismaService);
    const rollup = app.get(order_money_rollup_service_1.OrderMoneyRollupService);
    const sym = (c) => c;
    let bad = 0;
    let checked = 0;
    const live = async (where) => {
        const g = await db.order.groupBy({
            by: ['status', 'currencyCode', 'exchangeRate', 'financeManaged', 'payment'],
            where: { deletedAt: null, ...where },
            _count: { _all: true },
            _sum: {
                grandTotal: true, primaryCostTotal: true, liftCostTotal: true,
                freeGiftCost: true, deliveryFee: true, callcenterFee: true,
                rtoFee: true, feesTotal: true,
            },
        });
        return (0, order_money_summary_1.foldMoneySummary)(g.map((x) => ({
            status: x.status,
            currencyCode: x.currencyCode,
            exchangeRate: x.exchangeRate,
            count: x._count._all,
            awaitingPayment: x.status === 'delivered' && x.financeManaged && x.payment === 'unpaid',
            ...x._sum,
        })), sym);
    };
    const check = async (label, where, scope) => {
        const a = JSON.stringify(await live(where));
        const b = JSON.stringify((0, order_money_summary_1.foldRollup)(await rollup.groups(scope), sym));
        checked++;
        if (a !== b) {
            bad++;
            console.log(`MISMATCH ${label}\n  live  ${a}\n  rollup ${b}`);
        }
    };
    await check('all', {}, {});
    const countries = await db.order.findMany({ distinct: ['countryId'], select: { countryId: true }, where: { deletedAt: null } });
    for (const c of countries)
        await check(`country ${c.countryId}`, { countryId: c.countryId }, { countryId: c.countryId });
    const merchants = await db.order.findMany({ distinct: ['merchantId'], select: { merchantId: true }, where: { deletedAt: null }, take: 25 });
    for (const m of merchants)
        await check(`merchant ${m.merchantId}`, { merchantId: m.merchantId }, { merchantId: m.merchantId });
    await check('unassigned', { agentId: null }, { unassigned: true });
    for (const t of ['call_center', 'drop_shipping', 'logistic', 'full_operation']) {
        await check(`type ${t}`, { type: t }, { type: t });
    }
    const now = new Date();
    const from = new Date(now.getFullYear(), now.getMonth(), 1);
    const to = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    await check('this month', { createdAt: { gte: from, lt: to } }, { fromDay: (0, order_money_rollup_service_1.localDay)(from), toDay: (0, order_money_rollup_service_1.localDay)(to) });
    console.log(`order-money verify: ${checked} scope(s), ${bad} mismatch(es)`);
    await app.close();
    process.exit(bad ? 1 : 0);
}
main().catch((e) => {
    console.error(e);
    process.exit(1);
});
//# sourceMappingURL=order-money-verify.js.map