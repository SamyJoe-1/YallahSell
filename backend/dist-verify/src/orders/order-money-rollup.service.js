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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var OrderMoneyRollupService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.OrderMoneyRollupService = void 0;
exports.localDay = localDay;
exports.isLocalMidnight = isLocalMidnight;
exports.snapOf = snapOf;
exports.diffSnaps = diffSnaps;
const common_1 = require("@nestjs/common");
const client_stats_service_1 = require("../clients/client-stats.service");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const cache_service_1 = require("../cache/cache.service");
const orders_cache_1 = require("./orders.cache");
const D = generated_1.Prisma.Decimal;
const ZERO = new D(0);
const CHUNK = 500;
const FLUSH_MS = 150;
const FLUSH_AT = 2000;
const RECONCILE_EVERY_MS = 24 * 60 * 60 * 1000;
const RECONCILE_DAYS = 2;
const DEADLOCK_RETRIES = 3;
const BACKFILL_DELAY_MS = 5_000;
const BACKFILL_LOCK = 'ordmoney:backfill';
const BACKFILL_LOCK_TTL = 6 * 60 * 60;
const READY_ID = 0n;
function localDay(d) {
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${m}-${dd}`;
}
function isLocalMidnight(d) {
    return (d.getHours() === 0 &&
        d.getMinutes() === 0 &&
        d.getSeconds() === 0 &&
        d.getMilliseconds() === 0);
}
function snapOf(o) {
    if (o.deleted_at)
        return null;
    const n = (v) => v ?? ZERO;
    const payerPays = o.fee_payer_id != null;
    const fees = payerPays ? ZERO : n(o.fees_total);
    const deliveryFee = payerPays ? ZERO : o.delivery_fee;
    const callcenterFee = payerPays ? ZERO : o.callcenter_fee;
    const rtoFee = payerPays ? ZERO : o.rto_fee;
    const awaitingPayment = o.status === 'delivered' && !!o.finance_managed && o.payment === 'unpaid';
    return {
        day: localDay(o.created_at),
        merchantId: o.merchant_id,
        agentId: o.agent_id ?? 0n,
        countryId: o.country_id,
        type: o.type,
        status: o.status,
        currencyCode: o.currency_code,
        exchangeRate: o.exchange_rate,
        grand: o.grand_total,
        margin: awaitingPayment
            ? ZERO
            : o.grand_total
                .minus(o.primary_cost_total)
                .minus(o.lift_cost_total)
                .minus(o.free_gift_cost)
                .minus(deliveryFee)
                .minus(callcenterFee)
                .minus(rtoFee)
                .minus(fees),
        retFees: rtoFee.plus(fees),
    };
}
function bucketKey(s) {
    return [
        s.day,
        s.merchantId,
        s.agentId,
        s.countryId,
        s.type,
        s.status,
        s.currencyCode,
        s.exchangeRate.toFixed(6),
    ].join('|');
}
function sameSnap(a, b) {
    return (bucketKey(a) === bucketKey(b) &&
        a.grand.eq(b.grand) &&
        a.margin.eq(b.margin) &&
        a.retFees.eq(b.retFees));
}
function addTo(map, s, sign) {
    const key = bucketKey(s);
    let b = map.get(key);
    if (!b) {
        b = {
            key,
            day: s.day,
            merchantId: s.merchantId,
            agentId: s.agentId,
            countryId: s.countryId,
            type: s.type,
            status: s.status,
            currencyCode: s.currencyCode,
            exchangeRate: s.exchangeRate,
            orders: 0,
            grand: ZERO,
            margin: ZERO,
            retFees: ZERO,
        };
        map.set(key, b);
    }
    b.orders += sign;
    b.grand = sign === 1 ? b.grand.plus(s.grand) : b.grand.minus(s.grand);
    b.margin = sign === 1 ? b.margin.plus(s.margin) : b.margin.minus(s.margin);
    b.retFees = sign === 1 ? b.retFees.plus(s.retFees) : b.retFees.minus(s.retFees);
}
function diffSnaps(oldBy, newBy) {
    const buckets = new Map();
    const changed = [];
    for (const [id, next] of newBy) {
        const prev = oldBy.get(id) ?? null;
        if (prev && next && sameSnap(prev, next))
            continue;
        if (!prev && !next)
            continue;
        changed.push(id);
        if (prev)
            addTo(buckets, prev, -1);
        if (next)
            addTo(buckets, next, 1);
    }
    const deltas = [...buckets.values()]
        .filter((b) => b.orders !== 0 || !b.grand.isZero() || !b.margin.isZero() || !b.retFees.isZero())
        .sort((a, b) => (a.key < b.key ? -1 : 1));
    return { deltas, changed };
}
let OrderMoneyRollupService = OrderMoneyRollupService_1 = class OrderMoneyRollupService {
    db;
    cache;
    clientStats;
    logger = new common_1.Logger(OrderMoneyRollupService_1.name);
    pending = new Set();
    timer = null;
    flushing = Promise.resolve();
    reconcileTimer = null;
    constructor(db, cache, clientStats) {
        this.db = db;
        this.cache = cache;
        this.clientStats = clientStats;
    }
    onModuleInit() {
        const kick = setTimeout(() => {
            void this.ensureBackfill().catch((e) => this.logger.error(`order money backfill failed: ${e.message}`));
        }, BACKFILL_DELAY_MS);
        kick.unref();
        this.reconcileTimer = setInterval(() => {
            void this.reconcile(RECONCILE_DAYS).catch((e) => this.logger.error(`order money reconcile failed: ${e.message}`));
        }, RECONCILE_EVERY_MS);
        this.reconcileTimer.unref();
    }
    async onModuleDestroy() {
        if (this.reconcileTimer)
            clearInterval(this.reconcileTimer);
        if (this.timer)
            clearTimeout(this.timer);
        await this.drain();
    }
    touch(ids) {
        this.clientStats?.touchOrders(ids);
        for (const id of ids)
            this.pending.add(String(id));
        if (this.pending.size >= FLUSH_AT) {
            void this.flush();
            return;
        }
        if (!this.timer) {
            this.timer = setTimeout(() => void this.flush(), FLUSH_MS);
            this.timer.unref();
        }
    }
    async drain() {
        await this.flush();
        await this.flushing;
    }
    flush() {
        if (this.timer) {
            clearTimeout(this.timer);
            this.timer = null;
        }
        const ids = [...this.pending];
        this.pending = new Set();
        if (ids.length === 0)
            return this.flushing;
        this.flushing = this.flushing.then(async () => {
            try {
                const changed = await this.syncMany(ids.map((i) => BigInt(i)));
                if (changed > 0)
                    await this.cache.bumpVersion(orders_cache_1.ORDER_MONEY_NS);
            }
            catch (e) {
                this.logger.error(`order money sync failed for ${ids.length} order(s): ${e.message}`);
            }
        });
        return this.flushing;
    }
    async syncMany(ids) {
        let changed = 0;
        for (let i = 0; i < ids.length; i += CHUNK) {
            changed += await this.syncChunk(ids.slice(i, i + CHUNK));
        }
        return changed;
    }
    async syncChunk(ids) {
        for (let attempt = 0;; attempt++) {
            try {
                return await this.sync(ids);
            }
            catch (e) {
                const msg = e.message ?? '';
                const deadlock = /deadlock|lock wait timeout|1213|1205/i.test(msg);
                if (!deadlock || attempt >= DEADLOCK_RETRIES)
                    throw e;
                await new Promise((r) => setTimeout(r, 25 * (attempt + 1)));
            }
        }
    }
    async sync(ids) {
        if (ids.length === 0)
            return 0;
        const sorted = [...ids].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
        return this.db.$transaction(async (tx) => {
            const rows = await tx.$queryRaw(generated_1.Prisma.sql `
          SELECT id, created_at, merchant_id, agent_id, country_id, type, status,
                 currency_code, exchange_rate, grand_total, primary_cost_total,
                 lift_cost_total, free_gift_cost, delivery_fee, callcenter_fee,
                 rto_fee, fees_total, fee_payer_id, finance_managed, payment, deleted_at
            FROM orders
           WHERE id IN (${generated_1.Prisma.join(sorted)})
           ORDER BY id
             FOR UPDATE`);
            const snapRows = await tx.$queryRaw(generated_1.Prisma.sql `
          SELECT order_id, day, merchant_id, agent_id, country_id, type, status,
                 currency_code, exchange_rate, grand, margin, ret_fees
            FROM order_money_snap
           WHERE order_id IN (${generated_1.Prisma.join(sorted)})
           ORDER BY order_id
             FOR UPDATE`);
            const oldBy = new Map();
            for (const r of snapRows) {
                oldBy.set(String(r.order_id), {
                    day: typeof r.day === 'string' ? r.day.slice(0, 10) : localDay(r.day),
                    merchantId: r.merchant_id,
                    agentId: r.agent_id,
                    countryId: r.country_id,
                    type: r.type,
                    status: r.status,
                    currencyCode: r.currency_code,
                    exchangeRate: r.exchange_rate,
                    grand: r.grand,
                    margin: r.margin,
                    retFees: r.ret_fees,
                });
            }
            const newBy = new Map();
            for (const id of sorted)
                newBy.set(String(id), null);
            for (const o of rows)
                newBy.set(String(o.id), snapOf(o));
            const { deltas, changed } = diffSnaps(oldBy, newBy);
            if (changed.length === 0)
                return 0;
            if (deltas.length) {
                const tuples = deltas.map((b) => generated_1.Prisma.sql `(${b.day}, ${b.merchantId}, ${b.agentId}, ${b.countryId}, ${b.type}, ${b.status}, ${b.currencyCode}, ${b.exchangeRate}, ${b.orders}, ${b.grand}, ${b.margin}, ${b.retFees})`);
                await tx.$executeRaw(generated_1.Prisma.sql `
            INSERT INTO order_money_daily
              (day, merchant_id, agent_id, country_id, type, status, currency_code,
               exchange_rate, orders, grand, margin, ret_fees)
            VALUES ${generated_1.Prisma.join(tuples)}
            ON DUPLICATE KEY UPDATE
              orders   = orders   + VALUES(orders),
              grand    = grand    + VALUES(grand),
              margin   = margin   + VALUES(margin),
              ret_fees = ret_fees + VALUES(ret_fees)`);
            }
            const keep = [];
            const drop = [];
            for (const id of changed) {
                const next = newBy.get(id);
                if (next)
                    keep.push([id, next]);
                else
                    drop.push(BigInt(id));
            }
            if (keep.length) {
                const tuples = keep.map(([id, s]) => generated_1.Prisma.sql `(${BigInt(id)}, ${s.day}, ${s.merchantId}, ${s.agentId}, ${s.countryId}, ${s.type}, ${s.status}, ${s.currencyCode}, ${s.exchangeRate}, ${s.grand}, ${s.margin}, ${s.retFees})`);
                await tx.$executeRaw(generated_1.Prisma.sql `
            INSERT INTO order_money_snap
              (order_id, day, merchant_id, agent_id, country_id, type, status,
               currency_code, exchange_rate, grand, margin, ret_fees)
            VALUES ${generated_1.Prisma.join(tuples)}
            ON DUPLICATE KEY UPDATE
              day = VALUES(day), merchant_id = VALUES(merchant_id),
              agent_id = VALUES(agent_id), country_id = VALUES(country_id),
              type = VALUES(type), status = VALUES(status),
              currency_code = VALUES(currency_code),
              exchange_rate = VALUES(exchange_rate), grand = VALUES(grand),
              margin = VALUES(margin), ret_fees = VALUES(ret_fees)`);
            }
            if (drop.length) {
                await tx.$executeRaw(generated_1.Prisma.sql `DELETE FROM order_money_snap WHERE order_id IN (${generated_1.Prisma.join(drop)})`);
            }
            return changed.length;
        }, { timeout: 20_000, maxWait: 10_000 });
    }
    ready = false;
    readyCheckedAt = 0;
    async isReady() {
        if (this.ready)
            return true;
        if (Date.now() - this.readyCheckedAt < 30_000)
            return false;
        this.readyCheckedAt = Date.now();
        try {
            const r = await this.db.$queryRaw(generated_1.Prisma.sql `SELECT 1 AS n FROM order_money_snap WHERE order_id = ${READY_ID} LIMIT 1`);
            this.ready = r.length > 0;
        }
        catch {
            this.ready = false;
        }
        return this.ready;
    }
    async markReady() {
        await this.db.$executeRaw(generated_1.Prisma.sql `
      INSERT IGNORE INTO order_money_snap
        (order_id, day, merchant_id, agent_id, country_id, type, status,
         currency_code, exchange_rate, grand, margin, ret_fees)
      VALUES (${READY_ID}, '1970-01-01', 0, 0, 0, 'ready', 'ready', 'XXX', 1, 0, 0, 0)`);
        this.ready = true;
    }
    async ensureBackfill() {
        if (await this.isReady())
            return;
        const won = await this.cache.setNx(BACKFILL_LOCK, '1', BACKFILL_LOCK_TTL);
        if (!won)
            return;
        this.logger.warn('order money rollup not backfilled — running full backfill in the background');
        const t = Date.now();
        try {
            const r = await this.reconcile(null);
            this.logger.warn(`order money backfill done: ${r.scanned} order(s) in ${((Date.now() - t) / 1000).toFixed(1)}s`);
        }
        finally {
            await this.cache.del(BACKFILL_LOCK);
        }
    }
    async reconcile(days) {
        const from = days === null
            ? null
            : new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate() - (days - 1));
        let scanned = 0;
        let fixed = 0;
        let after = 0n;
        for (;;) {
            const page = await this.db.$queryRaw(from
                ? generated_1.Prisma.sql `SELECT id FROM orders WHERE created_at >= ${from} AND id > ${after} ORDER BY id LIMIT ${CHUNK}`
                : generated_1.Prisma.sql `SELECT id FROM orders WHERE id > ${after} ORDER BY id LIMIT ${CHUNK}`);
            if (page.length === 0)
                break;
            const ids = page.map((r) => r.id);
            fixed += await this.syncChunk(ids);
            scanned += ids.length;
            after = ids[ids.length - 1];
        }
        let snapAfter = 0n;
        for (;;) {
            const page = await this.db.$queryRaw(from
                ? generated_1.Prisma.sql `SELECT s.order_id FROM order_money_snap s LEFT JOIN orders o ON o.id = s.order_id WHERE s.day >= ${localDay(from)} AND o.id IS NULL AND s.order_id > ${snapAfter} ORDER BY s.order_id LIMIT ${CHUNK}`
                : generated_1.Prisma.sql `SELECT s.order_id FROM order_money_snap s LEFT JOIN orders o ON o.id = s.order_id WHERE o.id IS NULL AND s.order_id > ${snapAfter} ORDER BY s.order_id LIMIT ${CHUNK}`);
            if (page.length === 0)
                break;
            const ids = page.map((r) => r.order_id);
            fixed += await this.syncChunk(ids);
            snapAfter = ids[ids.length - 1];
        }
        await this.db.$executeRaw(generated_1.Prisma.sql `DELETE FROM order_money_daily WHERE orders = 0 AND grand = 0 AND margin = 0 AND ret_fees = 0`);
        if (days === null)
            await this.markReady();
        if (fixed > 0 || days === null) {
            if (fixed > 0)
                this.logger.warn(`order money reconcile corrected ${fixed} order(s)`);
            await this.cache.bumpVersion(orders_cache_1.ORDER_MONEY_NS);
        }
        return { scanned, fixed };
    }
    async groups(scope) {
        const where = [];
        if (scope.fromDay)
            where.push(generated_1.Prisma.sql `day >= ${scope.fromDay}`);
        if (scope.toDay)
            where.push(generated_1.Prisma.sql `day < ${scope.toDay}`);
        if (scope.viewerId != null) {
            where.push(generated_1.Prisma.sql `(merchant_id = ${scope.viewerId} OR agent_id = ${scope.viewerId})`);
        }
        if (scope.merchantIn) {
            where.push(scope.merchantIn.length
                ? generated_1.Prisma.sql `merchant_id IN (${generated_1.Prisma.join(scope.merchantIn)})`
                : generated_1.Prisma.sql `1 = 0`);
        }
        if (scope.merchantNotIn?.length) {
            where.push(generated_1.Prisma.sql `merchant_id NOT IN (${generated_1.Prisma.join(scope.merchantNotIn)})`);
        }
        if (scope.merchantId != null)
            where.push(generated_1.Prisma.sql `merchant_id = ${scope.merchantId}`);
        if (scope.merchantIds?.length) {
            where.push(generated_1.Prisma.sql `merchant_id IN (${generated_1.Prisma.join(scope.merchantIds)})`);
        }
        if (scope.unassigned)
            where.push(generated_1.Prisma.sql `agent_id = 0`);
        else if (scope.agentId != null)
            where.push(generated_1.Prisma.sql `agent_id = ${scope.agentId}`);
        if (scope.countryId != null)
            where.push(generated_1.Prisma.sql `country_id = ${scope.countryId}`);
        if (scope.type)
            where.push(generated_1.Prisma.sql `type = ${scope.type}`);
        const rows = await this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT status, currency_code, exchange_rate,
             SUM(orders) AS orders, SUM(grand) AS grand,
             SUM(margin) AS margin, SUM(ret_fees) AS ret_fees
        FROM order_money_daily
       ${where.length ? generated_1.Prisma.sql `WHERE ${generated_1.Prisma.join(where, ' AND ')}` : generated_1.Prisma.empty}
       GROUP BY status, currency_code, exchange_rate`);
        return rows
            .map((r) => ({
            status: r.status,
            currencyCode: r.currency_code,
            exchangeRate: r.exchange_rate,
            count: Number(r.orders),
            grand: r.grand,
            margin: r.margin,
            retFees: r.ret_fees,
        }))
            .filter((g) => g.count !== 0);
    }
};
exports.OrderMoneyRollupService = OrderMoneyRollupService;
exports.OrderMoneyRollupService = OrderMoneyRollupService = OrderMoneyRollupService_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(2, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        client_stats_service_1.ClientStatsService])
], OrderMoneyRollupService);
//# sourceMappingURL=order-money-rollup.service.js.map