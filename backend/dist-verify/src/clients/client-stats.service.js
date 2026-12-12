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
var ClientStatsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.ClientStatsService = exports.ORDER_AGG_WHERE = exports.ORDER_AGG_LOCAL = exports.ORDER_AGG = exports.CLIENTS_NS = void 0;
exports.flagsOf = flagsOf;
const common_1 = require("@nestjs/common");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const cache_service_1 = require("../cache/cache.service");
exports.CLIENTS_NS = 'clients';
const CHUNK = 200;
const FLUSH_MS = 150;
const FLUSH_AT = 2000;
const RECONCILE_EVERY_MS = 24 * 60 * 60 * 1000;
const RECONCILE_DAYS = 2;
const DEADLOCK_RETRIES = 3;
const BACKFILL_DELAY_MS = 8_000;
const BACKFILL_LOCK = 'clientstats:backfill';
const BACKFILL_LOCK_TTL = 6 * 60 * 60;
const READY_ID = 0n;
exports.ORDER_AGG = generated_1.Prisma.sql `
  COUNT(*) AS total,
  SUM(o.status IN ('confirmed','wfd','dip','delivered','returned')) AS confirmed,
  SUM(o.status = 'cancelled') AS cancelled,
  SUM(o.status = 'delivered') AS delivered,
  SUM(o.status = 'returned') AS returned,
  SUM(o.status IN ('pending','processing','no_answer','delayed','confirmed','wfd','dip')) AS active,
  SUM(CASE WHEN o.status IN ('confirmed','wfd','dip','delivered')
           THEN COALESCE(o.final_total, o.grand_total) / IF(o.exchange_rate > 0, o.exchange_rate, 1)
           ELSE 0 END) AS cod_usd,
  SUM(CASE WHEN o.status = 'delivered'
           THEN COALESCE(o.final_total, o.grand_total) / IF(o.exchange_rate > 0, o.exchange_rate, 1)
           ELSE 0 END) AS sales_usd,
  MAX(o.id) AS last_id`;
exports.ORDER_AGG_LOCAL = generated_1.Prisma.sql `
  SUM(CASE WHEN o.status IN ('confirmed','wfd','dip','delivered')
           THEN COALESCE(o.final_total, o.grand_total)
                * IF(o.currency_code = lo.currency_code, 1, IF(o.exchange_rate > 0, lo.exchange_rate / o.exchange_rate, 1))
           ELSE 0 END) AS cod_local,
  SUM(CASE WHEN o.status = 'delivered'
           THEN COALESCE(o.final_total, o.grand_total)
                * IF(o.currency_code = lo.currency_code, 1, IF(o.exchange_rate > 0, lo.exchange_rate / o.exchange_rate, 1))
           ELSE 0 END) AS sales_local,
  lo.currency_code AS currency_code,
  lo.exchange_rate AS main_rate`;
exports.ORDER_AGG_WHERE = generated_1.Prisma.sql `o.deleted_at IS NULL AND o.status <> 'duplicated'`;
const D = generated_1.Prisma.Decimal;
const num = (v) => v == null ? 0 : Number(v);
const dec = (v) => new D(v == null ? 0 : v.toString());
function emptyTotals() {
    return {
        total: 0,
        confirmed: 0,
        cancelled: 0,
        delivered: 0,
        returned: 0,
        active: 0,
        cod: new D(0),
        sales: new D(0),
        codLocal: new D(0),
        salesLocal: new D(0),
        currency: null,
        rate: null,
        lastOrderId: null,
        lastOrderAt: null,
    };
}
function flagsOf(t) {
    return {
        hasActive: t.active > 0 ? 1 : 0,
        isJunk: t.total > 0 && t.cancelled === t.total ? 1 : 0,
    };
}
function signature(t) {
    return [
        t.total,
        t.confirmed,
        t.cancelled,
        t.delivered,
        t.returned,
        t.active,
        t.cod.toFixed(2),
        t.sales.toFixed(2),
        t.codLocal.toFixed(2),
        t.salesLocal.toFixed(2),
        t.currency ?? '',
        t.lastOrderId == null ? '' : String(t.lastOrderId),
        t.lastOrderAt ? t.lastOrderAt.getTime() : '',
    ].join('|');
}
let ClientStatsService = ClientStatsService_1 = class ClientStatsService {
    db;
    cache;
    logger = new common_1.Logger(ClientStatsService_1.name);
    pendingOrders = new Set();
    pendingClients = new Set();
    timer = null;
    flushing = Promise.resolve();
    reconcileTimer = null;
    ready = false;
    readyCheckedAt = 0;
    constructor(db, cache) {
        this.db = db;
        this.cache = cache;
    }
    onModuleInit() {
        const kick = setTimeout(() => {
            void this.ensureBackfill().catch((e) => this.logger.error(`client stats backfill failed: ${e.message}`));
        }, BACKFILL_DELAY_MS);
        kick.unref();
        this.reconcileTimer = setInterval(() => {
            void this.reconcile(RECONCILE_DAYS).catch((e) => this.logger.error(`client stats reconcile failed: ${e.message}`));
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
    touchOrders(ids) {
        for (const id of ids)
            this.pendingOrders.add(String(id));
        this.schedule();
    }
    touchClients(ids) {
        for (const id of ids)
            if (id != null)
                this.pendingClients.add(String(id));
        this.schedule();
    }
    schedule() {
        if (this.pendingOrders.size + this.pendingClients.size >= FLUSH_AT) {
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
        const orderIds = [...this.pendingOrders];
        const clientIds = new Set(this.pendingClients);
        this.pendingOrders = new Set();
        this.pendingClients = new Set();
        if (orderIds.length === 0 && clientIds.size === 0)
            return this.flushing;
        this.flushing = this.flushing.then(async () => {
            try {
                for (let i = 0; i < orderIds.length; i += 1000) {
                    const slice = orderIds.slice(i, i + 1000).map((x) => BigInt(x));
                    const rows = await this.db.$queryRaw(generated_1.Prisma.sql `SELECT DISTINCT client_id FROM orders
                        WHERE id IN (${generated_1.Prisma.join(slice)}) AND client_id IS NOT NULL`);
                    for (const r of rows)
                        clientIds.add(String(r.client_id));
                }
                const changed = await this.syncMany([...clientIds].map((x) => BigInt(x)));
                if (changed > 0)
                    await this.cache.bumpVersion(exports.CLIENTS_NS);
            }
            catch (e) {
                this.logger.error(`client stats sync failed (${orderIds.length} order(s), ${clientIds.size} client(s)): ${e.message}`);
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
        const sorted = [...new Set(ids)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
        return this.db.$transaction(async (tx) => {
            await tx.$executeRaw(generated_1.Prisma.sql `
          INSERT IGNORE INTO client_stats (client_id)
          SELECT id FROM clients WHERE id IN (${generated_1.Prisma.join(sorted)})`);
            const locked = await tx.$queryRaw(generated_1.Prisma.sql `
          SELECT client_id, total, confirmed, cancelled, delivered, returned,
                 active, cod_usd, sales_usd, cod_local, sales_local, currency_code,
                 last_order_id, last_order_at
            FROM client_stats
           WHERE client_id IN (${generated_1.Prisma.join(sorted)})
           ORDER BY client_id
             FOR UPDATE`);
            if (locked.length === 0)
                return 0;
            const liveIds = locked.map((r) => r.client_id);
            const agg = await tx.$queryRaw(generated_1.Prisma.sql `
          SELECT o.client_id, o.merchant_id, ${exports.ORDER_AGG}, ${exports.ORDER_AGG_LOCAL}
            FROM orders o
            JOIN (SELECT o2.client_id, o2.merchant_id, MAX(o2.id) AS mid
                    FROM orders o2
                   WHERE o2.client_id IN (${generated_1.Prisma.join(liveIds)})
                     AND o2.deleted_at IS NULL AND o2.status <> 'duplicated'
                   GROUP BY o2.client_id, o2.merchant_id) m
              ON m.client_id = o.client_id AND m.merchant_id = o.merchant_id
            JOIN orders lo ON lo.id = m.mid
           WHERE o.client_id IN (${generated_1.Prisma.join(liveIds)})
             AND ${exports.ORDER_AGG_WHERE}
           GROUP BY o.client_id, o.merchant_id, lo.currency_code, lo.exchange_rate`);
            const lastIds = [...new Set(agg.map((r) => r.last_id))];
            const lastAt = new Map();
            if (lastIds.length) {
                const rows = await tx.$queryRaw(generated_1.Prisma.sql `SELECT id, created_at FROM orders WHERE id IN (${generated_1.Prisma.join(lastIds)})`);
                for (const r of rows)
                    lastAt.set(String(r.id), r.created_at);
            }
            const oldMerchantRows = await tx.$queryRaw(generated_1.Prisma.sql `
          SELECT client_id, merchant_id, total, confirmed, cancelled, delivered,
                 returned, active, cod_usd, sales_usd, cod_local, sales_local,
                 currency_code, last_order_id, last_order_at
            FROM client_merchant_stats
           WHERE client_id IN (${generated_1.Prisma.join(liveIds)})
           ORDER BY client_id, merchant_id
             FOR UPDATE`);
            const perMerchant = new Map();
            const perClient = new Map();
            for (const id of liveIds)
                perClient.set(String(id), emptyTotals());
            for (const r of agg) {
                const t = {
                    total: num(r.total),
                    confirmed: num(r.confirmed),
                    cancelled: num(r.cancelled),
                    delivered: num(r.delivered),
                    returned: num(r.returned),
                    active: num(r.active),
                    cod: dec(r.cod_usd).toDecimalPlaces(2),
                    sales: dec(r.sales_usd).toDecimalPlaces(2),
                    codLocal: dec(r.cod_local).toDecimalPlaces(2),
                    salesLocal: dec(r.sales_local).toDecimalPlaces(2),
                    currency: r.currency_code,
                    rate: r.main_rate == null ? null : dec(r.main_rate),
                    lastOrderId: r.last_id,
                    lastOrderAt: lastAt.get(String(r.last_id)) ?? null,
                };
                perMerchant.set(`${r.client_id}|${r.merchant_id}`, t);
            }
            const byClient = new Map();
            for (const [k, t] of perMerchant) {
                const cid = k.split('|')[0];
                byClient.set(cid, [...(byClient.get(cid) ?? []), t]);
            }
            for (const [cid, list] of byClient) {
                const main = list.reduce((a, b) => (b.lastOrderId > a.lastOrderId ? b : a));
                const c = perClient.get(cid) ?? emptyTotals();
                c.currency = main.currency;
                c.rate = main.rate;
                const into = (v, t) => t.currency === main.currency || !t.rate || t.rate.lte(0) || !main.rate
                    ? v
                    : v.div(t.rate).mul(main.rate);
                for (const t of list) {
                    c.total += t.total;
                    c.confirmed += t.confirmed;
                    c.cancelled += t.cancelled;
                    c.delivered += t.delivered;
                    c.returned += t.returned;
                    c.active += t.active;
                    c.cod = c.cod.plus(t.cod);
                    c.sales = c.sales.plus(t.sales);
                    c.codLocal = c.codLocal.plus(into(t.codLocal, t));
                    c.salesLocal = c.salesLocal.plus(into(t.salesLocal, t));
                    if (c.lastOrderId == null || t.lastOrderId > c.lastOrderId) {
                        c.lastOrderId = t.lastOrderId;
                        c.lastOrderAt = t.lastOrderAt;
                    }
                }
                c.codLocal = c.codLocal.toDecimalPlaces(2);
                c.salesLocal = c.salesLocal.toDecimalPlaces(2);
                perClient.set(cid, c);
            }
            const oldClient = new Map();
            for (const r of locked) {
                oldClient.set(String(r.client_id), {
                    total: num(r.total),
                    confirmed: num(r.confirmed),
                    cancelled: num(r.cancelled),
                    delivered: num(r.delivered),
                    returned: num(r.returned),
                    active: num(r.active),
                    cod: dec(r.cod_usd),
                    sales: dec(r.sales_usd),
                    codLocal: dec(r.cod_local),
                    salesLocal: dec(r.sales_local),
                    currency: r.currency_code,
                    rate: null,
                    lastOrderId: r.last_order_id,
                    lastOrderAt: r.last_order_at,
                });
            }
            const oldPer = new Map();
            for (const r of oldMerchantRows) {
                oldPer.set(`${r.client_id}|${r.merchant_id}`, {
                    total: num(r.total),
                    confirmed: num(r.confirmed),
                    cancelled: num(r.cancelled),
                    delivered: num(r.delivered),
                    returned: num(r.returned),
                    active: num(r.active),
                    cod: dec(r.cod_usd),
                    sales: dec(r.sales_usd),
                    codLocal: dec(r.cod_local),
                    salesLocal: dec(r.sales_local),
                    currency: r.currency_code,
                    rate: null,
                    lastOrderId: r.last_order_id,
                    lastOrderAt: r.last_order_at,
                });
            }
            const changedClients = new Set();
            for (const [cid, t] of perClient) {
                const prev = oldClient.get(cid);
                if (!prev || signature(prev) !== signature(t))
                    changedClients.add(cid);
            }
            const merchantDirty = new Set();
            for (const [k, t] of perMerchant) {
                const prev = oldPer.get(k);
                if (!prev || signature(prev) !== signature(t))
                    merchantDirty.add(k.split('|')[0]);
            }
            for (const k of oldPer.keys()) {
                if (!perMerchant.has(k))
                    merchantDirty.add(k.split('|')[0]);
            }
            if (changedClients.size === 0 && merchantDirty.size === 0)
                return 0;
            if (merchantDirty.size) {
                const dirty = [...merchantDirty].map((x) => BigInt(x));
                await tx.$executeRaw(generated_1.Prisma.sql `DELETE FROM client_merchant_stats WHERE client_id IN (${generated_1.Prisma.join(dirty)})`);
                const tuples = [];
                for (const [k, t] of perMerchant) {
                    const [cid, mid] = k.split('|');
                    if (!merchantDirty.has(cid))
                        continue;
                    const f = flagsOf(t);
                    tuples.push(generated_1.Prisma.sql `(${BigInt(mid)}, ${BigInt(cid)}, ${t.total}, ${t.confirmed}, ${t.cancelled}, ${t.delivered}, ${t.returned}, ${t.active}, ${t.cod}, ${t.sales}, ${t.codLocal}, ${t.salesLocal}, ${t.currency}, ${f.hasActive}, ${f.isJunk}, ${t.lastOrderId}, ${t.lastOrderAt})`);
                }
                for (let i = 0; i < tuples.length; i += 500) {
                    await tx.$executeRaw(generated_1.Prisma.sql `
              INSERT INTO client_merchant_stats
                (merchant_id, client_id, total, confirmed, cancelled, delivered,
                 returned, active, cod_usd, sales_usd, cod_local, sales_local,
                 currency_code, has_active, is_junk, last_order_id, last_order_at)
              VALUES ${generated_1.Prisma.join(tuples.slice(i, i + 500))}`);
                }
            }
            for (const cid of changedClients) {
                const t = perClient.get(cid);
                const f = flagsOf(t);
                await tx.$executeRaw(generated_1.Prisma.sql `
            UPDATE client_stats
               SET total = ${t.total}, confirmed = ${t.confirmed},
                   cancelled = ${t.cancelled}, delivered = ${t.delivered},
                   returned = ${t.returned}, active = ${t.active},
                   cod_usd = ${t.cod}, sales_usd = ${t.sales},
                   cod_local = ${t.codLocal}, sales_local = ${t.salesLocal},
                   currency_code = ${t.currency},
                   has_active = ${f.hasActive}, is_junk = ${f.isJunk},
                   last_order_id = ${t.lastOrderId}, last_order_at = ${t.lastOrderAt}
             WHERE client_id = ${BigInt(cid)}`);
            }
            return new Set([...changedClients, ...merchantDirty]).size;
        }, { timeout: 20_000, maxWait: 10_000 });
    }
    async isReady() {
        if (this.ready)
            return true;
        if (Date.now() - this.readyCheckedAt < 30_000)
            return false;
        this.readyCheckedAt = Date.now();
        try {
            const r = await this.db.$queryRaw(generated_1.Prisma.sql `SELECT 1 AS n FROM client_stats WHERE client_id = ${READY_ID} LIMIT 1`);
            this.ready = r.length > 0;
        }
        catch {
            this.ready = false;
        }
        return this.ready;
    }
    async ensureBackfill() {
        if (await this.isReady())
            return;
        const won = await this.cache.setNx(BACKFILL_LOCK, '1', BACKFILL_LOCK_TTL);
        if (!won)
            return;
        this.logger.warn('client stats not backfilled — running full backfill in the background');
        const t = Date.now();
        try {
            const r = await this.reconcile(null);
            this.logger.warn(`client stats backfill done: ${r.scanned} client(s) in ${((Date.now() - t) / 1000).toFixed(1)}s`);
        }
        finally {
            await this.cache.del(BACKFILL_LOCK);
        }
    }
    async reconcile(days) {
        let scanned = 0;
        let fixed = 0;
        if (days === null) {
            let after = 0n;
            for (;;) {
                const page = await this.db.$queryRaw(generated_1.Prisma.sql `SELECT id FROM clients WHERE id > ${after} ORDER BY id LIMIT ${CHUNK}`);
                if (page.length === 0)
                    break;
                const ids = page.map((r) => r.id);
                fixed += await this.syncChunk(ids);
                scanned += ids.length;
                after = ids[ids.length - 1];
            }
            await this.db.$executeRaw(generated_1.Prisma.sql `
        INSERT IGNORE INTO client_stats (client_id, is_hidden) VALUES (${READY_ID}, 1)`);
            this.ready = true;
        }
        else {
            const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
            let after = 0n;
            for (;;) {
                const page = await this.db.$queryRaw(generated_1.Prisma.sql `SELECT DISTINCT client_id FROM orders
                      WHERE updated_at >= ${since} AND client_id IS NOT NULL AND client_id > ${after}
                      ORDER BY client_id LIMIT ${CHUNK}`);
                if (page.length === 0)
                    break;
                const ids = page.map((r) => r.client_id);
                fixed += await this.syncChunk(ids);
                scanned += ids.length;
                after = ids[ids.length - 1];
            }
        }
        if (fixed > 0) {
            if (days !== null)
                this.logger.warn(`client stats reconcile corrected ${fixed} client(s)`);
            await this.cache.bumpVersion(exports.CLIENTS_NS);
        }
        else if (days === null) {
            await this.cache.bumpVersion(exports.CLIENTS_NS);
        }
        return { scanned, fixed };
    }
};
exports.ClientStatsService = ClientStatsService;
exports.ClientStatsService = ClientStatsService = ClientStatsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService])
], ClientStatsService);
//# sourceMappingURL=client-stats.service.js.map