"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const core_1 = require("@nestjs/core");
const generated_1 = require("../prisma/catalog/generated");
const app_module_1 = require("../app.module");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const order_apply_service_1 = require("../orders/order-apply.service");
const cache_service_1 = require("../cache/cache.service");
const activity_service_1 = require("../activity/activity.service");
const order_status_1 = require("../orders/order-status");
const drop_phases_1 = require("../orders/drop-phases");
const orders_cache_1 = require("../orders/orders.cache");
const wallet_cache_1 = require("../wallet/wallet.cache");
const invoices_cache_1 = require("../invoices/invoices.cache");
const D = generated_1.Prisma.Decimal;
const ZERO = new D(0);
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
    callCenterOn: true,
    logisticOn: true,
    financeSettledAt: true,
    marketerPrimaryNet: true,
    marketerLiftNet: true,
    companyLiftNet: true,
    feesTotal: true,
};
class Leave extends Error {
    kind;
    constructor(kind, message) {
        super(message);
        this.kind = kind;
    }
}
class DryRun extends Error {
}
function argOf(flag) {
    const i = process.argv.indexOf(flag);
    return i >= 0 ? process.argv[i + 1] : undefined;
}
async function main() {
    const userArg = argOf('--user');
    if (!userArg || !/^\d+$/.test(userArg))
        throw new Error('--user <merchantId> is required');
    const orderArg = argOf('--order');
    if (orderArg !== undefined && !/^\d+$/.test(orderArg))
        throw new Error('--order must be a numeric id');
    const userId = BigInt(userArg);
    const apply = process.argv.includes('--apply');
    const app = await core_1.NestFactory.createApplicationContext(app_module_1.AppModule, { logger: ['error', 'warn'] });
    const db = app.get(catalog_prisma_service_1.CatalogPrismaService);
    const svc = app.get(order_apply_service_1.OrderApplyService);
    const cache = app.get(cache_service_1.CacheService);
    const activity = app.get(activity_service_1.ActivityService);
    try {
        const candidates = await db.order.findMany({
            where: {
                merchantId: userId,
                deletedAt: null,
                financeSettledAt: { not: null },
                status: { in: ['confirmed', 'delivered'] },
                payment: { not: 'refunded' },
                liftTotal: { gt: 0 },
                ...(orderArg ? { id: BigInt(orderArg) } : {}),
            },
            select: SELECT,
            orderBy: { id: 'asc' },
        });
        const scope = candidates.filter((o) => (0, order_status_1.isBillingPoint)((0, drop_phases_1.machineType)(o.type, (0, drop_phases_1.phasesOf)(o)), o.status));
        console.log(`${apply ? 'APPLY' : 'DRY RUN (nothing is written)'} — merchant ${userId}: ` +
            `${scope.length} settled order(s) with up/cross-sell lines to examine ` +
            `(${candidates.length - scope.length} not at their billing point, ignored)`);
        const fixed = [];
        const unchanged = [];
        const failed = [];
        let commissionDelta = ZERO;
        for (const o of scope) {
            try {
                await db.$transaction(async (tx) => {
                    await tx.$queryRaw `SELECT id FROM orders WHERE id = ${o.id} FOR UPDATE`;
                    const cur = await tx.order.findFirstOrThrow({ where: { id: o.id }, select: SELECT });
                    if (cur.financeSettledAt === null ||
                        cur.epoch !== o.epoch ||
                        cur.payment === 'refunded' ||
                        !(0, order_status_1.isBillingPoint)((0, drop_phases_1.machineType)(cur.type, (0, drop_phases_1.phasesOf)(cur)), cur.status)) {
                        throw new Leave('unchanged', 'changed while the command was running');
                    }
                    const liftFeeWhere = {
                        orderId: o.id,
                        epoch: cur.epoch,
                        feeKey: { in: ['order.upsell', 'order.crosssell'] },
                    };
                    const feeBefore = (await tx.orderFee.aggregate({ where: liftFeeWhere, _sum: { amount: true } }))._sum.amount ?? ZERO;
                    const items = await tx.orderItem.findMany({ where: { orderId: o.id }, select: { kind: true, qty: true } });
                    const qty = (k) => items.filter((i) => i.kind === k).reduce((s, i) => s + i.qty, 0);
                    const ctx = { ...cur };
                    await svc.accrueUnitFee(tx, ctx, 'order.upsell', qty('up_sell'));
                    await svc.accrueUnitFee(tx, ctx, 'order.crosssell', qty('cross_sell'));
                    const feeAfter = (await tx.orderFee.aggregate({ where: liftFeeWhere, _sum: { amount: true } }))._sum.amount ?? ZERO;
                    const feeAdded = feeAfter.sub(feeBefore);
                    if (feeAdded.isZero())
                        throw new Leave('unchanged', 'unit fee already correct');
                    const payoutBefore = await tx.walletTxn.findFirst({
                        where: { orderId: o.id, epoch: cur.epoch, kind: 'order', status: 'approved' },
                        select: { grossSrc: true },
                    });
                    await svc.reverseFinance(tx, ctx);
                    await tx.walletTxn.deleteMany({
                        where: { orderId: o.id, epoch: cur.epoch, kind: 'order', status: 'rejected' },
                    });
                    await tx.orderPhaseApplied.deleteMany({
                        where: { orderId: o.id, epoch: cur.epoch, phase: 'finance' },
                    });
                    const fresh = await tx.order.findFirstOrThrow({ where: { id: o.id }, select: SELECT });
                    await svc.settleFinance(tx, fresh, null);
                    const after = await tx.order.findFirstOrThrow({ where: { id: o.id }, select: SELECT });
                    const payoutAfter = await tx.walletTxn.findFirst({
                        where: { orderId: o.id, epoch: cur.epoch, kind: 'order', status: 'approved' },
                        select: { grossSrc: true },
                    });
                    const primaryOk = (after.marketerPrimaryNet ?? ZERO).equals(cur.marketerPrimaryNet ?? ZERO);
                    const feesOk = (after.feesTotal ?? ZERO).equals((cur.feesTotal ?? ZERO).add(feeAdded));
                    if (!primaryOk || !feesOk) {
                        throw new Leave('rolled-back', `primary net ${cur.marketerPrimaryNet} → ${after.marketerPrimaryNet}, fees ${cur.feesTotal} + ${feeAdded} → ${after.feesTotal} ` +
                            `(more than the new unit fee moved)`);
                    }
                    const before = payoutBefore?.grossSrc ?? ZERO;
                    const now = payoutAfter?.grossSrc ?? ZERO;
                    commissionDelta = commissionDelta.add(now.sub(before));
                    console.log(`  #${o.id} ${cur.type}/${cur.status} ${cur.currencyCode}: ` +
                        `${qty('up_sell')} up + ${qty('cross_sell')} cross → unit fee +${feeAdded.toFixed(2)}; ` +
                        `payout ${before.toFixed(2)} → ${now.toFixed(2)} (${now.sub(before).toFixed(2)}); total fees ${cur.feesTotal ?? 0} → ${after.feesTotal}`);
                    if (!apply)
                        throw new DryRun();
                    fixed.push(o.id);
                }, { timeout: 30_000 });
                if (apply) {
                    await activity.recordCritical({
                        action: 'order.resettled',
                        entityType: 'order',
                        entityId: o.id,
                        entityLabel: String(o.id),
                        summary: `Order ${o.id} re-settled by CLI — missing up-sell/cross-sell unit fee charged`,
                        actorId: null,
                        actorLabel: 'CLI orders:resettle-unit-fees',
                    });
                }
            }
            catch (e) {
                if (e instanceof DryRun) {
                    fixed.push(o.id);
                }
                else if (e instanceof Leave && e.kind === 'unchanged') {
                    unchanged.push(o.id);
                }
                else {
                    failed.push([o.id, e.message]);
                    console.error(`  SKIPPED #${o.id} (rolled back): ${e.message}`);
                }
            }
        }
        console.log(`\n${apply ? 'Re-settled' : 'WOULD re-settle'}: ${fixed.length} order(s). ` +
            `Already correct: ${unchanged.length}. Refused/failed (untouched): ${failed.length}.` +
            `\nPayout change on the re-settled orders (mixed currencies summed raw): ${commissionDelta.toFixed(2)}`);
        if (failed.length)
            console.log(`Untouched: ${failed.map(([id]) => id).join(', ')}`);
        if (apply && fixed.length) {
            for (const id of fixed)
                await cache.del((0, orders_cache_1.orderCacheKey)(id), (0, orders_cache_1.orderFinKey)(id));
            for (const ns of [orders_cache_1.ORDER_LIST_NS, orders_cache_1.ORDER_COUNTS_NS, wallet_cache_1.WALLET_LIST_NS, invoices_cache_1.INVOICES_LIST_NS, orders_cache_1.REPORTS_CACHE_NS]) {
                await cache.bumpVersion(ns);
            }
            console.log('Caches invalidated. Run `npm run wallet:recalc -- --user ' + userId + '` to audit the wallet.');
        }
        else if (!apply) {
            console.log('\nNothing written. Re-run with --apply to commit.');
        }
    }
    finally {
        await app.close();
    }
}
main().catch((e) => {
    console.error(e);
    process.exit(1);
});
//# sourceMappingURL=resettle-unit-fees.js.map