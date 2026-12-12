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
var NotificationsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.NotificationsService = void 0;
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
const authz_service_1 = require("../authz/authz.service");
const notifications_bus_1 = require("./notifications.bus");
const notifications_types_1 = require("./notifications.types");
let NotificationsService = class NotificationsService {
    static { NotificationsService_1 = this; }
    db;
    cache;
    authz;
    bus;
    static logger = new common_1.Logger(NotificationsService_1.name);
    static UNREAD_CAP = 99;
    static PREFS_TTL_SEC = 86_400;
    static MAX_PAGE = 50;
    static ADMIN_SCAN_CAP = 5_000;
    constructor(db, cache, authz, bus) {
        this.db = db;
        this.cache = cache;
        this.authz = authz;
        this.bus = bus;
    }
    async stage(tx, input) {
        const spec = notifications_types_1.AUDIENCE[input.type];
        if (!spec) {
            throw new Error(`No audience descriptor for notification "${input.type}"`);
        }
        const targets = this.resolveTargets(input);
        if (!spec.permission && targets.length === 0) {
            throw new Error(`Notification "${input.type}" has neither a permission arm nor a ` +
                'recipient — it would be written where nobody can ever read it.');
        }
        const eventId = (0, node_crypto_1.randomUUID)();
        const ownerId = spec.ownerScoped && input.audienceOwnerId ? input.audienceOwnerId : 0n;
        const data = input.data ? JSON.stringify(input.data) : null;
        await tx.$executeRaw `
      INSERT INTO notification_events
        (event_id, type, audience_key, audience_owner_id, entity_type, entity_id,
         batch_id, item_count, title, body, data_json, actor_id, actor_label)
      VALUES
        (${eventId}, ${input.type}, ${spec.permission}, ${ownerId},
         ${input.entityType}, ${input.entityId == null ? null : String(input.entityId)},
         ${input.batchId ?? null}, ${Math.max(1, input.itemCount ?? 1)},
         ${input.title.slice(0, 191)}, ${input.body?.slice(0, 500) ?? null},
         ${data}, ${input.actorId ?? null}, ${input.actorLabel ?? null})
    `;
        const [{ id }] = await tx.$queryRaw `
      SELECT LAST_INSERT_ID() AS id
    `;
        if (targets.length > 0) {
            const values = targets.map(() => '(?,?)').join(',');
            await tx.$executeRawUnsafe(`INSERT IGNORE INTO notification_targets (event_id, user_id) VALUES ${values}`, ...targets.flatMap((u) => [id, u]));
        }
        return {
            id: id.toString(),
            eventId,
            type: input.type,
            audienceKey: spec.permission,
            audienceOwnerId: ownerId === 0n ? null : ownerId.toString(),
            targets: targets.map((t) => t.toString()),
            title: input.title,
            body: input.body ?? null,
            data: input.data ?? null,
            entityType: input.entityType,
            entityId: input.entityId == null ? null : String(input.entityId),
            itemCount: Math.max(1, input.itemCount ?? 1),
            actorId: input.actorId?.toString() ?? null,
            actorLabel: input.actorLabel ?? null,
            createdAt: new Date().toISOString(),
        };
    }
    publish(staged) {
        for (const s of staged)
            this.bus.broadcast(s);
    }
    async emit(input) {
        try {
            const staged = await this.db.$transaction((tx) => this.stage(tx, input));
            this.publish([staged]);
        }
        catch (e) {
            NotificationsService_1.logger.error(`notification "${input.type}" failed to emit: ${e.message}`);
        }
    }
    resolveTargets(input) {
        const seen = new Set();
        const out = [];
        for (const t of input.targets ?? []) {
            if (t == null)
                continue;
            if (input.actorId != null && t === input.actorId)
                continue;
            const k = t.toString();
            if (seen.has(k))
                continue;
            seen.add(k);
            out.push(t);
        }
        return out;
    }
    async newDeviceLogin(userId, ip, userAgent) {
        await this.emit({
            type: 'security.new_device',
            entityType: 'user',
            entityId: userId,
            targets: [userId],
            title: 'New sign-in to your account',
            body: ip
                ? `From ${ip}. Not you? Secure your account.`
                : 'Not you? Secure your account.',
            data: { ip: ip ?? null, userAgent: userAgent ?? null },
        });
    }
    async audienceKeys(userId) {
        const perms = await this.authz.getEffectivePermissions(userId);
        const wanted = new Set(notifications_types_1.ALL_TYPES.map((t) => notifications_types_1.AUDIENCE[t].permission).filter((p) => p !== null));
        return [...wanted].filter((p) => perms.has(p));
    }
    async prefs(userId) {
        return this.cache.getOrLoad(`notif:prefs:u${userId}`, NotificationsService_1.PREFS_TTL_SEC, async () => {
            const row = await this.db.notificationPref.findUnique({
                where: { userId },
                select: {
                    mutedTypes: true,
                    readCursorAt: true,
                    dismissedCursorAt: true,
                },
            });
            const muted = Array.isArray(row?.mutedTypes)
                ? row.mutedTypes.filter((t) => typeof t === 'string' && t in notifications_types_1.AUDIENCE)
                : [];
            return {
                muted,
                readCursorAt: row?.readCursorAt?.toISOString() ?? null,
                dismissedCursorAt: row?.dismissedCursorAt?.toISOString() ?? null,
            };
        });
    }
    async feed(userId, opts) {
        const limit = Math.min(Math.max(1, opts.limit ?? 20), NotificationsService_1.MAX_PAGE);
        const keys = await this.audienceKeys(userId);
        const { muted, readCursorAt, dismissedCursorAt } = await this.prefs(userId);
        const take = limit + 1;
        const ids = await this.candidateIds(userId, keys, {
            take,
            cursor: opts.cursor ?? null,
            sections: opts.sections ?? null,
            muted,
            dismissedCursorAt: dismissedCursorAt ? new Date(dismissedCursorAt) : null,
        });
        if (ids.length === 0)
            return { items: [], nextCursor: null };
        const page = ids.slice(0, limit);
        const nextCursor = ids.length > limit ? page[page.length - 1].toString() : null;
        const rows = await this.db.notificationEvent.findMany({
            where: { id: { in: page } },
            orderBy: { id: 'desc' },
            select: {
                id: true,
                type: true,
                title: true,
                body: true,
                dataJson: true,
                entityType: true,
                entityId: true,
                itemCount: true,
                actorLabel: true,
                createdAt: true,
                reads: {
                    where: { userId },
                    select: { readAt: true },
                },
            },
        });
        const cursorDate = readCursorAt ? new Date(readCursorAt) : null;
        return {
            items: rows.map((r) => ({
                id: r.id.toString(),
                type: r.type,
                title: r.title,
                body: r.body,
                data: r.dataJson ?? null,
                entityType: r.entityType,
                entityId: r.entityId,
                itemCount: r.itemCount,
                actorLabel: r.actorLabel,
                createdAt: r.createdAt,
                read: r.reads.some((x) => x.readAt !== null) ||
                    (cursorDate !== null && r.createdAt <= cursorDate),
            })),
            nextCursor,
        };
    }
    async page(userId, a) {
        const keys = await this.audienceKeys(userId);
        const { muted, readCursorAt, dismissedCursorAt } = await this.prefs(userId);
        const ids = await this.candidateIds(userId, keys, {
            take: NotificationsService_1.ADMIN_SCAN_CAP + 1,
            cursor: null,
            sections: a.section?.trim() ? [a.section.trim()] : null,
            muted,
            dismissedCursorAt: dismissedCursorAt ? new Date(dismissedCursorAt) : null,
            search: a.search?.trim() || null,
            gte: a.gte ?? null,
            lt: a.lt ?? null,
        });
        const scanCapped = ids.length > NotificationsService_1.ADMIN_SCAN_CAP;
        const scope = scanCapped
            ? ids.slice(0, NotificationsService_1.ADMIN_SCAN_CAP)
            : ids;
        if (scope.length === 0)
            return { rows: [], total: 0, scanCapped };
        const cursorDate = readCursorAt ? new Date(readCursorAt) : null;
        const readWhere = a.read === 'unread'
            ? {
                reads: { none: { userId, readAt: { not: null } } },
                ...(cursorDate ? { createdAt: { gt: cursorDate } } : {}),
            }
            : a.read === 'read'
                ? {
                    OR: [
                        { reads: { some: { userId, readAt: { not: null } } } },
                        ...(cursorDate ? [{ createdAt: { lte: cursorDate } }] : []),
                    ],
                }
                : {};
        const where = { id: { in: scope }, ...readWhere };
        const orderBy = a.sort === 'type'
            ? [{ type: a.dir }, { id: 'desc' }]
            : [{ id: a.dir }];
        const total = await this.db.notificationEvent.count({ where });
        const totalPages = Math.max(1, Math.ceil(total / a.perPage));
        const page = a.page > totalPages ? 1 : a.page;
        const skip = (page - 1) * a.perPage;
        const rows = total === 0
            ? []
            : await this.db.notificationEvent.findMany({
                where,
                orderBy,
                skip,
                take: a.perPage,
                select: {
                    id: true,
                    type: true,
                    title: true,
                    body: true,
                    dataJson: true,
                    entityType: true,
                    entityId: true,
                    itemCount: true,
                    actorLabel: true,
                    createdAt: true,
                    reads: { where: { userId }, select: { readAt: true } },
                },
            });
        return {
            total,
            scanCapped,
            rows: rows.map((r) => ({
                id: r.id.toString(),
                type: r.type,
                title: r.title,
                body: r.body,
                data: r.dataJson ?? null,
                entityType: r.entityType,
                entityId: r.entityId,
                itemCount: r.itemCount,
                actorLabel: r.actorLabel,
                createdAt: r.createdAt,
                read: r.reads.some((x) => x.readAt !== null) ||
                    (cursorDate !== null && r.createdAt <= cursorDate),
            })),
        };
    }
    async markManyRead(userId, eventIds) {
        if (eventIds.length === 0)
            return;
        const values = eventIds.map(() => '(?, ?, NOW())').join(', ');
        await this.db.$executeRawUnsafe(`INSERT INTO notification_reads (user_id, event_id, read_at)
       VALUES ${values}
       ON DUPLICATE KEY UPDATE read_at = NOW()`, ...eventIds.flatMap((id) => [userId, id]));
    }
    async dismissMany(userId, eventIds) {
        if (eventIds.length === 0)
            return;
        const values = eventIds.map(() => '(?, ?, NOW(), NOW())').join(', ');
        await this.db.$executeRawUnsafe(`INSERT INTO notification_reads (user_id, event_id, read_at, dismissed_at)
       VALUES ${values}
       ON DUPLICATE KEY UPDATE dismissed_at = NOW()`, ...eventIds.flatMap((id) => [userId, id]));
    }
    async candidateIds(userId, keys, o) {
        const filters = (alias) => {
            const parts = [
                `${alias}.created_at >= (NOW() - INTERVAL ? DAY)`,
            ];
            const p = [notifications_types_1.RETENTION_DAYS];
            if (o.cursor) {
                parts.push(`${alias}.id < ?`);
                p.push(BigInt(o.cursor));
            }
            if (o.sections && o.sections.length > 0) {
                parts.push(`(${o.sections.map(() => `${alias}.type LIKE ?`).join(' OR ')})`);
                p.push(...o.sections.map((s) => `${s}.%`));
            }
            if (o.dismissedCursorAt) {
                parts.push(`${alias}.created_at > ?`);
                p.push(o.dismissedCursorAt);
            }
            if (o.unreadOnly) {
                if (o.readCursorAt) {
                    parts.push(`${alias}.created_at > ?`);
                    p.push(o.readCursorAt);
                }
                parts.push(`NOT EXISTS (SELECT 1 FROM notification_reads nru
                        WHERE nru.event_id = ${alias}.id AND nru.user_id = ?
                          AND nru.read_at IS NOT NULL)`);
                p.push(userId);
            }
            if (o.search) {
                parts.push(`(${alias}.title LIKE ? OR ${alias}.body LIKE ?)`);
                const like = `%${o.search}%`;
                p.push(like, like);
            }
            if (o.gte) {
                parts.push(`${alias}.created_at >= ?`);
                p.push(o.gte);
            }
            if (o.lt) {
                parts.push(`${alias}.created_at < ?`);
                p.push(o.lt);
            }
            if (o.muted.length > 0) {
                parts.push(`${alias}.type NOT IN (${o.muted.map(() => '?').join(',')})`);
                p.push(...o.muted);
            }
            parts.push(`NOT EXISTS (SELECT 1 FROM notification_reads nr
                      WHERE nr.event_id = ${alias}.id AND nr.user_id = ?
                        AND nr.dismissed_at IS NOT NULL)`);
            p.push(userId);
            return { sql: parts.join(' AND '), params: p };
        };
        const sqls = [];
        const params = [];
        if (keys.length > 0) {
            const f = filters('e');
            sqls.push(`(SELECT e.id AS id FROM notification_events e
           WHERE e.audience_key IN (${keys.map(() => '?').join(',')})
             AND e.audience_owner_id IN (0, ?)
             AND ${f.sql}
           ORDER BY e.id DESC LIMIT ?)`);
            params.push(...keys, userId, ...f.params, o.take);
        }
        const f2 = filters('e2');
        sqls.push(`(SELECT e2.id AS id FROM notification_targets t
          JOIN notification_events e2 ON e2.id = t.event_id
         WHERE t.user_id = ?
           AND ${f2.sql}
         ORDER BY e2.id DESC LIMIT ?)`);
        params.push(userId, ...f2.params, o.take);
        const sql = sqls.length === 1
            ? `${sqls[0]} ORDER BY id DESC LIMIT ?`
            : `${sqls.join(' UNION ')} ORDER BY id DESC LIMIT ?`;
        params.push(o.take);
        const rows = await this.db.$queryRawUnsafe(sql, ...params);
        return rows.map((r) => r.id);
    }
    async unreadCount(userId) {
        return (await this.unreadCounts(userId)).all;
    }
    async unreadCounts(userId) {
        const cap = NotificationsService_1.UNREAD_CAP + 1;
        const empty = { all: 0, order: 0, product: 0, system: 0 };
        const keys = await this.audienceKeys(userId);
        const { muted, readCursorAt, dismissedCursorAt } = await this.prefs(userId);
        const ids = await this.candidateIds(userId, keys, {
            take: cap,
            cursor: null,
            sections: null,
            muted,
            dismissedCursorAt: dismissedCursorAt ? new Date(dismissedCursorAt) : null,
            unreadOnly: true,
            readCursorAt: readCursorAt ? new Date(readCursorAt) : null,
        });
        if (ids.length === 0)
            return empty;
        const rows = await this.db.notificationEvent.findMany({
            where: { id: { in: ids } },
            select: { type: true },
        });
        const b = { ...empty };
        for (const r of rows) {
            b.all += 1;
            const prefix = r.type.split('.')[0];
            if (prefix === 'order')
                b.order += 1;
            else if (prefix === 'product' || prefix === 'sku')
                b.product += 1;
            else
                b.system += 1;
        }
        return {
            all: Math.min(b.all, cap),
            order: Math.min(b.order, cap),
            product: Math.min(b.product, cap),
            system: Math.min(b.system, cap),
        };
    }
    async markRead(userId, eventId) {
        await this.db.$executeRaw `
      INSERT INTO notification_reads (user_id, event_id, read_at)
      VALUES (${userId}, ${eventId}, NOW())
      ON DUPLICATE KEY UPDATE read_at = NOW()
    `;
    }
    async markAllRead(userId) {
        await this.db.$executeRaw `
      INSERT INTO notification_prefs (user_id, read_cursor_at)
      VALUES (${userId}, NOW())
      ON DUPLICATE KEY UPDATE read_cursor_at = NOW()
    `;
        await this.cache.del(`notif:prefs:u${userId}`);
    }
    async dismiss(userId, eventId) {
        await this.db.$executeRaw `
      INSERT INTO notification_reads (user_id, event_id, read_at, dismissed_at)
      VALUES (${userId}, ${eventId}, NOW(), NOW())
      ON DUPLICATE KEY UPDATE dismissed_at = NOW()
    `;
    }
    async dismissAll(userId) {
        await this.db.$executeRaw `
      INSERT INTO notification_prefs (user_id, dismissed_cursor_at)
      VALUES (${userId}, NOW())
      ON DUPLICATE KEY UPDATE dismissed_cursor_at = NOW()
    `;
        await this.cache.del(`notif:prefs:u${userId}`);
    }
    async savePrefs(userId, muted) {
        const eligible = new Set(await this.eligibleTypes(userId));
        const clean = [...new Set(muted)].filter((t) => t in notifications_types_1.AUDIENCE && eligible.has(t));
        await this.db.notificationPref.upsert({
            where: { userId },
            create: { userId, mutedTypes: clean },
            update: { mutedTypes: clean },
        });
        await this.cache.del(`notif:prefs:u${userId}`);
    }
    async eligibleTypes(userId) {
        const perms = await this.authz.getEffectivePermissions(userId);
        return notifications_types_1.ALL_TYPES.filter((t) => {
            const spec = notifications_types_1.AUDIENCE[t];
            if (spec.addressed)
                return true;
            return spec.permission !== null && perms.has(spec.permission);
        });
    }
    async sweep(chunk = 5_000) {
        let total = 0;
        for (;;) {
            const n = await this.db.$executeRaw `
        DELETE FROM notification_events
         WHERE created_at < (NOW() - INTERVAL ${notifications_types_1.RETENTION_DAYS} DAY)
         LIMIT ${chunk}
      `;
            total += n;
            if (n < chunk)
                break;
        }
        if (total > 0) {
            NotificationsService_1.logger.log(`notification sweep removed ${total} row(s)`);
        }
        return total;
    }
    sweepInterval = null;
    sweepKickoff = null;
    sweeping = false;
    static SWEEP_EVERY_MS = 6 * 60 * 60 * 1000;
    static SWEEP_FIRST_MS = 4 * 60 * 1000;
    onModuleInit() {
        this.sweepKickoff = setTimeout(() => void this.runSweep(), NotificationsService_1.SWEEP_FIRST_MS);
        this.sweepInterval = setInterval(() => void this.runSweep(), NotificationsService_1.SWEEP_EVERY_MS);
    }
    onModuleDestroy() {
        if (this.sweepKickoff)
            clearTimeout(this.sweepKickoff);
        if (this.sweepInterval)
            clearInterval(this.sweepInterval);
    }
    async runSweep() {
        if (this.sweeping)
            return;
        this.sweeping = true;
        try {
            const mine = await this.cache
                .setNx('notif:sweep:lock', String(Date.now()), 3_600)
                .catch(() => true);
            if (!mine)
                return;
            await this.sweep();
        }
        catch (e) {
            NotificationsService_1.logger.error(`notification sweep failed: ${e.message}`);
        }
        finally {
            this.sweeping = false;
        }
    }
};
exports.NotificationsService = NotificationsService;
exports.NotificationsService = NotificationsService = NotificationsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        authz_service_1.AuthzService,
        notifications_bus_1.NotificationsBus])
], NotificationsService);
//# sourceMappingURL=notifications.service.js.map