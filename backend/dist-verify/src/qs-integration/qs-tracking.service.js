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
var QsTrackingService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.QsTrackingService = void 0;
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const app_exception_1 = require("../common/errors/app.exception");
const cache_service_1 = require("../cache/cache.service");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const qs_gateway_service_1 = require("./qs-gateway.service");
const qs_account_router_service_1 = require("./qs-account-router.service");
const orders_service_1 = require("../orders/orders.service");
const activity_service_1 = require("../activity/activity.service");
const qs_payload_1 = require("./qs-payload");
const visibleTo = (v, merchantId) => v.viewAll ||
    merchantId === v.userId ||
    (v.agencyIds?.some((i) => i === merchantId) ?? false);
const REFRESH_COOLDOWN_S = 60;
const TIMELINE_TTL_S = 6 * 3600;
const SYNC_CONCURRENCY = 4;
const trackKey = (shipmentId) => `qs:track:${shipmentId}`;
let QsTrackingService = QsTrackingService_1 = class QsTrackingService {
    db;
    gateway;
    cache;
    router;
    activity;
    orders;
    logger = new common_1.Logger(QsTrackingService_1.name);
    constructor(db, gateway, cache, router, activity, orders) {
        this.db = db;
        this.gateway = gateway;
        this.cache = cache;
        this.router = router;
        this.activity = activity;
        this.orders = orders;
    }
    async find(awb, v) {
        const [row] = await this.db.$queryRaw `
      SELECT s.id, s.order_id, s.account_id, s.awb, s.qs_substatus, s.qs_updated_on,
             s.history_synced_at, s.manual_refresh_at, o.merchant_id, c.code AS country_code
        FROM qs_shipments s
        JOIN orders o ON o.id = s.order_id
        JOIN countries c ON c.id = o.country_id
       WHERE s.awb = ${awb.trim()} AND o.deleted_at IS NULL
       ORDER BY s.id DESC LIMIT 1`;
        if (!row || !visibleTo(v, BigInt(row.merchant_id))) {
            throw app_exception_1.AppException.notFound('Shipment not found');
        }
        return row;
    }
    async readTimeline(row) {
        const [fresh] = await this.db.$queryRaw `SELECT qs_substatus, qs_updated_on, history_synced_at
        FROM qs_shipments WHERE id = ${row.id}`;
        const events = await this.db.$queryRaw `SELECT status, event_at, reason, proof_url FROM qs_shipment_events
       WHERE shipment_id = ${row.id} ORDER BY event_at DESC, id DESC`;
        return {
            awb: row.awb,
            orderId: row.order_id.toString(),
            currentStatus: fresh?.qs_substatus ?? null,
            updatedAt: fresh?.qs_updated_on ?? null,
            syncedAt: fresh?.history_synced_at
                ? fresh.history_synced_at.toISOString()
                : null,
            events: events.map((e) => ({
                status: e.status,
                at: e.event_at,
                reason: e.reason || null,
                proofUrl: e.proof_url || null,
            })),
        };
    }
    withCooldown(t, row) {
        const next = row.manual_refresh_at
            ? new Date(row.manual_refresh_at.getTime() + REFRESH_COOLDOWN_S * 1000)
            : null;
        return {
            ...t,
            nextRefreshAt: next && next.getTime() > Date.now() ? next : null,
        };
    }
    async publicView(awb) {
        const [row] = await this.db.$queryRaw `
      SELECT s.id, s.awb, s.order_id FROM qs_shipments s
        JOIN orders o ON o.id = s.order_id
       WHERE s.awb = ${awb.trim()} AND o.deleted_at IS NULL
       ORDER BY s.id DESC LIMIT 1`;
        if (!row)
            return null;
        const t = await this.cache.getOrLoad(trackKey(row.id), TIMELINE_TTL_S, () => this.readTimeline(row));
        return t.events.length === 0 ? null : t;
    }
    async awbForOrder(orderId, v) {
        const [r] = await this.db.$queryRaw `
      SELECT s.awb, o.merchant_id
        FROM qs_shipments s JOIN orders o ON o.id = s.order_id
       WHERE s.order_id = ${orderId} AND s.awb IS NOT NULL AND o.deleted_at IS NULL
       ORDER BY s.epoch DESC, s.id DESC LIMIT 1`;
        if (!r || !visibleTo(v, BigInt(r.merchant_id))) {
            throw app_exception_1.AppException.notFound('Shipment not found');
        }
        return r.awb;
    }
    async setAwb(orderId, awb, actorId) {
        const next = awb.trim();
        if (!/^[A-Za-z0-9_-]{4,40}$/.test(next)) {
            throw app_exception_1.AppException.validation('The AWB must be 4–40 letters, digits, "-" or "_".', { field: 'awb' });
        }
        const out = await this.db.$transaction(async (tx) => {
            const [o] = await tx.$queryRaw `
        SELECT status, epoch FROM orders
         WHERE id = ${orderId} AND deleted_at IS NULL FOR UPDATE`;
            if (!o)
                throw app_exception_1.AppException.notFound('Order not found');
            if (o.status !== 'dip') {
                throw app_exception_1.AppException.validation('The AWB can only be changed while the order is in DIP.');
            }
            const [dup] = await tx.$queryRaw `
        SELECT order_id FROM qs_shipments
         WHERE awb = ${next} AND order_id <> ${orderId} LIMIT 1`;
            if (dup) {
                throw app_exception_1.AppException.conflict(`This AWB already belongs to order #${dup.order_id}.`);
            }
            const epoch = Number(o.epoch);
            const [s] = await tx.$queryRaw `
        SELECT id, awb FROM qs_shipments
         WHERE order_id = ${orderId} AND epoch = ${epoch} FOR UPDATE`;
            if (s) {
                if (s.awb === next)
                    return { shipmentId: s.id, old: s.awb, changed: false };
                await tx.$executeRaw `
          UPDATE qs_shipments
             SET awb = ${next}, account_id = NULL, state = 'pushed',
                 qs_status_code = NULL, qs_substatus = NULL, qs_updated_on = NULL,
                 history_synced_at = NULL, last_polled_at = NULL, terminal_at = NULL,
                 last_error = NULL, move_error = NULL,
                 pushed_at = COALESCE(pushed_at, NOW()),
                 order_moved_at = COALESCE(order_moved_at, NOW())
           WHERE id = ${s.id}`;
                await tx.$executeRaw `DELETE FROM qs_shipment_events WHERE shipment_id = ${s.id}`;
                return { shipmentId: s.id, old: s.awb, changed: true };
            }
            await tx.$executeRaw `
        INSERT INTO qs_shipments
          (order_id, epoch, qs_reference, awb, state, pushed_at, order_moved_at)
        VALUES (${orderId}, ${epoch}, ${(0, qs_payload_1.qsReference)(orderId, epoch)}, ${next},
                'pushed', NOW(), NOW())`;
            const [c] = await tx.$queryRaw `
        SELECT id FROM qs_shipments WHERE order_id = ${orderId} AND epoch = ${epoch}`;
            return { shipmentId: c.id, old: null, changed: true };
        });
        await this.orders.invalidateAwbWrite(orderId);
        if (out.changed) {
            await this.cache.del(trackKey(out.shipmentId)).catch(() => undefined);
            this.activity.record({
                action: 'order.awb_changed',
                entityType: 'order',
                entityId: orderId,
                entityLabel: orderId.toString(),
                summary: `Order ${orderId}: AWB ${out.old ?? 'none'} → ${next}`,
                diff: { awb: [out.old, next] },
                actorId,
            });
            await this.syncShipment(out.shipmentId);
        }
        return next;
    }
    async view(awb, v) {
        const row = await this.find(awb, v);
        let t = await this.cache.getOrLoad(trackKey(row.id), TIMELINE_TTL_S, () => this.readTimeline(row));
        if (t.events.length === 0) {
            await this.pull(row);
            await this.cache.del(trackKey(row.id)).catch(() => undefined);
            t = await this.readTimeline(row);
        }
        return this.withCooldown(t, row);
    }
    async refresh(awb, v) {
        const row = await this.find(awb, v);
        const claimed = await this.db.$executeRaw `
      UPDATE qs_shipments SET manual_refresh_at = NOW()
       WHERE id = ${row.id}
         AND (manual_refresh_at IS NULL
              OR manual_refresh_at < NOW() - INTERVAL ${REFRESH_COOLDOWN_S} SECOND)`;
        if (claimed === 0) {
            throw app_exception_1.AppException.conflict('Please try again in a moment.', {
                rule: 'rate_limited',
            });
        }
        const ok = await this.pull(row);
        if (!ok) {
            throw app_exception_1.AppException.conflict('The carrier could not be reached right now. Please try again later.');
        }
        await this.cache.del(trackKey(row.id)).catch(() => undefined);
        const fresh = await this.find(awb, v);
        return this.withCooldown(await this.readTimeline(fresh), fresh);
    }
    async pull(row) {
        return (await this.pullReturning(row)) !== null;
    }
    async pullReturning(row) {
        const ids = await this.router.accountsFor(row.country_code, row.account_id);
        const hit = await this.router.firstHit(ids, async (accountId) => {
            const r = await this.gateway.statusHistory(accountId, row.awb);
            return r.ok
                ? { kind: 'hit', value: r.data }
                : { kind: 'miss', reason: r.message, down: r.kind !== 'business' };
        });
        if (!hit.ok) {
            this.logger.warn(`QS history ${row.awb}: ${hit.misses.map((m) => m.reason).join(' | ') || 'no QS account'}`);
            return null;
        }
        if (row.account_id === null || Number(row.account_id) !== hit.accountId) {
            await this.db.$executeRaw `
        UPDATE qs_shipments SET account_id = ${hit.accountId} WHERE id = ${row.id}`;
        }
        await this.store(row.id, hit.value);
        return hit.value;
    }
    async store(shipmentId, h) {
        let inserted = 0;
        const rows = h.events.filter((e) => e.status || e.at);
        for (let i = 0; i < rows.length; i += 100) {
            const part = rows.slice(i, i + 100);
            const args = [];
            const ph = part.map((e) => {
                const key = (0, node_crypto_1.createHash)('md5')
                    .update(`${e.status}|${e.at}|${e.reason ?? ''}`)
                    .digest('hex');
                args.push(shipmentId, key, e.status.slice(0, 190), e.at.slice(0, 30), e.reason ? e.reason.slice(0, 500) : null, e.proofUrl ? e.proofUrl.slice(0, 500) : null);
                return '(?,?,?,?,?,?)';
            });
            inserted += await this.db.$executeRawUnsafe(`INSERT IGNORE INTO qs_shipment_events
           (shipment_id, event_key, status, event_at, reason, proof_url)
         VALUES ${ph.join(',')}`, ...args);
        }
        await this.db.$executeRaw `
      UPDATE qs_shipments
         SET qs_status_code = ${h.currentCode}, qs_substatus = ${h.currentSubstatus},
             qs_updated_on = ${h.updatedAt}, history_synced_at = NOW()
       WHERE id = ${shipmentId}`;
        await this.cache.del(trackKey(shipmentId)).catch(() => undefined);
        await this.orders.invalidateQsByShipment(shipmentId);
        return inserted;
    }
    async syncOpen(limit = 2000) {
        const rows = await this.db.$queryRaw `
      SELECT s.id, s.order_id, s.account_id, s.awb, s.qs_substatus, s.qs_updated_on,
             s.history_synced_at, s.manual_refresh_at, o.merchant_id, c.code AS country_code
        FROM qs_shipments s
        JOIN orders o ON o.id = s.order_id
        JOIN countries c ON c.id = o.country_id
       WHERE s.state = 'pushed' AND s.awb IS NOT NULL
         AND o.status IN ('wfd','dip') AND o.deleted_at IS NULL
       ORDER BY COALESCE(s.history_synced_at, '1970-01-01'), s.id
       LIMIT ${limit}`;
        const out = { checked: 0, added: 0 };
        let cursor = 0;
        const worker = async () => {
            while (cursor < rows.length) {
                const row = rows[cursor++];
                out.checked++;
                if (await this.pull(row))
                    out.added++;
            }
        };
        await Promise.all(Array.from({ length: Math.min(SYNC_CONCURRENCY, rows.length) }, worker));
        return out;
    }
    async pullHistory(shipmentId) {
        const [row] = await this.db.$queryRaw `
      SELECT s.id, s.order_id, s.account_id, s.awb, s.qs_substatus, s.qs_updated_on,
             s.history_synced_at, s.manual_refresh_at, 0 AS merchant_id, c.code AS country_code
        FROM qs_shipments s
        JOIN orders o ON o.id = s.order_id
        JOIN countries c ON c.id = o.country_id
       WHERE s.id = ${shipmentId}`;
        if (!row?.awb)
            return null;
        return this.pullReturning(row);
    }
    async syncShipment(shipmentId) {
        const [row] = await this.db.$queryRaw `
      SELECT s.id, s.order_id, s.account_id, s.awb, s.qs_substatus, s.qs_updated_on,
             s.history_synced_at, s.manual_refresh_at, 0 AS merchant_id, c.code AS country_code
        FROM qs_shipments s
        JOIN orders o ON o.id = s.order_id
        JOIN countries c ON c.id = o.country_id
       WHERE s.id = ${shipmentId}`;
        if (row?.awb)
            await this.pull(row).catch(() => false);
    }
};
exports.QsTrackingService = QsTrackingService;
exports.QsTrackingService = QsTrackingService = QsTrackingService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        qs_gateway_service_1.QsGateway,
        cache_service_1.CacheService,
        qs_account_router_service_1.QsAccountRouter,
        activity_service_1.ActivityService,
        orders_service_1.OrdersService])
], QsTrackingService);
//# sourceMappingURL=qs-tracking.service.js.map