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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
var CacheService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.CacheService = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const ioredis_1 = __importDefault(require("ioredis"));
let CacheService = class CacheService {
    static { CacheService_1 = this; }
    config;
    logger = new common_1.Logger(CacheService_1.name);
    redis;
    up = false;
    inflight = new Map();
    verMemo = new Map();
    static VER_MEMO_MS = 5_000;
    constructor(config) {
        this.config = config;
    }
    onModuleInit() {
        const url = this.config.get('redisUrl') || 'redis://localhost:6379';
        this.redis = new ioredis_1.default(url, {
            lazyConnect: false,
            enableOfflineQueue: false,
            connectTimeout: 2_000,
            commandTimeout: 1_000,
            maxRetriesPerRequest: 0,
            retryStrategy: (times) => Math.min(30_000, 1_000 * 2 ** times),
        });
        this.redis.on('ready', () => {
            this.up = true;
            this.logger.log(`Redis cache connected (${url.replace(/\/\/.*@/, '//***@')})`);
        });
        let failureLogged = false;
        this.redis.on('error', (e) => {
            if (this.up || !failureLogged) {
                this.logger.error(`Redis cache unavailable — falling back to DB reads: ${e.message}`);
                failureLogged = true;
            }
            this.up = false;
        });
        this.redis.on('end', () => {
            this.up = false;
        });
    }
    async onModuleDestroy() {
        await this.redis?.quit().catch(() => this.redis?.disconnect());
    }
    get isUp() {
        return this.up;
    }
    async getOrLoad(key, ttlSec, loader) {
        if (this.up && this.redis) {
            try {
                const hit = await this.redis.get(key);
                if (hit !== null)
                    return JSON.parse(hit);
            }
            catch {
            }
        }
        const pending = this.inflight.get(key);
        if (pending)
            return pending;
        const p = (async () => {
            const value = await loader();
            if (this.up && this.redis) {
                try {
                    await this.redis.set(key, JSON.stringify(value), 'EX', ttlSec);
                }
                catch {
                }
            }
            return value;
        })().finally(() => this.inflight.delete(key));
        this.inflight.set(key, p);
        return p;
    }
    async get(key) {
        if (!this.up || !this.redis)
            return null;
        try {
            const raw = await this.redis.get(key);
            return raw === null ? null : JSON.parse(raw);
        }
        catch {
            return null;
        }
    }
    async set(key, value, ttlSec) {
        if (!this.up || !this.redis)
            return;
        try {
            await this.redis.set(key, JSON.stringify(value), 'EX', ttlSec);
        }
        catch {
        }
    }
    async setNx(key, value, ttlSec) {
        if (!this.up || !this.redis) {
            throw new Error('Redis unavailable — cannot claim key');
        }
        const res = await this.redis.set(key, value, 'EX', ttlSec, 'NX');
        return res === 'OK';
    }
    async getDel(key) {
        if (!this.up || !this.redis)
            return null;
        try {
            return await this.redis.getdel(key);
        }
        catch {
            return null;
        }
    }
    async mgetStrings(keys) {
        if (keys.length === 0)
            return [];
        if (!this.up || !this.redis)
            return keys.map(() => null);
        try {
            return await this.redis.mget(...keys);
        }
        catch {
            return keys.map(() => null);
        }
    }
    async msetEx(entries, ttlSec) {
        if (!this.up || !this.redis || entries.length === 0)
            return;
        try {
            const p = this.redis.pipeline();
            for (const [k, v] of entries)
                p.set(k, v, 'EX', ttlSec);
            await p.exec();
        }
        catch {
        }
    }
    async del(...keys) {
        if (!this.up || !this.redis || keys.length === 0)
            return;
        try {
            await this.redis.del(...keys);
        }
        catch (e) {
            this.logger.warn(`cache.del failed for [${keys.join(', ')}] — reader falls back to TTL: ${e.message}`);
        }
    }
    async bumpVersion(ns) {
        this.verMemo.delete(ns);
        if (!this.up || !this.redis)
            return;
        try {
            await this.redis.incr(`ver:${ns}`);
        }
        catch (e) {
            this.logger.warn(`cache.bumpVersion failed for "${ns}" — reader falls back to TTL: ${e.message}`);
        }
    }
    static SCAN_COUNT = 500;
    static UNLINK_BATCH = 500;
    static MAX_SCAN_ITERATIONS = 20_000;
    async scan(pattern, onBatch) {
        if (!this.up || !this.redis)
            return { visited: 0, truncated: false };
        let cursor = '0';
        let visited = 0;
        let iterations = 0;
        do {
            const [next, keys] = await this.redis.scan(cursor, 'MATCH', pattern, 'COUNT', CacheService_1.SCAN_COUNT);
            cursor = next;
            if (keys.length > 0) {
                visited += keys.length;
                await onBatch(keys);
            }
            if (++iterations >= CacheService_1.MAX_SCAN_ITERATIONS) {
                this.logger.warn(`SCAN "${pattern}" hit the iteration guard after ${visited} keys — result is partial.`);
                return { visited, truncated: true };
            }
        } while (cursor !== '0');
        return { visited, truncated: false };
    }
    async countMatching(pattern) {
        const { visited, truncated } = await this.scan(pattern, async () => { });
        return { count: visited, truncated };
    }
    async delMatching(pattern, opts) {
        if (!this.up || !this.redis)
            return { deleted: 0, truncated: false };
        let deleted = 0;
        let buffer = [];
        const flushBuffer = async () => {
            if (buffer.length === 0 || !this.redis)
                return;
            const batch = buffer;
            buffer = [];
            try {
                const pipeline = this.redis.pipeline();
                for (let i = 0; i < batch.length; i += CacheService_1.UNLINK_BATCH) {
                    pipeline.unlink(...batch.slice(i, i + CacheService_1.UNLINK_BATCH));
                }
                const res = await pipeline.exec();
                for (const [, n] of res ?? [])
                    deleted += Number(n ?? 0);
            }
            catch {
            }
        };
        const { truncated } = await this.scan(pattern, async (keys) => {
            buffer.push(...(opts?.keep ? keys.filter((k) => !opts.keep(k)) : keys));
            if (buffer.length >= CacheService_1.UNLINK_BATCH)
                await flushBuffer();
        });
        await flushBuffer();
        return { deleted, truncated };
    }
    async inspect(keys) {
        if (!this.up || !this.redis || keys.length === 0)
            return [];
        try {
            const pipeline = this.redis.pipeline();
            for (const k of keys)
                pipeline.ttl(k);
            const res = await pipeline.exec();
            return keys.map((key, i) => {
                const ttl = Number(res?.[i]?.[1] ?? -2);
                return { key, exists: ttl !== -2, ttl };
            });
        }
        catch {
            return [];
        }
    }
    async stats() {
        if (!this.up || !this.redis)
            return { up: false, totalKeys: 0, usedMemory: '—' };
        try {
            const [dbsize, info] = await Promise.all([
                this.redis.dbsize(),
                this.redis.info('memory'),
            ]);
            const human = /used_memory_human:(\S+)/.exec(info)?.[1] ?? '—';
            return { up: true, totalKeys: dbsize, usedMemory: human };
        }
        catch {
            return { up: false, totalKeys: 0, usedMemory: '—' };
        }
    }
    async hincrBatch(key, deltas, ttlSec) {
        if (!this.up || !this.redis || deltas.size === 0)
            return;
        try {
            const pipeline = this.redis.pipeline();
            for (const [field, by] of deltas)
                pipeline.hincrby(key, field, by);
            if (ttlSec > 0)
                pipeline.expire(key, ttlSec);
            await pipeline.exec();
        }
        catch {
        }
    }
    async incrWindow(key, ttlSec) {
        if (!this.up || !this.redis)
            return this.localIncr(key, ttlSec);
        try {
            const res = await this.redis
                .pipeline()
                .incr(key)
                .expire(key, ttlSec, 'NX')
                .exec();
            const n = res?.[0]?.[1];
            return typeof n === 'number' ? n : this.localIncr(key, ttlSec);
        }
        catch {
            return this.localIncr(key, ttlSec);
        }
    }
    static LOCAL_MAX = 50_000;
    localCounters = new Map();
    localIncr(key, ttlSec) {
        const now = Date.now();
        const hit = this.localCounters.get(key);
        if (hit && hit.exp > now)
            return ++hit.n;
        if (this.localCounters.size >= CacheService_1.LOCAL_MAX) {
            for (const [k, v] of this.localCounters)
                if (v.exp <= now)
                    this.localCounters.delete(k);
            if (this.localCounters.size >= CacheService_1.LOCAL_MAX)
                this.localCounters.clear();
        }
        this.localCounters.set(key, { n: 1, exp: now + ttlSec * 1000 });
        return 1;
    }
    async hgetall(key) {
        if (!this.up || !this.redis)
            return null;
        try {
            return await this.redis.hgetall(key);
        }
        catch {
            return null;
        }
    }
    async version(ns) {
        const memo = this.verMemo.get(ns);
        if (memo && Date.now() - memo.at < CacheService_1.VER_MEMO_MS)
            return memo.v;
        let v = 0;
        if (this.up && this.redis) {
            try {
                v = Number((await this.redis.get(`ver:${ns}`)) ?? 0);
            }
            catch {
            }
        }
        this.verMemo.set(ns, { v, at: Date.now() });
        return v;
    }
};
exports.CacheService = CacheService;
exports.CacheService = CacheService = CacheService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_1.ConfigService])
], CacheService);
//# sourceMappingURL=cache.service.js.map