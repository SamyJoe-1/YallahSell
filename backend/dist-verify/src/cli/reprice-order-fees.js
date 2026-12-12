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
const fee_options_1 = require("../finance/fee-options");
const drop_phases_1 = require("../orders/drop-phases");
const orders_cache_1 = require("../orders/orders.cache");
const wallet_cache_1 = require("../wallet/wallet.cache");
const invoices_cache_1 = require("../invoices/invoices.cache");
const D = generated_1.Prisma.Decimal;
const ZERO = new D(0);
const OPEN = ['pending', 'processing', 'no_answer', 'delayed', 'confirmed', 'wfd', 'dip'];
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
const CONTACT_CHANNEL = {
    'contact.call': 'phone',
    'contact.whatsapp': 'whatsapp',
    'contact.email': 'email',
};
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
        const scope = await db.order.findMany({
            where: {
                merchantId: userId,
                deletedAt: null,
                feeFree: false,
                feeProfileId: { not: null },
                status: { in: [...OPEN] },
                ...(orderArg ? { id: BigInt(orderArg) } : {}),
            },
            select: SELECT,
            orderBy: { id: 'asc' },
        });
        console.log(`${apply ? 'APPLY' : 'DRY RUN (nothing is written)'} — merchant ${userId}: ` +
            `${scope.length} open order(s) on a fee profile to examine`);
        const fixed = [];
        const unchanged = [];
        const failed = [];
        for (const o of scope) {
            try {
                await db.$transaction(async (tx) => {
                    await tx.$queryRaw `SELECT id FROM orders WHERE id = ${o.id} FOR UPDATE`;
                    const cur = await tx.order.findFirstOrThrow({ where: { id: o.id }, select: SELECT });
                    if (cur.epoch !== o.epoch ||
                        cur.feeProfileId !== o.feeProfileId ||
                        cur.feeFree ||
                        !OPEN.includes(cur.status)) {
                        throw new Leave('unchanged', 'changed while the command was running');
                    }
                    const profile = await tx.profileFee.findUnique({
                        where: { id: cur.feeProfileId },
                        select: { details: true },
                    });
                    const details = (profile?.details ?? null);
                    const fees = await tx.orderFee.findMany({ where: { orderId: o.id, epoch: cur.epoch } });
                    const items = await tx.orderItem.findMany({ where: { orderId: o.id }, select: { kind: true, qty: true } });
                    const qty = (k) => items.filter((i) => i.kind === k).reduce((s, i) => s + i.qty, 0);
                    const reachedConfirmed = ['confirmed', 'wfd', 'dip'].includes(cur.status);
                    const atBillingPoint = cur.status === 'confirmed' && (0, drop_phases_1.machineType)(cur.type, (0, drop_phases_1.phasesOf)(cur)) === 'call_center';
                    const want = new Map();
                    const rateOf = (key) => {
                        const opt = (0, fee_options_1.findFeeOption)(key);
                        const raw = opt ? details?.[opt.group]?.[key] : undefined;
                        return raw === undefined ? null : new D(raw);
                    };
                    const put = (key, mult) => {
                        const r = rateOf(key);
                        if (r && mult > 0)
                            want.set(key, r.mul(mult));
                    };
                    if (reachedConfirmed)
                        put('order.confirmed', 1);
                    if (atBillingPoint) {
                        put('order.upsell', qty('up_sell'));
                        put('order.crosssell', qty('cross_sell'));
                    }
                    for (const [key, channel] of Object.entries(CONTACT_CHANNEL)) {
                        const n = await tx.orderContact.count({
                            where: { orderId: o.id, epoch: cur.epoch, channel: channel },
                        });
                        put(key, n);
                        const old = fees.find((f) => f.feeKey === key);
                        if (old && n === 0 && rateOf(key) !== null) {
                            want.set(key, old.amount);
                            console.log(`  #${o.id} NOTE ${key}: profile rate ${rateOf(key)} but 0 contacts logged — row kept at ${old.amount}`);
                        }
                        else if (old && rateOf(key) === null) {
                            console.log(`  #${o.id} NOTE ${key}: profile no longer prices it — row removed`);
                        }
                    }
                    const have = new Map(fees.map((f) => [f.feeKey, f.amount]));
                    const keys = [...new Set([...have.keys(), ...want.keys()])];
                    const changes = [];
                    for (const key of keys) {
                        const from = have.get(key) ?? ZERO;
                        const to = want.get(key) ?? ZERO;
                        if (!from.equals(to) || have.has(key) !== want.has(key)) {
                            changes.push({ key, label: (0, fee_options_1.findFeeOption)(key)?.label ?? key, from, to });
                        }
                    }
                    if (changes.length === 0)
                        throw new Leave('unchanged', 'fees already match the profile');
                    await tx.orderFee.deleteMany({ where: { orderId: o.id, epoch: cur.epoch } });
                    if (want.size > 0) {
                        await tx.orderFee.createMany({
                            data: [...want].map(([key, amount]) => ({
                                orderId: o.id,
                                epoch: cur.epoch,
                                feeKey: key,
                                amount,
                                label: (0, fee_options_1.findFeeOption)(key)?.label ?? key,
                            })),
                        });
                    }
                    const delta = changes.reduce((s, c) => s.add(c.to.sub(c.from)), ZERO);
                    if (cur.financeSettledAt !== null) {
                        const ctx = { ...cur };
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
                        if (!(after.marketerPrimaryNet ?? ZERO).equals(cur.marketerPrimaryNet ?? ZERO)) {
                            throw new Leave('rolled-back', `primary net ${cur.marketerPrimaryNet} → ${after.marketerPrimaryNet} (more than the fees moved)`);
                        }
                    }
                    else if (cur.financeManaged) {
                        await svc.refreshProjection(tx, { ...cur });
                    }
                    console.log(`  #${o.id} ${cur.type}/${cur.status} ${cur.currencyCode}: ` +
                        changes.map((c) => `${c.label} ${c.from.toFixed(2)} → ${c.to.toFixed(2)}`).join(', ') +
                        `  (net ${delta.toFixed(2)})${cur.financeSettledAt !== null ? '  [re-settled]' : ''}`);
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
                        summary: `Order ${o.id} fees re-priced to the current fee-profile rates by CLI`,
                        actorId: null,
                        actorLabel: 'CLI orders:reprice-fees',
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
        console.log(`\n${apply ? 'Re-priced' : 'WOULD re-price'}: ${fixed.length} order(s). ` +
            `Already correct: ${unchanged.length}. Refused/failed (untouched): ${failed.length}.`);
        if (failed.length)
            console.log(`Untouched: ${failed.map(([id]) => id).join(', ')}`);
        if (!apply)
            console.log('Nothing written. Re-run with --apply.');
        if (apply && fixed.length) {
            for (const id of fixed)
                await cache.del((0, orders_cache_1.orderCacheKey)(id), (0, orders_cache_1.orderFinKey)(id));
            for (const ns of [orders_cache_1.ORDER_LIST_NS, orders_cache_1.ORDER_COUNTS_NS, wallet_cache_1.WALLET_LIST_NS, invoices_cache_1.INVOICES_LIST_NS, orders_cache_1.REPORTS_CACHE_NS]) {
                await cache.bumpVersion(ns);
            }
            console.log('Caches invalidated. Run `npm run wallet:recalc -- --user ' + userId + '` to audit the wallet.');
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
//# sourceMappingURL=reprice-order-fees.js.map