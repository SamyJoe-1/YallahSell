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
var AdminActivityService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminActivityService = void 0;
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
const authz_service_1 = require("../authz/authz.service");
const merchant_ref_1 = require("../common/merchant-ref");
const admin_util_1 = require("./admin.util");
const search_query_1 = require("../common/search-query");
let AdminActivityService = class AdminActivityService {
    static { AdminActivityService_1 = this; }
    catalog;
    cache;
    authz;
    logger = new common_1.Logger(AdminActivityService_1.name);
    static TTL_SEC = 30;
    static ACTOR_TTL_SEC = 300;
    static ACTOR_TAKE = 20;
    static SORTS = {
        occurredAt: (dir) => ({ occurred_at: dir }),
        action: (dir) => ({ action: dir }),
        section: (dir) => ({ entity_type: dir }),
        actor: (dir) => ({ actor_label: dir }),
    };
    constructor(catalog, cache, authz) {
        this.catalog = catalog;
        this.cache = cache;
        this.authz = authz;
    }
    canSeeName(viewerId) {
        return viewerId == null
            ? Promise.resolve(false)
            : this.authz.hasAll(viewerId, ['users.viewPii']);
    }
    async actorOptions(search, viewerId) {
        const q = (search ?? '').trim();
        const canViewPii = await this.canSeeName(viewerId);
        return this.cache.getOrLoad(`activitylog:actors:${canViewPii ? 'pii' : 'nopii'}:${q.toLowerCase()}:${AdminActivityService_1.ACTOR_TAKE}`, AdminActivityService_1.ACTOR_TTL_SEC, async () => {
            const where = (0, search_query_1.searchWhere)(q, (w) => [
                { first_name: { contains: w } },
                { last_name: { contains: w } },
                { username: { contains: w } },
            ], (id) => ({ id })) ?? {};
            const rows = await this.catalog.users.findMany({
                where,
                select: { id: true, username: true },
                orderBy: [{ first_name: 'asc' }, { username: 'asc' }],
                take: AdminActivityService_1.ACTOR_TAKE,
            });
            return rows.map((u) => ({
                id: String(u.id),
                label: (0, merchant_ref_1.merchantRef)(u.id, u.username, canViewPii),
            }));
        });
    }
    async list(args, viewerId) {
        const canViewPii = await this.canSeeName(viewerId);
        const w = (0, admin_util_1.resolveDateWindow)(args.datePreset, args.dateFrom, args.dateTo);
        const digest = (0, node_crypto_1.createHash)('sha1')
            .update(JSON.stringify({
            section: args.section ?? null,
            action: args.action ?? null,
            actor: args.actor?.trim() ?? null,
            search: args.search?.trim() ?? null,
            sort: args.sort ?? null,
            dir: args.dir,
            page: args.page,
            perPage: args.perPage,
            gte: w.gte?.toISOString() ?? null,
            lt: w.lt?.toISOString() ?? null,
            pii: canViewPii,
        }))
            .digest('base64url')
            .slice(0, 22);
        return this.cache.getOrLoad(`activitylog:list:${digest}`, AdminActivityService_1.TTL_SEC, () => this.load(args, w, canViewPii));
    }
    async load(args, w, canViewPii) {
        const where = {};
        if (w.gte || w.lt) {
            where.occurred_at = {
                ...(w.gte && { gte: w.gte }),
                ...(w.lt && { lt: w.lt }),
            };
        }
        if (args.section)
            where.entity_type = args.section;
        if (args.action)
            where.action = args.action;
        if (args.actor?.trim()) {
            const a = args.actor.trim();
            if (/^\d+$/.test(a))
                where.actor_id = BigInt(a);
            else
                where.actor_label = { contains: a };
        }
        if (args.search?.trim()) {
            const q = args.search.trim();
            where.OR = [
                { actor_label: { contains: q } },
                { entity_label: { contains: q } },
                { summary: { contains: q } },
                { entity_id: { contains: q } },
                { action: { contains: q } },
                { ip: { contains: q } },
            ];
        }
        const started = Date.now();
        const total = await this.catalog.activity_log.count({ where });
        const { skip, take, info } = (0, admin_util_1.paginate)(args, total);
        const rows = await this.catalog.activity_log.findMany({
            where,
            orderBy: (0, admin_util_1.orderBy)(AdminActivityService_1.SORTS, args.sort, args.dir, 'occurredAt'),
            skip,
            take,
        });
        const ms = Date.now() - started;
        if (ms > 1000) {
            this.logger.warn(`slow activity-log read: ${ms}ms (total=${total})`);
        }
        const actorIds = [
            ...new Set(rows
                .filter((r) => r.actor_id != null)
                .map((r) => r.actor_id)),
        ];
        const unameById = new Map();
        if (actorIds.length && canViewPii) {
            const users = await this.catalog.users.findMany({
                where: { id: { in: actorIds } },
                select: { id: true, username: true },
            });
            for (const u of users)
                unameById.set(String(u.id), u.username);
        }
        return {
            rows: rows.map((r) => ({
                id: String(r.id),
                eventId: r.event_id,
                occurredAt: r.occurred_at.toISOString(),
                actorId: r.actor_id == null ? null : String(r.actor_id),
                actorLabel: r.actor_id == null
                    ? (r.actor_label ?? null)
                    : (0, merchant_ref_1.merchantRef)(r.actor_id, unameById.get(String(r.actor_id)), canViewPii),
                action: r.action,
                section: r.entity_type,
                entityId: r.entity_id ?? null,
                entityLabel: r.entity_label ?? null,
                summary: r.summary ?? null,
                diff: r.diff_json ?? null,
                ip: r.ip ?? null,
                requestId: r.request_id ?? null,
            })),
            pageInfo: info,
        };
    }
};
exports.AdminActivityService = AdminActivityService;
exports.AdminActivityService = AdminActivityService = AdminActivityService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        authz_service_1.AuthzService])
], AdminActivityService);
//# sourceMappingURL=admin.activity.service.js.map