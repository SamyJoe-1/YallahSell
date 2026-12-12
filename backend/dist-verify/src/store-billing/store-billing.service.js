"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var StoreBillingService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.StoreBillingService = exports.DEFAULT_RATE = exports.FREE_PER_DAY = void 0;
exports.cairoDay = cairoDay;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const app_exception_1 = require("../common/errors/app.exception");
const wallet_write_service_1 = require("../wallet/wallet-write.service");
const D = generated_1.Prisma.Decimal;
exports.FREE_PER_DAY = 10;
exports.DEFAULT_RATE = new D('0.01');
const PERIOD_MS = 30 * 86_400_000;
const BATCH = 2000;
function cairoDay(d = new Date()) {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Africa/Cairo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(d);
}
let StoreBillingService = StoreBillingService_1 = class StoreBillingService {
    db;
    wallet;
    log = new common_1.Logger(StoreBillingService_1.name);
    running = false;
    constructor(db, wallet) {
        this.db = db;
        this.wallet = wallet;
    }
    async enqueue(merchantId, orderId) {
        try {
            await this.db.$executeRaw `
        INSERT IGNORE INTO store_fee_queue (merchant_id, order_id, day)
        VALUES (${merchantId}, ${orderId}, ${cairoDay()})`;
        }
        catch (e) {
            this.log.error(`enqueue order ${orderId} failed: ${e.message}`);
        }
    }
    async runHourly() {
        if (this.running)
            return { merchants: 0, charged: 0, renewed: 0 };
        this.running = true;
        try {
            const q = await this.processQueue();
            const renewed = await this.renewMonthly();
            return { ...q, renewed };
        }
        finally {
            this.running = false;
        }
    }
    async processQueue() {
        let merchants = 0;
        let charged = 0;
        for (let pass = 0; pass < 50; pass++) {
            const ids = await this.db.$queryRaw `
        SELECT DISTINCT merchant_id FROM store_fee_queue
         WHERE processed_at IS NULL LIMIT ${BATCH}`;
            if (!ids.length)
                break;
            for (const m of ids) {
                try {
                    const c = await this.processMerchant(BigInt(m.merchant_id));
                    merchants++;
                    if (c)
                        charged++;
                }
                catch (e) {
                    this.log.error(`store fees merchant ${m.merchant_id}: ${e.message}`);
                    return { merchants, charged };
                }
            }
        }
        return { merchants, charged };
    }
    async processMerchant(merchantId) {
        const result = await this.db.$transaction(async (tx) => {
            const rows = await tx.$queryRaw `SELECT q.id, q.order_id, q.day,
                 (o.id IS NOT NULL AND o.deleted_at IS NULL
                  AND o.status NOT IN ('cancelled','duplicated')) AS valid
            FROM store_fee_queue q
            LEFT JOIN orders o ON o.id = q.order_id
           WHERE q.merchant_id = ${merchantId} AND q.processed_at IS NULL
           ORDER BY q.day, q.order_id
           LIMIT ${BATCH}
           FOR UPDATE OF q`;
            if (!rows.length)
                return null;
            const validIds = rows.filter((r) => Number(r.valid) === 1).map((r) => r.id);
            const dropIds = rows.filter((r) => Number(r.valid) !== 1).map((r) => r.id);
            if (validIds.length)
                await tx.$executeRaw `UPDATE store_fee_queue SET processed_at = NOW(), counted = 1 WHERE id IN (${generated_1.Prisma.join(validIds)})`;
            if (dropIds.length)
                await tx.$executeRaw `UPDATE store_fee_queue SET processed_at = NOW(), counted = 0 WHERE id IN (${generated_1.Prisma.join(dropIds)})`;
            const perDay = new Map();
            for (const r of rows) {
                if (Number(r.valid) !== 1)
                    continue;
                const day = cairoDayOfDate(r.day);
                perDay.set(day, (perDay.get(day) ?? 0) + 1);
            }
            const sub = await tx.storeSubscription.findUnique({ where: { merchantId } });
            const monthly = sub?.plan === 'monthly';
            const rate = sub?.plan === 'per_order' ? sub.amount : exports.DEFAULT_RATE;
            let total = new D(0);
            let extraOrders = 0;
            let validTotal = 0;
            const lines = [];
            for (const [day, n] of [...perDay].sort()) {
                await tx.$executeRaw `
            INSERT INTO store_fee_days (merchant_id, day, counted) VALUES (${merchantId}, ${day}, 0)
            ON DUPLICATE KEY UPDATE counted = counted`;
                const [cur] = await tx.$queryRaw `
            SELECT counted FROM store_fee_days WHERE merchant_id = ${merchantId} AND day = ${day} FOR UPDATE`;
                const before = Number(cur?.counted ?? 0);
                const after = before + n;
                await tx.$executeRaw `UPDATE store_fee_days SET counted = ${after} WHERE merchant_id = ${merchantId} AND day = ${day}`;
                validTotal += n;
                const over = Math.max(0, after - exports.FREE_PER_DAY) - Math.max(0, before - exports.FREE_PER_DAY);
                if (over > 0 && !monthly) {
                    extraOrders += over;
                    total = total.add(rate.mul(over));
                    lines.push(`${day}: ${after} orders, ${exports.FREE_PER_DAY} free, ${over} × $${rate.toFixed(2)}`);
                }
                else if (over > 0 && monthly) {
                    lines.push(`${day}: ${after} orders, covered by monthly plan`);
                }
            }
            const amount = total.toDecimalPlaces(2, D.ROUND_HALF_UP);
            if (amount.lte(0))
                return { charged: false, merchantId };
            const planName = sub ? sub.plan : 'default';
            const note = `Store orders fee — ${planName === 'default' ? 'no plan (10 free/day, then $0.01 each)' : `per-order plan ($${rate.toFixed(2)} each after ${exports.FREE_PER_DAY} free/day)`}. ` +
                `${validTotal} new orders, ${extraOrders} charged. ${lines.join('; ')}`;
            const txnId = await this.wallet.chargeStoreFee(tx, { userId: merchantId, amountBase: amount, note });
            await tx.storeFeeCharge.create({
                data: {
                    merchantId,
                    kind: 'orders',
                    plan: planName === 'default' ? 'standard' : planName,
                    amount,
                    orders: validTotal,
                    freeOrders: validTotal - extraOrders,
                    rate,
                    walletTxnId: txnId,
                    note: note.slice(0, 500),
                },
            });
            return { charged: true, merchantId };
        }, { timeout: 30_000 });
        if (result?.charged)
            await this.wallet.afterStoreFee(merchantId);
        return !!result?.charged;
    }
    async renewMonthly() {
        const due = await this.db.storeSubscription.findMany({
            where: { plan: 'monthly', nextChargeAt: { lte: new Date() } },
            select: { merchantId: true },
            take: BATCH,
        });
        let n = 0;
        for (const s of due) {
            try {
                n += await this.renewOne(s.merchantId);
            }
            catch (e) {
                this.log.error(`monthly renew ${s.merchantId}: ${e.message}`);
            }
        }
        return n;
    }
    async renewOne(merchantId) {
        const done = await this.db.$transaction(async (tx) => {
            const [lock] = await tx.$queryRaw `
          SELECT next_charge_at FROM store_subscriptions
           WHERE merchant_id = ${merchantId} AND plan = 'monthly' FOR UPDATE`;
            if (!lock?.next_charge_at || lock.next_charge_at.getTime() > Date.now())
                return 0;
            const sub = await tx.storeSubscription.findUniqueOrThrow({ where: { merchantId } });
            let next = lock.next_charge_at.getTime();
            let count = 0;
            while (next <= Date.now() && count < 12) {
                const periodStart = new Date(next);
                await this.chargeMonthly(tx, merchantId, sub.amount, periodStart);
                next += PERIOD_MS;
                count++;
            }
            await tx.storeSubscription.update({
                where: { merchantId },
                data: { nextChargeAt: new Date(next) },
            });
            return count;
        }, { timeout: 30_000 });
        if (done)
            await this.wallet.afterStoreFee(merchantId);
        return done;
    }
    async chargeMonthly(tx, merchantId, amount, periodStart) {
        const amt = amount.toDecimalPlaces(2, D.ROUND_HALF_UP);
        if (amt.lte(0))
            return;
        const end = new Date(periodStart.getTime() + PERIOD_MS);
        const note = `Monthly store subscription — $${amt.toFixed(2)} for ${cairoDay(periodStart)} to ${cairoDay(end)} (unlimited store orders).`;
        const txnId = await this.wallet.chargeStoreFee(tx, { userId: merchantId, amountBase: amt, note });
        await tx.storeFeeCharge.create({
            data: {
                merchantId,
                kind: 'monthly',
                plan: 'monthly',
                amount: amt,
                walletTxnId: txnId,
                note,
            },
        });
    }
    async setPlan(merchantId, plan, amount, actorId) {
        if (plan === null) {
            await this.db.storeSubscription.deleteMany({ where: { merchantId } });
            return;
        }
        const amt = new D(amount ?? '0');
        if (amt.lt(0) || amt.decimalPlaces() > 2) {
            throw app_exception_1.AppException.validation('Amount must be a positive USD value with at most 2 decimals.');
        }
        if (plan === 'per_order' && amt.lt('0.01')) {
            throw app_exception_1.AppException.validation('A per-order price must be at least $0.01.');
        }
        const charged = await this.db.$transaction(async (tx) => {
            const store = await tx.merchantStore.findFirst({ where: { merchantId }, select: { id: true } });
            if (!store)
                throw app_exception_1.AppException.notFound('This merchant has no store.');
            const cur = await tx.storeSubscription.findUnique({ where: { merchantId } });
            const unchanged = cur && cur.plan === plan && cur.amount.equals(amt);
            if (unchanged)
                return false;
            const now = new Date();
            const sameMonthly = cur?.plan === 'monthly' && plan === 'monthly';
            await tx.storeSubscription.upsert({
                where: { merchantId },
                create: {
                    merchantId,
                    plan,
                    amount: amt,
                    startedAt: now,
                    nextChargeAt: plan === 'monthly' ? new Date(now.getTime() + PERIOD_MS) : null,
                    setBy: actorId,
                },
                update: {
                    plan,
                    amount: amt,
                    ...(sameMonthly
                        ? {}
                        : { startedAt: now, nextChargeAt: plan === 'monthly' ? new Date(now.getTime() + PERIOD_MS) : null }),
                    setBy: actorId,
                },
            });
            if (plan === 'monthly' && !sameMonthly) {
                await this.chargeMonthly(tx, merchantId, amt, now);
                return true;
            }
            return false;
        });
        if (charged)
            await this.wallet.afterStoreFee(merchantId);
    }
    async overview(merchantId) {
        const today = cairoDay();
        const monthStart = new Date(Date.now() - PERIOD_MS);
        const [sub, dayRow, pending, month, total, charges] = await Promise.all([
            this.db.storeSubscription.findUnique({ where: { merchantId } }),
            this.db.$queryRaw `
        SELECT counted FROM store_fee_days WHERE merchant_id = ${merchantId} AND day = ${today}`,
            this.db.$queryRaw `
        SELECT COUNT(*) AS n FROM store_fee_queue q JOIN orders o ON o.id = q.order_id
         WHERE q.merchant_id = ${merchantId} AND q.processed_at IS NULL AND q.day = ${today}
           AND o.deleted_at IS NULL AND o.status NOT IN ('cancelled','duplicated')`,
            this.db.storeFeeCharge.aggregate({
                where: { merchantId, createdAt: { gte: monthStart } },
                _sum: { amount: true },
            }),
            this.db.storeFeeCharge.aggregate({ where: { merchantId }, _sum: { amount: true } }),
            this.db.storeFeeCharge.findMany({
                where: { merchantId },
                orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                take: 100,
            }),
        ]);
        const todayOrders = Number(dayRow[0]?.counted ?? 0) + Number(pending[0]?.n ?? 0);
        return {
            plan: sub ? sub.plan : 'default',
            amount: (sub?.amount ?? new D(0)).toFixed(2),
            rate: (sub?.plan === 'per_order' ? sub.amount : exports.DEFAULT_RATE).toFixed(2),
            nextChargeAt: sub?.nextChargeAt ?? null,
            startedAt: sub?.startedAt ?? null,
            freePerDay: exports.FREE_PER_DAY,
            todayOrders,
            todayFree: Math.min(todayOrders, exports.FREE_PER_DAY),
            monthFees: (month._sum.amount ?? new D(0)).toFixed(2),
            totalFees: (total._sum.amount ?? new D(0)).toFixed(2),
            charges: charges.map((c) => ({
                id: c.id.toString(),
                kind: c.kind,
                plan: c.plan === 'standard' ? 'default' : c.plan,
                amount: c.amount.toFixed(2),
                orders: c.orders,
                freeOrders: c.freeOrders,
                note: c.note,
                createdAt: c.createdAt,
            })),
        };
    }
    async plansFor(ids) {
        if (!ids.length)
            return new Map();
        const rows = await this.db.storeSubscription.findMany({ where: { merchantId: { in: ids } } });
        return new Map(rows.map((r) => [r.merchantId.toString(), { plan: r.plan, amount: r.amount.toFixed(2) }]));
    }
};
exports.StoreBillingService = StoreBillingService;
exports.StoreBillingService = StoreBillingService = StoreBillingService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        wallet_write_service_1.WalletWriteService])
], StoreBillingService);
function cairoDayOfDate(d) {
    return d.toISOString().slice(0, 10);
}
//# sourceMappingURL=store-billing.service.js.map