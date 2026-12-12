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
var CacheAdminService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.CacheAdminService = void 0;
const common_1 = require("@nestjs/common");
const cache_service_1 = require("../cache/cache.service");
const catalog_service_1 = require("../catalog/catalog.service");
const cache_registry_1 = require("./cache-registry");
const next_revalidate_service_1 = require("./next-revalidate.service");
let CacheAdminService = CacheAdminService_1 = class CacheAdminService {
    cache;
    catalog;
    next;
    logger = new common_1.Logger(CacheAdminService_1.name);
    inFlight = null;
    constructor(cache, catalog, next) {
        this.cache = cache;
        this.catalog = catalog;
        this.next = next;
    }
    get ctx() {
        return { version: (ns) => this.cache.version(ns) };
    }
    async redisStats() {
        return this.cache.stats();
    }
    async inventory() {
        const out = [];
        for (const g of cache_registry_1.CACHE_GROUPS) {
            let keyCount = null;
            let countTruncated = false;
            const patterns = await this.inspectPatterns(g);
            if (patterns.length > 0 && this.cache.isUp) {
                keyCount = 0;
                for (const p of patterns) {
                    const { count, truncated } = await this.cache.countMatching(p);
                    keyCount += count;
                    countTruncated ||= truncated;
                }
            }
            out.push({
                id: g.id,
                label: g.label,
                description: g.description,
                impact: g.impact,
                strategy: g.strategy.kind,
                itemAddressable: typeof g.itemKeys === 'function',
                cascades: g.cascades ?? [],
                nextTags: g.nextTags ?? [],
                keyCount,
                countTruncated,
            });
        }
        return out;
    }
    async inspectPatterns(g) {
        if (g.inspect)
            return g.inspect(this.ctx);
        if (g.strategy.kind === 'pattern')
            return g.strategy.patterns(this.ctx);
        return [];
    }
    async plan(target, itemId) {
        const root = (0, cache_registry_1.findGroup)(target);
        if (!root) {
            throw new common_1.BadRequestException(`Unknown cache target "${target}". Known targets: ${cache_registry_1.CACHE_GROUPS.map((g) => g.id).join(', ')}`);
        }
        if (itemId && !root.itemKeys) {
            throw new common_1.BadRequestException(`Cache target "${target}" is not item-addressable — omit the id to flush the whole group.`);
        }
        const warnings = [];
        const steps = [];
        const groups = (0, cache_registry_1.expandCascades)(root.id);
        if (itemId && root.itemKeys) {
            const keys = await root.itemKeys(itemId, this.ctx);
            steps.push({
                groupId: root.id,
                label: root.label,
                action: keys.length > 0 ? 'delete exact keys' : 'no direct key for this item',
                patterns: [],
                keys,
            });
            if (keys.length === 0 && (root.cascades?.length ?? 0) > 0) {
                warnings.push(`"${root.label}" has no per-item cache key — id ${itemId} is stored embedded inside the caches listed below, so those are flushed in full. This is the honest blast radius, not a targeted delete.`);
            }
            for (const g of groups.filter((x) => x.id !== root.id)) {
                steps.push(await this.stepFor(g));
            }
        }
        else {
            for (const g of groups)
                steps.push(await this.stepFor(g));
        }
        if (!this.cache.isUp) {
            warnings.push('Redis is currently unreachable. Nothing can be flushed; the API is serving reads directly from MySQL.');
        }
        const nextTags = (0, cache_registry_1.nextTagsFor)(groups);
        if (nextTags.length > 0 && !this.next.configured) {
            warnings.push('Storefront revalidation is not configured, so the public site will keep serving its own cached pages until their revalidate window elapses.');
        }
        return {
            target: root.id,
            itemId,
            steps,
            nextTags,
            rewarm: groups.some((g) => g.rewarm),
            warnings,
        };
    }
    async stepFor(g) {
        if (g.strategy.kind === 'version') {
            return {
                groupId: g.id,
                label: g.label,
                action: `bump version "${g.strategy.ns}" (orphans the whole namespace atomically)`,
                patterns: await this.inspectPatterns(g),
                keys: [],
            };
        }
        if (g.strategy.kind === 'pattern') {
            return {
                groupId: g.id,
                label: g.label,
                action: 'scan & delete matching keys',
                patterns: await g.strategy.patterns(this.ctx),
                keys: [],
            };
        }
        return {
            groupId: g.id,
            label: g.label,
            action: 'no keys of its own (cascade container)',
            patterns: [],
            keys: [],
        };
    }
    async flush(target, itemId, actorId) {
        if (this.inFlight) {
            throw new common_1.BadRequestException('A cache flush is already running. Wait for it to finish before starting another.');
        }
        const run = this.execute(target, itemId, actorId).finally(() => {
            this.inFlight = null;
        });
        this.inFlight = run;
        return run;
    }
    async execute(target, itemId, actorId) {
        const started = Date.now();
        const plan = await this.plan(target, itemId);
        const warnings = [...plan.warnings];
        const groups = (0, cache_registry_1.expandCascades)(target);
        let keysDeleted = 0;
        const versionsBumped = [];
        if (itemId) {
            const root = (0, cache_registry_1.findGroup)(target);
            const keys = root?.itemKeys
                ? await root.itemKeys(itemId, this.ctx)
                : [];
            if (keys.length > 0) {
                await this.cache.del(...keys);
                keysDeleted += keys.length;
            }
        }
        for (const g of groups) {
            if (itemId && g.id === target)
                continue;
            if (g.strategy.kind === 'version') {
                const ns = g.strategy.ns;
                await this.cache.bumpVersion(ns);
                versionsBumped.push(ns);
                const live = await this.cache.version(ns);
                this.sweepOrphans(g.strategy.orphanPrefixes, live);
            }
            else if (g.strategy.kind === 'pattern') {
                for (const pattern of await g.strategy.patterns(this.ctx)) {
                    const { deleted, truncated } = await this.cache.delMatching(pattern);
                    keysDeleted += deleted;
                    if (truncated) {
                        warnings.push(`Pattern "${pattern}" matched more keys than one pass can walk — some keys remain and will expire by TTL. Run the flush again to continue.`);
                    }
                }
            }
        }
        let rewarmed = false;
        if (plan.rewarm && this.cache.isUp) {
            try {
                await this.catalog.rewarm();
                rewarmed = true;
            }
            catch (e) {
                warnings.push(`Re-warm failed (${e.message}). The cache is clear; the next request will rebuild it from MySQL.`);
            }
        }
        const storefront = await this.next.revalidate(plan.nextTags);
        if (!storefront.ok)
            warnings.push(storefront.detail);
        const durationMs = Date.now() - started;
        this.logger.log(`Cache flush "${target}"${itemId ? `:${itemId}` : ''} by user ${actorId} — ` +
            `${keysDeleted} keys deleted, versions bumped: [${versionsBumped.join(', ') || 'none'}], ` +
            `rewarmed=${rewarmed}, storefront=${storefront.ok ? 'ok' : 'failed'}, ${durationMs}ms`);
        return {
            target,
            itemId,
            ok: this.cache.isUp,
            keysDeleted,
            versionsBumped,
            groupsFlushed: groups.map((g) => g.id),
            rewarmed,
            storefront: storefront.detail,
            durationMs,
            warnings,
        };
    }
    sweepOrphans(prefixes, liveVersion) {
        for (const prefix of prefixes) {
            const pattern = `${prefix}:v*:*`;
            const livePrefix = `${prefix}:v${liveVersion}:`;
            void this.cache
                .delMatching(pattern, { keep: (k) => k.startsWith(livePrefix) })
                .then(({ deleted }) => {
                if (deleted > 0) {
                    this.logger.log(`Swept ${deleted} orphaned keys under "${prefix}:" (kept generation v${liveVersion}).`);
                }
            })
                .catch((e) => {
                this.logger.warn(`Orphan sweep for "${pattern}" failed: ${e.message} (TTL will reclaim them).`);
            });
        }
    }
};
exports.CacheAdminService = CacheAdminService;
exports.CacheAdminService = CacheAdminService = CacheAdminService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [cache_service_1.CacheService,
        catalog_service_1.CatalogService,
        next_revalidate_service_1.NextRevalidateService])
], CacheAdminService);
//# sourceMappingURL=cache-admin.service.js.map