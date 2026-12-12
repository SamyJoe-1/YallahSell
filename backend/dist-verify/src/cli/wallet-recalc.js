"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const core_1 = require("@nestjs/core");
const generated_1 = require("../prisma/catalog/generated");
const app_module_1 = require("../app.module");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
const orders_cache_1 = require("../orders/orders.cache");
const wallet_cache_1 = require("../wallet/wallet.cache");
const wallet_service_1 = require("../wallet/wallet.service");
const invoices_cache_1 = require("../invoices/invoices.cache");
const D = generated_1.Prisma.Decimal;
async function main() {
    const userArg = process.argv[process.argv.indexOf('--user') + 1];
    if (!userArg || !/^\d+$/.test(userArg))
        throw new Error('--user <id> required');
    const userId = BigInt(userArg);
    const apply = process.argv.includes('--apply');
    const app = await core_1.NestFactory.createApplicationContext(app_module_1.AppModule, { logger: ['error', 'warn'] });
    const db = app.get(catalog_prisma_service_1.CatalogPrismaService);
    const cache = app.get(cache_service_1.CacheService);
    try {
        console.log(`${apply ? 'APPLY' : 'AUDIT'} — wallet of user ${userId}`);
        const orders = await db.order.findMany({
            where: { merchantId: userId, deletedAt: null, financeSettledAt: { not: null }, feePayerId: null },
            select: {
                id: true,
                type: true,
                status: true,
                epoch: true,
                currencyCode: true,
                feesTotal: true,
                deliveryFee: true,
                callcenterFee: true,
                rtoFee: true,
            },
            orderBy: { id: 'asc' },
        });
        const ledger = await db.orderLedger.groupBy({
            by: ['orderId', 'epoch'],
            where: { userId, account: 'fees', orderId: { in: orders.map((o) => o.id) } },
            _sum: { amount: true },
        });
        const ledgerFees = new Map(ledger.map((l) => [`${l.orderId}:${l.epoch}`, (l._sum.amount ?? new D(0)).negated()]));
        let shown = new D(0);
        const bad = [];
        for (const o of orders) {
            const snap = (o.feesTotal ?? new D(0)).add(o.deliveryFee).add(o.callcenterFee).add(o.rtoFee);
            shown = shown.add(snap);
            const inNet = o.type === 'drop_shipping' && o.status === 'delivered' ? o.deliveryFee.add(o.callcenterFee) : new D(0);
            const expectLedger = snap.sub(inNet);
            const got = ledgerFees.get(`${o.id}:${o.epoch}`) ?? new D(0);
            if (!got.equals(expectLedger)) {
                bad.push(`  #${o.id} ${o.type}/${o.status} ${o.currencyCode}: snapshot fees ${expectLedger} vs ledger ${got}`);
            }
        }
        console.log(`  settled orders: ${orders.length}; fees column total (mixed currencies summed raw): ${shown.toFixed(2)}`);
        if (bad.length) {
            console.log(`  ${bad.length} order(s) whose fees snapshot and ledger DISAGREE (re-settle them):`);
            bad.forEach((b) => console.log(b));
        }
        else {
            console.log('  every settled order: fees snapshot matches the ledger.');
        }
        const recon = await db.$queryRaw `
      SELECT o.id, o.currency_code cur, o.grand_total cod, t.gross_src commission,
             o.fees_total, o.delivery_fee, o.callcenter_fee, o.rto_fee,
             o.primary_cost_total, o.lift_cost_total, o.free_gift_cost,
             o.company_lift_net, o.marketer_lift_net, o.lift_total, o.finance_settled_at
        FROM wallet_txn t JOIN orders o ON o.id = t.order_id
       WHERE t.user_id = ${userId} AND t.kind = 'order' AND t.status = 'approved'
         AND o.status = 'delivered' AND o.payment = 'paid' AND o.type = 'drop_shipping'
         AND o.fee_payer_id IS NULL`;
        const off = [];
        for (const r of recon) {
            const n = (k) => new D(String(r[k] ?? 0));
            const fees = n('fees_total').add(n('delivery_fee')).add(n('callcenter_fee')).add(n('rto_fee'))
                .add(n('primary_cost_total')).add(n('lift_cost_total')).add(n('free_gift_cost')).add(n('company_lift_net'));
            const gap = n('cod').sub(fees).sub(n('commission'));
            if (!gap.isZero()) {
                off.push(`  #${String(r.id)} ${String(r.cur)}: COD ${n('cod')} − fees ${fees} = ${n('cod').sub(fees)} but commission ${n('commission')} (gap ${gap}) ` +
                    `[fees_total ${n('fees_total')}, company_lift ${n('company_lift_net')}, lift_total ${n('lift_total')}, marketer_lift ${n('marketer_lift_net')}, settled ${String(r.finance_settled_at)}]`);
            }
        }
        console.log(off.length ? `  ${off.length} delivered order(s) where COD − Fees ≠ Commission:` : '  every delivered order: COD − Fees = Commission.');
        off.forEach((l) => console.log(l));
        const roll = await db.$queryRaw `
      SELECT withdrawn_base, pending_base FROM wallet_rollup WHERE user_id = ${userId}`;
        const txn = await db.$queryRaw `
      SELECT status, COUNT(*) n, SUM(gross_base) gross FROM wallet_txn WHERE user_id = ${userId} GROUP BY status`;
        console.log(`  wallet_rollup: ${roll[0] ? JSON.stringify(roll[0]) : 'no row'}`);
        for (const t of txn)
            console.log(`  wallet_txn ${t.status}: ${String(t.n)} row(s), gross ${t.gross ?? '0'}`);
        if (!apply) {
            console.log('\nNothing written. Re-run with --apply to flush the caches and print the final cards.');
            return;
        }
        const ver = (await db.walletRollup.findUnique({ where: { userId } }))?.ver ?? 0n;
        await cache.del((0, wallet_cache_1.walletLifetimeKey)(userId));
        await cache.bumpVersion((0, wallet_cache_1.walletFeesNs)(userId));
        await cache.del((0, wallet_cache_1.walletOverviewKey)(userId));
        for (const ns of [wallet_cache_1.WALLET_LIST_NS, invoices_cache_1.INVOICES_LIST_NS, orders_cache_1.ORDER_LIST_NS, orders_cache_1.ORDER_COUNTS_NS, orders_cache_1.REPORTS_CACHE_NS]) {
            await cache.bumpVersion(ns);
        }
        const o = await app.get(wallet_service_1.WalletService).overview({ id: userId, canViewAll: true }, userId.toString());
        console.log('\nFINAL CARDS');
        console.log(`  Total Orders (paid COD) : ${o.estimatedLocal} ${o.estimatedCurrency}  (USD ${o.estimatedBase})`);
        console.log(`  Total Fees              : ${o.feesLocal} ${o.feesCurrency}  (USD ${o.feesBase})`);
        console.log(`  Total Withdrawn         : ${o.totalWithdrawnLocal} ${o.totalWithdrawnCurrency}  (USD ${o.totalWithdrawnBase})`);
        console.log(`  Available Balance       : ${o.withdrawnLocal} ${o.withdrawnCurrency}  (USD ${o.withdrawnBase})`);
        console.log(`  Unpaid Orders           : ${o.unpaidLocal} ${o.unpaidCurrency}`);
        console.log(`  Pending Balance         : ${o.pendingLocal} ${o.pendingCurrency}  (USD ${o.pendingBase})`);
        const feeBase = await db.$queryRaw `
      SELECT SUM(ROUND((o.fees_total + o.delivery_fee + o.callcenter_fee + o.rto_fee
                  + IF(o.type = 'drop_shipping' AND o.status = 'delivered' AND o.finance_settled_at IS NOT NULL,
                       o.primary_cost_total + o.lift_cost_total + o.free_gift_cost + COALESCE(o.company_lift_net, 0), 0)) / o.exchange_rate, 2)) b
        FROM wallet_txn t JOIN orders o ON o.id = t.order_id
       WHERE t.user_id = ${userId} AND t.kind = 'order' AND t.status = 'approved' AND o.exchange_rate > 0`;
        console.log(`  Σ Fees column (approved order rows, USD): ${new D(feeBase[0]?.b ?? 0).toFixed(2)}  vs card ${o.feesBase}`);
    }
    finally {
        await app.close();
    }
}
main().catch((e) => {
    console.error(e);
    process.exit(1);
});
//# sourceMappingURL=wallet-recalc.js.map