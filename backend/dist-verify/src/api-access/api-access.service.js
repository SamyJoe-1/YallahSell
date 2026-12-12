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
var ApiAccessService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.ApiAccessService = exports.ipFailKey = exports.ipBanKey = exports.blkKey = exports.rlKey = exports.hourBucket = exports.DEFAULT_HOURLY_LIMIT = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const generated_1 = require("../prisma/catalog/generated");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
const app_exception_1 = require("../common/errors/app.exception");
const admin_util_1 = require("../admin/admin.util");
const api_access_keys_1 = require("./api-access.keys");
exports.DEFAULT_HOURLY_LIMIT = 20;
const LOG_RETENTION_DAYS = 90;
const PRUNE_EVERY_MS = 6 * 3600_000;
const hourBucket = (now = Date.now()) => Math.floor(now / 3_600_000);
exports.hourBucket = hourBucket;
const rlKey = (keyId, hour = (0, exports.hourBucket)()) => `apiacc:rl:${keyId}:${hour}`;
exports.rlKey = rlKey;
const blkKey = (keyId) => `apiacc:blk:${keyId}`;
exports.blkKey = blkKey;
const ipBanKey = (ip) => `apiacc:ipban:${ip}`;
exports.ipBanKey = ipBanKey;
const ipFailKey = (ip) => `apiacc:ipfail:${ip}`;
exports.ipFailKey = ipFailKey;
const SORTS = {
    createdAt: generated_1.Prisma.sql `k.id`,
    lastUsedAt: generated_1.Prisma.sql `k.last_used_at`,
    hourlyLimit: generated_1.Prisma.sql `k.hourly_limit`,
    merchant: generated_1.Prisma.sql `u.first_name`,
};
let ApiAccessService = ApiAccessService_1 = class ApiAccessService {
    db;
    cache;
    config;
    logger = new common_1.Logger(ApiAccessService_1.name);
    timer;
    constructor(db, cache, config) {
        this.db = db;
        this.cache = cache;
        this.config = config;
    }
    onModuleInit() {
        this.timer = setInterval(() => void this.prune(), PRUNE_EVERY_MS);
        this.timer.unref();
    }
    onModuleDestroy() {
        if (this.timer)
            clearInterval(this.timer);
    }
    secret() {
        const s = this.config.get('API_KEY_SECRET');
        if (!s || s.length < 32) {
            throw app_exception_1.AppException.validation('API_KEY_SECRET is not configured (min 32 chars).');
        }
        return s;
    }
    async list(a) {
        const where = [generated_1.Prisma.sql `k.deleted_at IS NULL`];
        const q = a.search?.trim();
        if (q) {
            const tokens = q.split(/\s+/).filter(Boolean).slice(0, 5);
            for (const tok of tokens) {
                const like = `%${tok.replace(/[%_\\]/g, '\\$&')}%`;
                where.push(/^\d+$/.test(tok)
                    ? generated_1.Prisma.sql `(k.merchant_id = ${BigInt(tok)} OR k.key_last4 LIKE ${like})`
                    : generated_1.Prisma.sql `(u.first_name LIKE ${like} OR u.last_name LIKE ${like} OR u.username LIKE ${like} OR k.key_last4 LIKE ${like})`);
            }
        }
        if (a.enabled !== null && a.enabled !== undefined) {
            where.push(generated_1.Prisma.sql `k.enabled = ${a.enabled ? 1 : 0}`);
        }
        if (a.marketplace !== null && a.marketplace !== undefined) {
            where.push(generated_1.Prisma.sql `k.can_marketplace = ${a.marketplace ? 1 : 0}`);
        }
        const w = generated_1.Prisma.join(where, ' AND ');
        const [{ n }] = await this.db.$queryRaw `
      SELECT COUNT(*) AS n FROM api_access_keys k JOIN users u ON u.id = k.merchant_id WHERE ${w}`;
        const { skip, take, info } = (0, admin_util_1.paginate)({ page: a.page, perPage: a.perPage }, Number(n));
        const col = SORTS[a.sort ?? ''] ?? SORTS.createdAt;
        const dir = a.dir === 'asc' ? generated_1.Prisma.sql `ASC` : generated_1.Prisma.sql `DESC`;
        const rows = await this.db.$queryRaw `
      SELECT k.id, k.merchant_id, u.first_name, u.last_name, u.username, k.key_last4,
             k.enabled, k.can_marketplace, k.can_bulk_orders, k.hourly_limit, k.last_used_at,
             k.created_at, k.rotated_at
        FROM api_access_keys k JOIN users u ON u.id = k.merchant_id
       WHERE ${w}
       ORDER BY ${col} ${dir}, k.id DESC
       LIMIT ${take} OFFSET ${skip}`;
        const hour = (0, exports.hourBucket)();
        const keys = rows.flatMap((r) => [(0, exports.rlKey)(r.id, hour), (0, exports.blkKey)(r.id)]);
        const vals = keys.length ? await this.cache.mgetStrings(keys) : [];
        return {
            rows: rows.map((r, i) => ({
                id: r.id.toString(),
                merchantId: r.merchant_id.toString(),
                merchantName: `${r.first_name ?? ''} ${r.last_name ?? ''}`.trim() || r.username || `#${r.merchant_id}`,
                keyLast4: r.key_last4,
                enabled: Number(r.enabled) === 1,
                canMarketplace: Number(r.can_marketplace) === 1,
                canBulkOrders: Number(r.can_bulk_orders) === 1,
                hourlyLimit: Number(r.hourly_limit),
                usedThisHour: Number(vals[i * 2] ?? 0) || 0,
                blocked: vals[i * 2 + 1] != null,
                lastUsedAt: r.last_used_at?.toISOString() ?? null,
                createdAt: r.created_at.toISOString(),
                rotatedAt: r.rotated_at?.toISOString() ?? null,
            })),
            pageInfo: info,
        };
    }
    async generate(merchantId, actorId) {
        const ok = await this.db.users.findFirst({
            where: {
                id: merchantId,
                deleted_at: null,
                user_roles: { some: { roles: { key: { in: ['merchant', 'agency'] } } } },
            },
            select: { id: true },
        });
        if (!ok)
            throw app_exception_1.AppException.validation('That account is not an active merchant.');
        const key = (0, api_access_keys_1.generateKey)(this.secret());
        try {
            await this.db.$executeRaw `
        INSERT INTO api_access_keys (merchant_id, key_hash, key_last4, hourly_limit, created_by)
        VALUES (${merchantId}, ${(0, api_access_keys_1.hashKey)(key)}, ${key.slice(-4)}, ${exports.DEFAULT_HOURLY_LIMIT}, ${actorId})`;
        }
        catch (e) {
            if (String(e.message).includes('uq_api_key_live_merchant')) {
                throw app_exception_1.AppException.conflict('This merchant already has an access key.');
            }
            throw e;
        }
        const [row] = await this.db.$queryRaw `
      SELECT id FROM api_access_keys WHERE key_hash = ${(0, api_access_keys_1.hashKey)(key)} LIMIT 1`;
        this.logger.log(`api key generated: merchant=${merchantId} by=${actorId}`);
        return { id: row.id.toString(), key };
    }
    async regenerate(id, actorId) {
        const key = (0, api_access_keys_1.generateKey)(this.secret());
        const n = await this.db.$executeRaw `
      UPDATE api_access_keys
         SET key_hash = ${(0, api_access_keys_1.hashKey)(key)}, key_last4 = ${key.slice(-4)}, rotated_at = NOW()
       WHERE id = ${id} AND deleted_at IS NULL`;
        if (n === 0)
            throw app_exception_1.AppException.notFound('Access key not found');
        await this.cache.del((0, exports.rlKey)(id), (0, exports.blkKey)(id), `apiacc:over:${id}:${(0, exports.hourBucket)()}`);
        this.logger.log(`api key regenerated: key=${id} by=${actorId}`);
        return { id: id.toString(), key };
    }
    async setEnabled(id, enabled) {
        await this.mustUpdate(await this.db.$executeRaw `UPDATE api_access_keys SET enabled = ${enabled ? 1 : 0} WHERE id = ${id} AND deleted_at IS NULL`, id);
    }
    async setMarketplace(id, allowed) {
        await this.mustUpdate(await this.db.$executeRaw `UPDATE api_access_keys SET can_marketplace = ${allowed ? 1 : 0} WHERE id = ${id} AND deleted_at IS NULL`, id);
    }
    async setBulkOrders(id, allowed) {
        await this.mustUpdate(await this.db.$executeRaw `UPDATE api_access_keys SET can_bulk_orders = ${allowed ? 1 : 0} WHERE id = ${id} AND deleted_at IS NULL`, id);
    }
    async setLimit(id, limit) {
        await this.mustUpdate(await this.db.$executeRaw `UPDATE api_access_keys SET hourly_limit = ${limit} WHERE id = ${id} AND deleted_at IS NULL`, id);
    }
    async remove(id, actorId) {
        await this.mustUpdate(await this.db.$executeRaw `UPDATE api_access_keys SET deleted_at = NOW(), enabled = 0 WHERE id = ${id} AND deleted_at IS NULL`, id);
        await this.cache.del((0, exports.rlKey)(id), (0, exports.blkKey)(id));
        this.logger.log(`api key deleted: key=${id} by=${actorId}`);
    }
    async unblock(id) {
        const h = (0, exports.hourBucket)();
        await this.cache.del((0, exports.blkKey)(id), (0, exports.rlKey)(id, h), (0, exports.rlKey)(id, h - 1), `apiacc:over:${id}:${h}`, `apiacc:over:${id}:${h - 1}`);
    }
    async unblockIp(ip) {
        await this.cache.del((0, exports.ipBanKey)(ip), (0, exports.ipFailKey)(ip));
    }
    async mustUpdate(affected, id) {
        if (affected === 0)
            throw app_exception_1.AppException.notFound(`Access key ${id} not found`);
    }
    async logs(keyId, page, perPage, status) {
        const st = status ? generated_1.Prisma.sql `AND status = ${status}` : generated_1.Prisma.empty;
        const [{ n }] = await this.db.$queryRaw `
      SELECT COUNT(*) AS n FROM api_access_logs WHERE key_id = ${keyId} ${st}`;
        const { skip, take, info } = (0, admin_util_1.paginate)({ page, perPage }, Number(n));
        const rows = await this.db.$queryRaw `
      SELECT id, endpoint, status, latency_ms, ip, query, created_at
        FROM api_access_logs WHERE key_id = ${keyId} ${st}
       ORDER BY id DESC LIMIT ${take} OFFSET ${skip}`;
        return {
            rows: rows.map((r) => ({
                id: r.id.toString(),
                endpoint: r.endpoint,
                status: Number(r.status),
                latencyMs: Number(r.latency_ms),
                ip: r.ip,
                query: r.query,
                createdAt: r.created_at.toISOString(),
            })),
            pageInfo: info,
        };
    }
    async verify(hash) {
        if (!/^[0-9a-f]{64}$/.test(hash))
            return null;
        const [r] = await this.db.$queryRaw `
      SELECT id, merchant_id, enabled, can_marketplace, can_bulk_orders, hourly_limit
        FROM api_access_keys WHERE key_hash = ${hash} AND deleted_at IS NULL LIMIT 1`;
        if (!r)
            return null;
        return {
            keyId: r.id.toString(),
            merchantId: r.merchant_id.toString(),
            enabled: Number(r.enabled) === 1,
            canMarketplace: Number(r.can_marketplace) === 1,
            canBulkOrders: Number(r.can_bulk_orders) === 1,
            hourlyLimit: Number(r.hourly_limit),
        };
    }
    async writeLogs(entries) {
        const clean = entries
            .slice(0, 200)
            .filter((e) => /^\d{1,19}$/.test(e.keyId))
            .map((e) => ({
            keyId: BigInt(e.keyId),
            endpoint: String(e.endpoint).slice(0, 40),
            status: Math.min(599, Math.max(100, Math.trunc(e.status) || 500)),
            latency: Math.min(3_600_000, Math.max(0, Math.trunc(e.latencyMs) || 0)),
            ip: String(e.ip).slice(0, 45),
            query: e.query ? String(e.query).slice(0, 300) : null,
        }));
        if (!clean.length)
            return 0;
        const ids = [...new Set(clean.map((c) => c.keyId))];
        const owners = await this.db.$queryRaw `
      SELECT id, merchant_id FROM api_access_keys WHERE id IN (${generated_1.Prisma.join(ids)})`;
        const owner = new Map(owners.map((o) => [o.id.toString(), o.merchant_id]));
        const values = clean
            .filter((c) => owner.has(c.keyId.toString()))
            .map((c) => generated_1.Prisma.sql `(${c.keyId}, ${owner.get(c.keyId.toString())}, ${c.endpoint}, ${c.status}, ${c.latency}, ${c.ip}, ${c.query})`);
        if (!values.length)
            return 0;
        await this.db.$executeRaw `
      INSERT INTO api_access_logs (key_id, merchant_id, endpoint, status, latency_ms, ip, query)
      VALUES ${generated_1.Prisma.join(values)}`;
        await this.db.$executeRaw `
      UPDATE api_access_keys SET last_used_at = NOW()
       WHERE id IN (${generated_1.Prisma.join(ids)})
         AND (last_used_at IS NULL OR last_used_at < NOW() - INTERVAL 5 MINUTE)`;
        return values.length;
    }
    async prune() {
        try {
            const n = await this.db.$executeRaw `
        DELETE FROM api_access_logs
         WHERE created_at < NOW() - INTERVAL ${LOG_RETENTION_DAYS} DAY LIMIT 50000`;
            if (n > 0)
                this.logger.log(`pruned ${n} api access log rows`);
        }
        catch (e) {
            this.logger.warn(`api log prune failed: ${e.message}`);
        }
    }
};
exports.ApiAccessService = ApiAccessService;
exports.ApiAccessService = ApiAccessService = ApiAccessService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        config_1.ConfigService])
], ApiAccessService);
//# sourceMappingURL=api-access.service.js.map