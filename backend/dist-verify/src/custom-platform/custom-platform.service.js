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
var CustomPlatformService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.CustomPlatformService = void 0;
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:fs/promises");
const node_path_1 = require("node:path");
const node_zlib_1 = require("node:zlib");
const common_1 = require("@nestjs/common");
const generated_1 = require("../prisma/catalog/generated");
const app_exception_1 = require("../common/errors/app.exception");
const secret_box_1 = require("../common/crypto/secret-box");
const outbound_1 = require("../common/net/outbound");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const custom_platform_source_1 = require("./custom-platform.source");
const custom_platform_mapping_1 = require("./custom-platform.mapping");
const truthy = (v) => v === true || Number(v) === 1;
const HEADER_NAME = /^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,100}$/;
const RESERVED = new Set(['host', 'content-length', 'content-type', 'connection', 'transfer-encoding']);
let CustomPlatformService = class CustomPlatformService {
    static { CustomPlatformService_1 = this; }
    db;
    source;
    logger = new common_1.Logger(CustomPlatformService_1.name);
    pushing = new Set();
    static TEST_TIMEOUT_MS = 30_000;
    static PUSH_TIMEOUT_MS = 180_000;
    static PAYLOAD_DIR = process.env.CUSTOM_PLATFORM_PAYLOAD_DIR ?? (0, node_path_1.join)(process.cwd(), 'logs', 'custom-platform');
    static MAX_ATTEMPTS = 3;
    static BATCH_SIZE = 50;
    static BATCH_GAP_MS = 1_000;
    constructor(db, source) {
        this.db = db;
        this.source = source;
    }
    headersOf(r) {
        if (!r.headers_enc || r.headers_enc.length === 0)
            return [];
        try {
            return JSON.parse((0, secret_box_1.open)(r.headers_enc));
        }
        catch (e) {
            this.logger.error(`custom platform ${r.id}: cannot open headers — ${e.message}`);
            return [];
        }
    }
    toPlatform(r, names) {
        const mid = r.marketer_id === null || r.marketer_id === undefined ? null : String(r.marketer_id);
        return {
            id: Number(r.id),
            name: r.name,
            baseUrl: r.base_url,
            locale: r.locale,
            marketerId: mid,
            marketerName: mid ? (names?.get(mid) ?? `#${mid}`) : null,
            productsEnabled: truthy(r.products_enabled),
            webhookEnabled: truthy(r.webhook_enabled),
            headers: this.headersOf(r).map((h) => ({
                key: h.key,
                masked: h.value.length <= 4 ? '••••' : `••••${h.value.slice(-4)}`,
            })),
            createdAt: r.created_at,
        };
    }
    async platformRow(id) {
        const rows = await this.db.$queryRaw `
      SELECT id, name, base_url, headers_enc, locale, marketer_id, created_at
        FROM custom_platforms WHERE id = ${id} AND deleted_at IS NULL`;
        if (!rows[0])
            throw app_exception_1.AppException.notFound('Platform not found');
        return rows[0];
    }
    async merchantNames(rows) {
        const ids = [...new Set(rows.map((r) => r.marketer_id).filter((x) => x !== null && x !== undefined))];
        const out = new Map();
        if (ids.length === 0)
            return out;
        const us = await this.db.$queryRaw `
      SELECT id, username, email FROM users WHERE id IN (${generated_1.Prisma.join(ids)})`;
        for (const u of us)
            out.set(String(u.id), u.username || u.email || `#${u.id}`);
        return out;
    }
    async list() {
        const rows = await this.db.$queryRaw `
      SELECT p.id, p.name, p.base_url, p.headers_enc, p.locale, p.marketer_id, p.created_at,
             (SELECT MAX(f.enabled) FROM custom_platform_feeds f WHERE f.platform_id = p.id) AS products_enabled,
             (SELECT MAX(w.enabled) FROM custom_platform_webhooks w WHERE w.platform_id = p.id) AS webhook_enabled
        FROM custom_platforms p WHERE p.deleted_at IS NULL ORDER BY p.name, p.id LIMIT 500`;
        const names = await this.merchantNames(rows);
        return rows.map((r) => this.toPlatform(r, names));
    }
    async get(id) {
        const r = await this.platformRow(id);
        return this.toPlatform(r, await this.merchantNames([r]));
    }
    async fingerprint(platformId, parts) {
        const p = await this.platformRow(platformId);
        return (0, node_crypto_1.createHash)('sha256')
            .update(JSON.stringify([p.base_url, this.headersOf(p), ...parts]))
            .digest('hex');
    }
    async save(input, actorId) {
        const name = input.name.trim();
        if (!name || name.length > 120)
            throw app_exception_1.AppException.validation('Name is required (max 120).');
        let baseUrl;
        try {
            baseUrl = (0, custom_platform_mapping_1.feedUrl)(input.baseUrl, '').replace(/\/+$/, '');
        }
        catch (e) {
            throw app_exception_1.AppException.validation(`Base URL: ${e.message}`);
        }
        if (baseUrl.length > 500)
            throw app_exception_1.AppException.validation('Base URL is too long.');
        if (!/^\d{1,18}$/.test(input.marketerId))
            throw app_exception_1.AppException.validation('Pick the merchant this store belongs to.');
        const marketer = BigInt(input.marketerId);
        const u = await this.db.$queryRaw `SELECT id FROM users WHERE id = ${marketer}`;
        if (!u[0])
            throw app_exception_1.AppException.validation('No user has that ID.');
        const old = input.id ? this.headersOf(await this.platformRow(input.id)) : [];
        const seen = new Set();
        const headers = [];
        for (const h of input.headers) {
            const key = h.key.trim();
            if (!key)
                continue;
            const lk = key.toLowerCase();
            if (!HEADER_NAME.test(key))
                throw app_exception_1.AppException.validation(`Header "${key}" is not a valid name.`);
            if (RESERVED.has(lk))
                throw app_exception_1.AppException.validation(`Header "${key}" is set by us and cannot be overridden.`);
            if (seen.has(lk))
                throw app_exception_1.AppException.validation(`Header "${key}" appears twice.`);
            seen.add(lk);
            const value = h.value === '' ? (old.find((o) => o.key.toLowerCase() === lk)?.value ?? '') : h.value;
            if (!value)
                throw app_exception_1.AppException.validation(`Header "${key}" needs a value.`);
            if (value.length > 1000 || /[\r\n]/.test(value))
                throw app_exception_1.AppException.validation(`Header "${key}" value is invalid.`);
            headers.push({ key, value });
        }
        if (headers.length > 10)
            throw app_exception_1.AppException.validation('At most 10 credential headers.');
        if (headers.length && !(0, secret_box_1.secretBoxReady)())
            throw app_exception_1.AppException.validation('Server secret key is not configured; credentials cannot be stored.');
        const enc = headers.length ? (0, secret_box_1.seal)(JSON.stringify(headers)) : null;
        let id = input.id;
        if (id) {
            await this.db.$executeRaw `
        UPDATE custom_platforms SET name = ${name}, base_url = ${baseUrl},
               headers_enc = ${enc}, locale = ${input.locale}, marketer_id = ${marketer}
         WHERE id = ${id} AND deleted_at IS NULL`;
        }
        else {
            await this.db.$transaction(async (tx) => {
                await tx.$executeRaw `
          INSERT INTO custom_platforms (name, base_url, headers_enc, locale, marketer_id, created_by)
          VALUES (${name}, ${baseUrl}, ${enc}, ${input.locale}, ${marketer}, ${actorId})`;
                const r = await tx.$queryRaw `SELECT LAST_INSERT_ID() AS id`;
                id = Number(r[0].id);
                await tx.$executeRaw `
          INSERT INTO custom_platform_feeds (platform_id, kind, method, path, mapping_json)
          VALUES (${id}, 'products', 'POST', '', ${JSON.stringify(custom_platform_mapping_1.DEFAULT_MAPPING)})`;
            });
        }
        await this.reconcileEnabled(id);
        return this.get(id);
    }
    async remove(id) {
        await this.db.$transaction([
            this.db.$executeRaw `UPDATE custom_platforms SET deleted_at = NOW() WHERE id = ${id} AND deleted_at IS NULL`,
            this.db.$executeRaw `UPDATE custom_platform_feeds SET enabled = 0 WHERE platform_id = ${id}`,
        ]);
    }
    hashOf(p, f) {
        return (0, node_crypto_1.createHash)('sha256')
            .update(JSON.stringify([
            f.method,
            (0, custom_platform_mapping_1.feedUrl)(p.base_url, f.path),
            this.headersOf(p),
            p.locale,
            (0, custom_platform_mapping_1.fingerprintMapping)(f.mapping),
        ]))
            .digest('hex');
    }
    async feedRow(platformId, kind) {
        const rows = await this.db.$queryRaw `
      SELECT id, platform_id, kind, method, path, mapping_json, tested_hash, tested_at,
             enabled, last_run_at, last_run_ok
        FROM custom_platform_feeds WHERE platform_id = ${platformId} AND kind = ${kind}`;
        if (!rows[0])
            throw app_exception_1.AppException.notFound('Feed not found');
        return rows[0];
    }
    mappingOf(r) {
        const raw = typeof r.mapping_json === 'string' ? JSON.parse(r.mapping_json) : r.mapping_json;
        try {
            return (0, custom_platform_mapping_1.normaliseMapping)(raw);
        }
        catch {
            return custom_platform_mapping_1.DEFAULT_MAPPING;
        }
    }
    toFeed(p, r) {
        const mapping = this.mappingOf(r);
        const cur = this.hashOf(p, { method: r.method, path: r.path, mapping });
        return {
            id: Number(r.id),
            platformId: Number(r.platform_id),
            kind: r.kind,
            method: r.method,
            path: r.path,
            url: (0, custom_platform_mapping_1.feedUrl)(p.base_url, r.path),
            mapping,
            enabled: truthy(r.enabled),
            tested: r.tested_hash === cur,
            testedAt: r.tested_at,
            lastRunAt: r.last_run_at,
            lastRunOk: r.last_run_ok === null ? null : truthy(r.last_run_ok),
        };
    }
    async feed(platformId, kind) {
        if (kind !== 'products')
            throw app_exception_1.AppException.validation('Coming soon.');
        const p = await this.platformRow(platformId);
        return this.toFeed(p, await this.feedRow(platformId, kind));
    }
    async saveFeed(platformId, kind, input) {
        if (kind !== 'products')
            throw app_exception_1.AppException.validation('Coming soon.');
        let mapping;
        try {
            mapping = (0, custom_platform_mapping_1.normaliseMapping)(input.mapping);
            (0, custom_platform_mapping_1.feedUrl)((await this.platformRow(platformId)).base_url, input.path);
        }
        catch (e) {
            throw app_exception_1.AppException.validation(e.message);
        }
        const path = input.path.trim();
        if (path.length > 500)
            throw app_exception_1.AppException.validation('Path is too long.');
        await this.db.$executeRaw `
      UPDATE custom_platform_feeds
         SET method = ${input.method}, path = ${path}, mapping_json = ${JSON.stringify(mapping)}
       WHERE platform_id = ${platformId} AND kind = ${kind}`;
        await this.reconcileEnabled(platformId);
        return this.feed(platformId, kind);
    }
    async reconcileEnabled(platformId) {
        const p = await this.platformRow(platformId);
        const feeds = await this.db.$queryRaw `
      SELECT id, platform_id, kind, method, path, mapping_json, tested_hash, tested_at,
             enabled, last_run_at, last_run_ok
        FROM custom_platform_feeds WHERE platform_id = ${platformId} AND enabled = 1`;
        for (const f of feeds) {
            if (!this.toFeed(p, f).tested) {
                await this.db.$executeRaw `UPDATE custom_platform_feeds SET enabled = 0 WHERE id = ${f.id}`;
            }
        }
    }
    async setEnabled(platformId, kind, enabled) {
        const f = await this.feed(platformId, kind);
        if (enabled && !f.tested)
            throw app_exception_1.AppException.validation('Run a successful test request with the current settings first.', {
                rule: 'custom_platform_untested',
            });
        const p = await this.platformRow(platformId);
        const hash = this.hashOf(p, f);
        const n = await this.db.$executeRaw `
      UPDATE custom_platform_feeds SET enabled = ${enabled ? 1 : 0}
       WHERE id = ${f.id} AND (${enabled ? 0 : 1} = 1 OR tested_hash = ${hash})`;
        if (n === 0)
            throw app_exception_1.AppException.conflict('Settings changed — test again.');
        return this.feed(platformId, kind);
    }
    async preview(platformId) {
        const p = await this.platformRow(platformId);
        const f = this.toFeed(p, await this.feedRow(platformId, 'products'));
        const product = await this.source.first(p.locale);
        return { product, body: product ? (0, custom_platform_mapping_1.buildBody)([product], f.mapping) : null };
    }
    async test(platformId) {
        const p = await this.platformRow(platformId);
        const row = await this.feedRow(platformId, 'products');
        const f = this.toFeed(p, row);
        const product = await this.source.first(p.locale);
        if (!product)
            throw app_exception_1.AppException.validation('There is no drop-shipping product to test with.');
        const body = JSON.stringify((0, custom_platform_mapping_1.buildBody)([product], f.mapping));
        const res = await this.send(p, f, body, CustomPlatformService_1.TEST_TIMEOUT_MS, 1);
        const run = await this.logRun(f.id, 'test', [product], Buffer.byteLength(body), res, body);
        if (res.ok) {
            const hash = this.hashOf(p, f);
            await this.db.$executeRaw `
        UPDATE custom_platform_feeds SET tested_hash = ${hash}, tested_at = NOW() WHERE id = ${f.id}`;
        }
        return { run, feed: await this.feed(platformId, 'products') };
    }
    async pushAll(feedId, manual = false) {
        if (this.pushing.has(feedId))
            return null;
        this.pushing.add(feedId);
        try {
            return await this.doPush(feedId, manual);
        }
        finally {
            this.pushing.delete(feedId);
        }
    }
    isPushing(feedId) {
        return this.pushing.has(feedId);
    }
    async pushNow(platformId) {
        const p = await this.platformRow(platformId);
        const f = this.toFeed(p, await this.feedRow(platformId, 'products'));
        if (!f.tested)
            throw app_exception_1.AppException.validation('Run a successful test request with the current settings first.', {
                rule: 'custom_platform_untested',
            });
        if (this.pushing.has(f.id))
            throw app_exception_1.AppException.conflict('A push is already running for this store.');
        void this.pushAll(f.id, true).catch((e) => this.logger.error(`custom platform feed ${f.id} manual push crashed: ${e.message}`));
    }
    async doPush(feedId, manual) {
        const rows = await this.db.$queryRaw `
      SELECT f.id, f.platform_id, f.kind, f.method, f.path, f.mapping_json, f.tested_hash,
             f.tested_at, f.enabled, f.last_run_at, f.last_run_ok, p.deleted_at
        FROM custom_platform_feeds f JOIN custom_platforms p ON p.id = f.platform_id
       WHERE f.id = ${feedId}`;
        const row = rows[0];
        if (!row || row.deleted_at || (!manual && !truthy(row.enabled)))
            return null;
        const p = await this.platformRow(Number(row.platform_id));
        const f = this.toFeed(p, row);
        if (!f.tested) {
            await this.db.$executeRaw `UPDATE custom_platform_feeds SET enabled = 0 WHERE id = ${f.id}`;
            return null;
        }
        const all = await this.source.all(p.locale);
        const prev = await this.pushedHashes(f.id);
        const base = {
            ...f.mapping,
            product: { ...f.mapping.product, ...Object.fromEntries(custom_platform_mapping_1.ADDED_PRODUCT_FIELDS.map((k) => [k, ''])) },
            sku: { ...f.mapping.sku, ...Object.fromEntries(custom_platform_mapping_1.ADDED_SKU_FIELDS.map((k) => [k, ''])) },
        };
        const sha = (v) => (0, node_crypto_1.createHash)('sha256').update(JSON.stringify(v)).digest('hex');
        const hashes = new Map();
        const changed = all.filter((prod) => {
            const h = sha((0, custom_platform_mapping_1.mapProduct)(prod, base));
            hashes.set(Number(prod.id), h);
            const old = prev.get(Number(prod.id));
            return old !== h && old !== sha((0, custom_platform_mapping_1.mapProduct)(prod, f.mapping));
        });
        if (changed.length === 0) {
            return this.logRun(f.id, 'cron', [], 0, {
                ok: true, status: null, attempts: 0, durationMs: 0, excerpt: null, error: null,
            });
        }
        let last = null;
        for (let i = 0; i < changed.length; i += CustomPlatformService_1.BATCH_SIZE) {
            if (i > 0)
                await new Promise((r) => setTimeout(r, CustomPlatformService_1.BATCH_GAP_MS));
            const batch = changed.slice(i, i + CustomPlatformService_1.BATCH_SIZE);
            const body = JSON.stringify((0, custom_platform_mapping_1.buildBody)(batch, f.mapping));
            const res = await this.send(p, f, body, CustomPlatformService_1.PUSH_TIMEOUT_MS, CustomPlatformService_1.MAX_ATTEMPTS);
            if (res.ok)
                await this.rememberPushed(f.id, batch.map((c) => [Number(c.id), hashes.get(Number(c.id))]));
            last = await this.logRun(f.id, 'cron', batch, Buffer.byteLength(body), res, body);
            if (!res.ok)
                break;
        }
        return last;
    }
    async pushedHashes(feedId) {
        const rows = await this.db.$queryRaw `
      SELECT product_id, payload_hash FROM custom_platform_pushed WHERE feed_id = ${feedId}`;
        return new Map(rows.map((r) => [Number(r.product_id), r.payload_hash]));
    }
    async rememberPushed(feedId, rows) {
        for (let i = 0; i < rows.length; i += 500) {
            const chunk = rows.slice(i, i + 500);
            await this.db.$executeRaw `
        INSERT INTO custom_platform_pushed (feed_id, product_id, payload_hash)
        VALUES ${generated_1.Prisma.join(chunk.map(([id, h]) => generated_1.Prisma.sql `(${feedId}, ${id}, ${h})`))}
        ON DUPLICATE KEY UPDATE payload_hash = VALUES(payload_hash)`;
        }
    }
    async sendOnce(platformId, method, path, body) {
        const p = await this.platformRow(platformId);
        return this.send(p, { url: (0, custom_platform_mapping_1.feedUrl)(p.base_url, path), method }, body, CustomPlatformService_1.TEST_TIMEOUT_MS, 1);
    }
    signingSecretFor(platformId) {
        return `whsec_${(0, secret_box_1.deriveSecret)(`custom-platform-sign-v1:${platformId}`)}`;
    }
    async signingSecret(platformId) {
        await this.platformRow(platformId);
        return this.signingSecretFor(platformId);
    }
    async send(p, f, body, timeoutMs, maxAttempts) {
        const headers = {
            'Content-Type': 'application/json',
            Accept: 'application/json',
        };
        for (const h of this.headersOf(p))
            headers[h.key] = h.value;
        const ts = String(Math.floor(Date.now() / 1000));
        headers[outbound_1.TIMESTAMP_HEADER] = ts;
        headers[outbound_1.SIGNATURE_HEADER] = (0, outbound_1.signBody)(this.signingSecretFor(p.id), ts, body);
        const started = Date.now();
        let last = { ok: false, status: null, attempts: 0, durationMs: 0, excerpt: null, error: null };
        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
            const ctl = new AbortController();
            const t = setTimeout(() => ctl.abort(), timeoutMs);
            try {
                const res = await (0, outbound_1.safeRequest)(f.url, { method: f.method, headers, body, signal: ctl.signal });
                const text = res.text;
                last = {
                    ok: res.status >= 200 && res.status < 300,
                    status: res.status,
                    attempts: attempt,
                    durationMs: Date.now() - started,
                    excerpt: text || null,
                    error: res.status >= 200 && res.status < 300 ? null : `HTTP ${res.status}`,
                };
                const retryable = res.status >= 500 || res.status === 408 || res.status === 429;
                if (last.ok || !retryable)
                    return last;
            }
            catch (e) {
                const err = e;
                last = {
                    ok: false,
                    status: null,
                    attempts: attempt,
                    durationMs: Date.now() - started,
                    excerpt: null,
                    error: err.name === 'AbortError' ? `Timed out after ${timeoutMs / 1000}s` : err.message.slice(0, 1000),
                };
            }
            finally {
                clearTimeout(t);
            }
            if (attempt < maxAttempts)
                await new Promise((r) => setTimeout(r, [5_000, 30_000][attempt - 1] ?? 60_000));
        }
        return last;
    }
    async logRun(feedId, trigger, products, bytes, r, body) {
        const skuCount = products.reduce((n, p) => n + p.skus.length, 0);
        await this.db.$executeRaw `
      INSERT INTO custom_platform_runs
        (feed_id, \`trigger\`, product_count, sku_count, payload_bytes, attempts, http_status,
         ok, duration_ms, response_excerpt, error)
      VALUES (${feedId}, ${trigger}, ${products.length}, ${skuCount}, ${bytes}, ${r.attempts},
              ${r.status}, ${r.ok ? 1 : 0}, ${r.durationMs}, ${r.excerpt}, ${r.error})`;
        await this.db.$executeRaw `
      UPDATE custom_platform_feeds SET last_run_at = NOW(), last_run_ok = ${r.ok ? 1 : 0} WHERE id = ${feedId}`;
        const level = r.ok ? 'log' : 'warn';
        this.logger[level](`custom platform feed ${feedId} ${trigger}: ${r.ok ? 'OK' : 'FAILED'} status=${r.status ?? '-'} ` +
            `products=${products.length} bytes=${bytes} attempts=${r.attempts}${r.error ? ` error=${r.error}` : ''}`);
        const run = (await this.runs(feedId, 1))[0];
        if (body === undefined)
            return run;
        await this.keepPayload(run, feedId, body);
        return { ...run, hasPayload: true };
    }
    async keepPayload(run, feedId, body) {
        try {
            await this.db.$executeRaw `
        INSERT INTO custom_platform_run_payloads (run_id, body_gzip)
        VALUES (${run.id}, ${(0, node_zlib_1.gzipSync)(Buffer.from(body, 'utf8'))})
        ON DUPLICATE KEY UPDATE body_gzip = VALUES(body_gzip)`;
        }
        catch (e) {
            this.logger.error(`custom platform run ${run.id} payload not stored in DB: ${e.message}`);
        }
        try {
            const at = new Date(run.createdAt);
            const pad = (n) => String(n).padStart(2, '0');
            const day = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
            const dir = (0, node_path_1.join)(CustomPlatformService_1.PAYLOAD_DIR, `feed-${feedId}`, day);
            await (0, promises_1.mkdir)(dir, { recursive: true });
            await (0, promises_1.writeFile)((0, node_path_1.join)(dir, `${pad(at.getHours())}${pad(at.getMinutes())}${pad(at.getSeconds())}-run${run.id}-${run.trigger}.json`), body);
        }
        catch (e) {
            this.logger.error(`custom platform run ${run.id} payload file not written: ${e.message}`);
        }
    }
    async ownerOfFeed(feedId) {
        const r = await this.db.$queryRaw `
      SELECT p.marketer_id FROM custom_platform_feeds f
        JOIN custom_platforms p ON p.id = f.platform_id
       WHERE f.id = ${feedId} AND p.deleted_at IS NULL`;
        return r[0]?.marketer_id ?? null;
    }
    async payloadOf(runId) {
        const rows = await this.db.$queryRaw `
      SELECT pl.body_gzip, r.feed_id, r.created_at, r.\`trigger\`
        FROM custom_platform_run_payloads pl JOIN custom_platform_runs r ON r.id = pl.run_id
       WHERE pl.run_id = ${runId}`;
        const r = rows[0];
        if (!r)
            return null;
        return {
            body: (0, node_zlib_1.gunzipSync)(r.body_gzip).toString('utf8'),
            feedId: Number(r.feed_id),
            createdAt: r.created_at,
            trigger: r.trigger,
        };
    }
    async runs(feedId, limit = 50) {
        const rows = await this.db.$queryRaw `
      SELECT id, \`trigger\`, product_count, sku_count, payload_bytes, attempts, http_status, ok,
             duration_ms, response_excerpt, error, created_at,
             EXISTS (SELECT 1 FROM custom_platform_run_payloads pl WHERE pl.run_id = custom_platform_runs.id) AS has_payload
        FROM custom_platform_runs WHERE feed_id = ${feedId} ORDER BY id DESC LIMIT ${Math.min(limit, 200)}`;
        return rows.map((r) => ({
            id: Number(r.id),
            trigger: r.trigger,
            productCount: Number(r.product_count),
            skuCount: Number(r.sku_count),
            payloadBytes: Number(r.payload_bytes),
            attempts: Number(r.attempts),
            httpStatus: r.http_status === null ? null : Number(r.http_status),
            ok: truthy(r.ok),
            durationMs: Number(r.duration_ms),
            responseExcerpt: r.response_excerpt ?? null,
            hasPayload: truthy(r.has_payload),
            error: r.error ?? null,
            createdAt: r.created_at,
        }));
    }
};
exports.CustomPlatformService = CustomPlatformService;
exports.CustomPlatformService = CustomPlatformService = CustomPlatformService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        custom_platform_source_1.CustomPlatformSource])
], CustomPlatformService);
//# sourceMappingURL=custom-platform.service.js.map