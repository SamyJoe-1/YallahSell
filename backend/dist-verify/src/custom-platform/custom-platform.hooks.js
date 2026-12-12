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
var CustomPlatformHooks_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.CustomPlatformHooks = exports.SAMPLE_BODY = void 0;
exports.buildHookBody = buildHookBody;
const common_1 = require("@nestjs/common");
const generated_1 = require("../prisma/catalog/generated");
const app_exception_1 = require("../common/errors/app.exception");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const custom_platform_service_1 = require("./custom-platform.service");
const custom_platform_mapping_1 = require("./custom-platform.mapping");
exports.SAMPLE_BODY = {
    reference: 'TEST',
    ext_reference: 'TEST-EXT',
    status_from: 'pending',
    status_to: 'confirmed',
};
const BACKOFF_MIN = [1, 5, 30, 120, 360, 720, 1440];
const MAX_ATTEMPTS = 8;
function buildHookBody(o) {
    return { reference: o.orderId, ext_reference: o.extReference || null, status_from: o.from, status_to: o.to };
}
const truthy = (v) => v === true || Number(v) === 1;
let CustomPlatformHooks = class CustomPlatformHooks {
    static { CustomPlatformHooks_1 = this; }
    db;
    platforms;
    logger = new common_1.Logger(CustomPlatformHooks_1.name);
    static TICK_MS = 15_000;
    timer;
    running = false;
    constructor(db, platforms) {
        this.db = db;
        this.platforms = platforms;
    }
    onModuleInit() {
        this.timer = setInterval(() => void this.tick(), CustomPlatformHooks_1.TICK_MS);
        this.timer.unref();
    }
    onModuleDestroy() {
        if (this.timer)
            clearInterval(this.timer);
    }
    async row(platformId) {
        const r = await this.db.$queryRaw `
      SELECT w.id, w.platform_id, p.marketer_id, w.method, w.path, w.enabled, w.tested_hash, w.tested_at, w.cursor_id
        FROM custom_platform_webhooks w
        JOIN custom_platforms p ON p.id = w.platform_id
       WHERE w.platform_id = ${platformId}`;
        return r[0] ?? null;
    }
    currentHash(platformId, method, path) {
        return this.platforms.fingerprint(platformId, ['webhook', method, path]);
    }
    async get(platformId) {
        const p = await this.platforms.get(platformId);
        const r = await this.row(platformId);
        if (!r) {
            return {
                platformId,
                marketerId: p.marketerId ?? '',
                method: 'POST',
                path: '',
                url: (0, custom_platform_mapping_1.feedUrl)(p.baseUrl, ''),
                enabled: false,
                tested: false,
                testedAt: null,
                pending: 0,
                dead: 0,
                sample: exports.SAMPLE_BODY,
            };
        }
        const c = await this.db.$queryRaw `
      SELECT state, COUNT(*) AS n FROM custom_platform_hook_queue
       WHERE webhook_id = ${r.id} AND state IN ('pending','dead') GROUP BY state`;
        const n = (s) => Number(c.find((x) => x.state === s)?.n ?? 0);
        const tested = !!r.tested_hash && r.tested_hash === (await this.currentHash(platformId, r.method, r.path));
        return {
            platformId,
            marketerId: p.marketerId ?? '',
            method: r.method,
            path: r.path,
            url: (0, custom_platform_mapping_1.feedUrl)(p.baseUrl, r.path),
            enabled: truthy(r.enabled) && tested,
            tested,
            testedAt: r.tested_at,
            pending: n('pending'),
            dead: n('dead'),
            sample: exports.SAMPLE_BODY,
        };
    }
    async save(platformId, input) {
        const p = await this.platforms.get(platformId);
        try {
            (0, custom_platform_mapping_1.feedUrl)(p.baseUrl, input.path);
        }
        catch (e) {
            throw app_exception_1.AppException.validation(e.message);
        }
        if (!p.marketerId)
            throw app_exception_1.AppException.validation('Link this store to a merchant first (Edit store).');
        const path = input.path.trim().slice(0, 500);
        const old = await this.row(platformId);
        const changed = !old || old.method !== input.method || old.path !== path;
        await this.db.$executeRaw `
      INSERT INTO custom_platform_webhooks (platform_id, marketer_id, method, path, config_json)
      VALUES (${platformId}, ${BigInt(p.marketerId)}, ${input.method}, ${path}, JSON_OBJECT())
      ON DUPLICATE KEY UPDATE marketer_id = VALUES(marketer_id), method = VALUES(method), path = VALUES(path),
        enabled = IF(${changed ? 1 : 0} = 1, 0, enabled)`;
        return this.get(platformId);
    }
    async test(platformId) {
        const r = await this.row(platformId);
        if (!r)
            throw app_exception_1.AppException.validation('Save the webhook endpoint first.');
        const result = await this.platforms.sendOnce(platformId, r.method, r.path, JSON.stringify(exports.SAMPLE_BODY));
        if (result.ok) {
            const h = await this.currentHash(platformId, r.method, r.path);
            await this.db.$executeRaw `
        UPDATE custom_platform_webhooks SET tested_hash = ${h}, tested_at = NOW() WHERE id = ${r.id}`;
        }
        return { hook: await this.get(platformId), result, sent: exports.SAMPLE_BODY };
    }
    async setEnabled(platformId, enabled) {
        const r = await this.row(platformId);
        if (!r)
            throw app_exception_1.AppException.validation('Save the webhook endpoint first.');
        if (enabled) {
            const hash = await this.currentHash(platformId, r.method, r.path);
            if (r.tested_hash !== hash)
                throw app_exception_1.AppException.validation('Send a successful test request with the current settings first.', {
                    rule: 'custom_platform_untested',
                });
            const m = await this.db.$queryRaw `SELECT MAX(id) AS m FROM activity_log`;
            await this.db.$executeRaw `
        UPDATE custom_platform_webhooks SET enabled = 1, cursor_id = ${m[0]?.m ?? 0}
         WHERE id = ${r.id} AND tested_hash = ${hash}`;
        }
        else {
            await this.db.$executeRaw `UPDATE custom_platform_webhooks SET enabled = 0 WHERE id = ${r.id}`;
        }
        return this.get(platformId);
    }
    async deliveries(platformId, limit = 50) {
        const r = await this.row(platformId);
        if (!r)
            return [];
        const rows = await this.db.$queryRaw `
      SELECT id, order_id, status, state, attempts, http_status, last_error, created_at, body_json,
             JSON_UNQUOTE(JSON_EXTRACT(body_json, '$.status_from')) AS status_from
        FROM custom_platform_hook_queue WHERE webhook_id = ${r.id}
       ORDER BY id DESC LIMIT ${Math.min(limit, 200)}`;
        return rows.map((x) => ({
            id: Number(x.id),
            orderId: String(x.order_id),
            statusFrom: String(x.status_from ?? ''),
            status: String(x.status),
            state: x.state,
            attempts: Number(x.attempts),
            httpStatus: x.http_status === null ? null : Number(x.http_status),
            error: x.last_error ?? null,
            payloadJson: x.body_json == null ? null : typeof x.body_json === 'string' ? x.body_json : JSON.stringify(x.body_json),
            createdAt: x.created_at,
        }));
    }
    async tick() {
        if (this.running)
            return;
        this.running = true;
        try {
            const hooks = await this.db.$queryRaw `
        SELECT w.id, w.platform_id, p.marketer_id, w.method, w.path, w.enabled, w.tested_hash, w.tested_at, w.cursor_id
          FROM custom_platform_webhooks w
          JOIN custom_platforms p ON p.id = w.platform_id AND p.deleted_at IS NULL
         WHERE w.enabled = 1 AND p.marketer_id IS NOT NULL`;
            for (const h of hooks) {
                try {
                    const hash = await this.currentHash(Number(h.platform_id), h.method, h.path);
                    if (h.tested_hash !== hash) {
                        await this.db.$executeRaw `UPDATE custom_platform_webhooks SET enabled = 0 WHERE id = ${h.id}`;
                        continue;
                    }
                    await this.discover(h);
                    await this.deliver(h);
                }
                catch (e) {
                    this.logger.warn(`webhook ${h.id} tick failed (orders unaffected): ${e.message}`);
                }
            }
            await this.db.$executeRaw `
        DELETE FROM custom_platform_hook_queue
         WHERE state <> 'pending' AND created_at < NOW() - INTERVAL 30 DAY LIMIT 5000`;
        }
        catch (e) {
            this.logger.warn(`webhook tick failed (orders unaffected): ${e.message}`);
        }
        finally {
            this.running = false;
        }
    }
    async discover(h) {
        const events = await this.db.$queryRaw `
      SELECT id, entity_id, diff_json FROM activity_log
       WHERE id > ${h.cursor_id} AND occurred_at >= NOW() - INTERVAL 2 DAY
         AND action IN ('order.status_changed', 'order.reset', 'order.refunded') AND entity_type = 'order'
       ORDER BY id LIMIT 500`;
        if (events.length === 0)
            return;
        const ids = [
            ...new Set(events.map((e) => e.entity_id).filter((x) => /^\d+$/.test(x))),
        ].map((x) => BigInt(x));
        const mine = new Map();
        if (ids.length) {
            const os = await this.db.$queryRaw `
        SELECT id, reference FROM orders
         WHERE id IN (${generated_1.Prisma.join(ids)}) AND merchant_id = ${h.marketer_id}`;
            for (const o of os)
                mine.set(String(o.id), o.reference);
        }
        for (const e of events) {
            if (!mine.has(e.entity_id))
                continue;
            let from;
            let to;
            try {
                const st = JSON.parse(e.diff_json ?? '{}').status;
                from = st?.[0] ?? undefined;
                to = st?.[1] ?? undefined;
            }
            catch {
            }
            if (!from || !to || from === to)
                continue;
            const body = buildHookBody({
                orderId: e.entity_id,
                extReference: mine.get(e.entity_id) ?? null,
                from,
                to,
            });
            await this.db.$executeRaw `
        INSERT IGNORE INTO custom_platform_hook_queue (webhook_id, activity_id, order_id, status, body_json)
        VALUES (${h.id}, ${e.id}, ${BigInt(e.entity_id)}, ${to}, ${JSON.stringify(body)})`;
        }
        const last = events[events.length - 1].id;
        await this.db.$executeRaw `
      UPDATE custom_platform_webhooks SET cursor_id = ${last} WHERE id = ${h.id} AND cursor_id < ${last}`;
    }
    async deliver(h) {
        const due = await this.db.$queryRaw `
      SELECT id, attempts, body_json FROM custom_platform_hook_queue
       WHERE webhook_id = ${h.id} AND state = 'pending' AND next_at <= NOW()
       ORDER BY id LIMIT 50`;
        for (const q of due) {
            const claimed = await this.db.$executeRaw `
        UPDATE custom_platform_hook_queue SET next_at = NOW() + INTERVAL 5 MINUTE
         WHERE id = ${q.id} AND state = 'pending' AND next_at <= NOW()`;
            if (claimed === 0)
                continue;
            const body = typeof q.body_json === 'string' ? q.body_json : JSON.stringify(q.body_json);
            const res = await this.platforms.sendOnce(Number(h.platform_id), h.method, h.path, body);
            const attempts = Number(q.attempts) + 1;
            const detail = [res.error, res.excerpt ? `response: ${res.excerpt}` : null]
                .filter(Boolean).join(' | ').slice(0, 990) || null;
            if (res.ok) {
                await this.db.$executeRaw `
          UPDATE custom_platform_hook_queue SET state = 'done', attempts = ${attempts},
                 http_status = ${res.status}, last_error = NULL, done_at = NOW() WHERE id = ${q.id}`;
                continue;
            }
            const permanent = res.status !== null && res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429;
            if (permanent || attempts >= MAX_ATTEMPTS) {
                await this.db.$executeRaw `
          UPDATE custom_platform_hook_queue SET state = 'dead', attempts = ${attempts},
                 http_status = ${res.status}, last_error = ${detail} WHERE id = ${q.id}`;
            }
            else {
                const mins = BACKOFF_MIN[attempts - 1] ?? 1440;
                await this.db.$executeRaw `
          UPDATE custom_platform_hook_queue SET attempts = ${attempts}, http_status = ${res.status},
                 last_error = ${detail}, next_at = NOW() + INTERVAL ${mins} MINUTE WHERE id = ${q.id}`;
            }
        }
    }
};
exports.CustomPlatformHooks = CustomPlatformHooks;
exports.CustomPlatformHooks = CustomPlatformHooks = CustomPlatformHooks_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        custom_platform_service_1.CustomPlatformService])
], CustomPlatformHooks);
//# sourceMappingURL=custom-platform.hooks.js.map