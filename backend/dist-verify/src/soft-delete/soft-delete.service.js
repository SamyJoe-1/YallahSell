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
var SoftDeleteService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.SoftDeleteService = void 0;
const common_1 = require("@nestjs/common");
const webhook_shield_1 = require("../integrations/webhook.shield");
const order_money_rollup_service_1 = require("../orders/order-money-rollup.service");
const client_stats_service_1 = require("../clients/client-stats.service");
const node_crypto_1 = require("node:crypto");
const prisma_service_1 = require("../prisma/prisma.service");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const cache_service_1 = require("../cache/cache.service");
const admin_read_cache_service_1 = require("../admin/admin.read-cache.service");
const merchant_ref_1 = require("../common/merchant-ref");
const activity_service_1 = require("../activity/activity.service");
const storefront_publisher_service_1 = require("../cache-admin/storefront-publisher.service");
const cascade_plan_1 = require("./cascade-plan");
const fk_graph_1 = require("./fk-graph");
const orders_cache_1 = require("../orders/orders.cache");
let SoftDeleteService = class SoftDeleteService {
    static { SoftDeleteService_1 = this; }
    auth;
    catalog;
    cache;
    activity;
    reads;
    storefront;
    orderMoney;
    clientStats;
    static logger = new common_1.Logger(SoftDeleteService_1.name);
    constructor(auth, catalog, cache, activity, reads, storefront, orderMoney, clientStats) {
        this.auth = auth;
        this.catalog = catalog;
        this.cache = cache;
        this.activity = activity;
        this.reads = reads;
        this.storefront = storefront;
        this.orderMoney = orderMoney;
        this.clientStats = clientStats;
    }
    bind(where, root, batch) {
        const params = [];
        const sql = where.replace(/:root|:batch/g, (token) => {
            if (token === ':root') {
                params.push(root);
            }
            else {
                if (batch === null) {
                    throw new Error('step references :batch outside an archive run');
                }
                params.push(batch);
            }
            return '?';
        });
        return { sql, params };
    }
    client(db) {
        return db === 'auth' ? this.auth : this.catalog;
    }
    plan(entity) {
        return cascade_plan_1.CASCADE_PLANS[entity];
    }
    async preview(entity, id) {
        const plan = this.plan(entity);
        const rootClient = this.client(plan.db);
        const rootRows = await rootClient.$queryRawUnsafe(`SELECT ${plan.labelColumn} AS label, deleted_at FROM \`${plan.table}\` WHERE id = ? LIMIT 1`, id);
        if (rootRows.length === 0) {
            throw new common_1.NotFoundException(`${plan.label} ${id} does not exist.`);
        }
        if (rootRows[0].deleted_at !== null) {
            throw new common_1.BadRequestException(`${plan.label} is already archived.`);
        }
        const blocked = await this.blockedReason(plan, id);
        const steps = [{ table: plan.table, label: plan.label, count: 1 }];
        for (const step of plan.steps) {
            if (step.requiresBatch) {
                steps.push({ table: step.table, label: step.label, count: 0 });
                continue;
            }
            const { sql, params } = this.bind(step.where, id, null);
            const rows = await this.client(step.db).$queryRawUnsafe(`SELECT COUNT(*) AS n FROM \`${step.table}\` WHERE (${sql}) AND deleted_at IS NULL`, ...params);
            steps.push({ table: step.table, label: step.label, count: Number(rows[0].n) });
        }
        const rawLabel = rootRows[0].label;
        return {
            entity,
            id,
            label: rawLabel === null || rawLabel === undefined ? null : String(rawLabel),
            steps,
            total: steps.reduce((a, s) => a + s.count, 0),
            blocked,
        };
    }
    async blockedReason(plan, id) {
        if (!plan.blockWhen)
            return null;
        const rows = await this.client(plan.db).$queryRawUnsafe(`SELECT COUNT(*) AS n FROM \`${plan.table}\` WHERE id = ? AND (${plan.blockWhen})`, id);
        return Number(rows[0].n) > 0 ? (plan.blockReason ?? 'This record cannot be archived.') : null;
    }
    async stampRoot(entity, id, batchId, actor) {
        const plan = this.plan(entity);
        const counts = [];
        const stamp = (table, where) => `UPDATE \`${table}\` SET deleted_at = NOW(), deleted_by = ?, deleted_batch = ? ` +
            `WHERE (${where}) AND deleted_at IS NULL`;
        const catalogSteps = plan.steps.filter((s) => s.db === 'catalog');
        if (catalogSteps.length > 0) {
            await this.catalog.$transaction(async (tx) => {
                for (const step of catalogSteps) {
                    const { sql, params } = this.bind(step.where, id, batchId);
                    const n = await tx.$executeRawUnsafe(stamp(step.table, sql), actor, batchId, ...params);
                    counts.push({ table: step.table, label: step.label, count: n });
                }
            });
        }
        const authSteps = plan.steps.filter((s) => s.db === 'auth');
        await this.auth.$transaction(async (tx) => {
            for (const step of authSteps) {
                const { sql, params } = this.bind(step.where, id, batchId);
                const n = await tx.$executeRawUnsafe(stamp(step.table, sql), actor, batchId, ...params);
                counts.push({ table: step.table, label: step.label, count: n });
            }
        });
        const rootN = await this.client(plan.db).$executeRawUnsafe(stamp(plan.table, 'id = ?'), actor, batchId, id);
        counts.push({ table: plan.table, label: plan.label, count: rootN });
        return counts;
    }
    async archive(entity, id, actorId) {
        const plan = this.plan(entity);
        const pre = await this.preview(entity, id);
        if (pre.blocked)
            throw new common_1.BadRequestException(pre.blocked);
        const batchId = (0, node_crypto_1.randomUUID)();
        const actor = actorId ?? null;
        await this.auth.deletionBatch.create({
            data: {
                id: batchId,
                rootType: entity,
                rootId: String(id),
                rootLabel: pre.label,
                summaryJson: JSON.stringify(pre.steps),
                totalRows: 0,
                actorId: actor,
            },
        });
        try {
            const counts = await this.stampRoot(entity, id, batchId, actor);
            const total = counts.reduce((a, c) => a + c.count, 0);
            await this.auth.deletionBatch.update({
                where: { id: batchId },
                data: { summaryJson: JSON.stringify(counts), totalRows: total },
            });
            await this.invalidate(entity, id);
            this.activity.record({
                action: `${entity}.archived`,
                entityType: entity,
                entityId: id,
                entityLabel: pre.label,
                summary: `Archived ${plan.label.toLowerCase()} "${pre.label ?? id}" (${total} row(s))`,
                actorId: actor,
                diff: { batch: [null, batchId] },
            });
            SoftDeleteService_1.logger.log(`archived ${entity}#${id} as batch ${batchId} — ${total} row(s)`);
            return { batchId, total, steps: counts };
        }
        catch (e) {
            SoftDeleteService_1.logger.error(`archive of ${entity}#${id} failed (batch ${batchId}) — compensating: ${e.message}`);
            await this.unstampAll(batchId).catch((ce) => SoftDeleteService_1.logger.error(`COMPENSATION FAILED for batch ${batchId} — manual cleanup required: ${ce.message}`));
            throw e;
        }
    }
    async archiveMany(entity, ids, actorId) {
        const uniq = [...new Set(ids.map((v) => String(v)))];
        if (uniq.length === 0)
            throw new common_1.BadRequestException('Nothing selected.');
        const previews = await Promise.all(uniq.map((id) => this.preview(entity, id)));
        const blocked = previews.find((p) => p.blocked);
        if (blocked) {
            throw new common_1.BadRequestException(`${blocked.label ?? blocked.id}: ${blocked.blocked}`);
        }
        const batchIds = [];
        let total = 0;
        for (const id of uniq) {
            const res = await this.archive(entity, id, actorId);
            batchIds.push(res.batchId);
            total += res.total;
        }
        SoftDeleteService_1.logger.log(`bulk-archived ${uniq.length}×${entity} as ${batchIds.length} separate batches — ${total} row(s)`);
        return { batchIds, total };
    }
    async restore(batchId, actorId) {
        const batch = await this.auth.deletionBatch.findUnique({ where: { id: batchId } });
        if (!batch)
            throw new common_1.NotFoundException('That archive entry does not exist.');
        if (batch.restoredAt)
            throw new common_1.BadRequestException('This entry was already restored.');
        if (batch.purgedAt) {
            throw new common_1.BadRequestException('This entry was deleted for good — there is nothing left to restore.');
        }
        const blocker = await this.restoreBlocker(batch.rootType, batch.rootId);
        if (blocker)
            throw new common_1.BadRequestException(blocker);
        const { counts, drift } = await this.unstampAll(batchId);
        await this.auth.deletionBatch.update({
            where: { id: batchId },
            data: { restoredAt: new Date(), restoredBy: actorId ?? null },
        });
        await this.invalidate(batch.rootType, batch.rootId);
        const total = counts.reduce((a, c) => a + c.count, 0);
        this.activity.record({
            action: `${batch.rootType}.restored`,
            entityType: batch.rootType,
            entityId: batch.rootId,
            entityLabel: batch.rootLabel,
            summary: `Restored "${batch.rootLabel ?? batch.rootId}" (${total} row(s))`,
            actorId: actorId ?? null,
            diff: drift.length ? { batch: [batchId, null], drift: [null, drift] } : { batch: [batchId, null] },
        });
        SoftDeleteService_1.logger.log(`restored batch ${batchId} — ${total} row(s)`);
        return { batchId, total, steps: counts, drift };
    }
    async unstampAll(batchId) {
        const batch = await this.auth.deletionBatch.findUnique({ where: { id: batchId } });
        const plan = batch ? cascade_plan_1.CASCADE_PLANS[batch.rootType] : undefined;
        if (!plan)
            return { counts: [], drift: [] };
        const targets = [
            ...plan.steps.map((s) => ({ table: s.table, label: s.label, db: s.db })),
            { table: plan.table, label: plan.label, db: plan.db },
        ];
        const clear = (table) => `UPDATE \`${table}\` SET deleted_at = NULL, deleted_by = NULL, deleted_batch = NULL ` +
            `WHERE deleted_batch = ?`;
        const counts = [];
        const byDb = { catalog: [], auth: [] };
        for (const t of targets)
            byDb[t.db].push(t);
        if (byDb.catalog.length > 0) {
            await this.catalog.$transaction(async (tx) => {
                for (const t of byDb.catalog) {
                    const n = await tx.$executeRawUnsafe(clear(t.table), batchId);
                    if (n > 0)
                        counts.push({ table: t.table, label: t.label, count: n });
                }
            });
        }
        if (byDb.auth.length > 0) {
            await this.auth.$transaction(async (tx) => {
                for (const t of byDb.auth) {
                    const n = await tx.$executeRawUnsafe(clear(t.table), batchId);
                    if (n > 0)
                        counts.push({ table: t.table, label: t.label, count: n });
                }
            });
        }
        const drift = [];
        if (batch?.summaryJson) {
            try {
                const expected = JSON.parse(batch.summaryJson);
                for (const e of expected) {
                    const got = counts.find((c) => c.table === e.table)?.count ?? 0;
                    if (e.count > 0 && got !== e.count) {
                        drift.push(`${e.label}: expected ${e.count}, restored ${got}`);
                    }
                }
            }
            catch {
            }
        }
        return { counts, drift };
    }
    async restoreBlocker(rootType, rootId) {
        if (rootType === 'product') {
            const rows = await this.catalog.$queryRawUnsafe(`SELECT c.name_en AS name FROM products p
           JOIN categories c ON c.id = p.category_id
          WHERE p.id = ? AND c.deleted_at IS NOT NULL LIMIT 1`, rootId);
            if (rows.length > 0) {
                return `Restore the category "${rows[0].name}" first — this product belongs to it and it is still archived.`;
            }
        }
        if (rootType === 'offer' || rootType === 'lane') {
            const table = rootType === 'offer' ? 'product_country_offers' : 'shipping_lanes';
            const col = rootType === 'offer' ? 'country_id' : 'to_country_id';
            const rows = await this.catalog.$queryRawUnsafe(`SELECT co.name_en AS name FROM \`${table}\` t
           JOIN countries co ON co.id = t.${col}
          WHERE t.id = ? AND co.deleted_at IS NOT NULL LIMIT 1`, rootId);
            if (rows.length > 0) {
                return `Restore the country "${rows[0].name}" first — it is still archived.`;
            }
        }
        return null;
    }
    fkCache = {};
    async foreignKeys(db) {
        const hit = this.fkCache[db];
        if (hit)
            return hit;
        const rows = await this.client(db).$queryRawUnsafe(fk_graph_1.FK_QUERY);
        const folded = (0, fk_graph_1.foldForeignKeys)(rows);
        this.fkCache[db] = folded;
        return folded;
    }
    purgeTables(plan) {
        const out = { catalog: [], auth: [] };
        for (const s of plan.steps) {
            if (!out[s.db].includes(s.table))
                out[s.db].push(s.table);
        }
        if (!out[plan.db].includes(plan.table))
            out[plan.db].push(plan.table);
        return out;
    }
    async purgePreview(batchId) {
        const batch = await this.auth.deletionBatch.findUnique({ where: { id: batchId } });
        if (!batch)
            throw new common_1.NotFoundException('That archive entry does not exist.');
        if (batch.restoredAt) {
            throw new common_1.BadRequestException('This entry was restored — its rows are live again and are no longer part of a batch. Archive it again to delete it for good.');
        }
        if (batch.purgedAt) {
            throw new common_1.BadRequestException('This entry was already deleted for good.');
        }
        const plan = cascade_plan_1.CASCADE_PLANS[batch.rootType];
        if (!plan)
            throw new common_1.BadRequestException(`Unknown section "${batch.rootType}".`);
        const tables = this.purgeTables(plan);
        const steps = [];
        const collateral = [];
        const blockers = [];
        for (const db of ['catalog', 'auth']) {
            if (tables[db].length === 0)
                continue;
            const client = this.client(db);
            const fks = await this.foreignKeys(db);
            const { blocking, collateral: cascading } = (0, fk_graph_1.classifyEdges)(tables[db], fks);
            for (const table of tables[db]) {
                const rows = await client.$queryRawUnsafe(`SELECT COUNT(*) AS n FROM \`${table}\` WHERE deleted_batch = ?`, batchId);
                const count = Number(rows[0].n);
                if (count > 0) {
                    steps.push({
                        table,
                        label: this.labelFor(plan, table),
                        count,
                    });
                }
            }
            for (const fk of blocking) {
                const childInSet = tables[db].includes(fk.child);
                const join = fk.childColumns
                    .map((c, i) => `c.\`${c}\` = p.\`${fk.parentColumns[i]}\``)
                    .join(' AND ');
                const stampFilter = childInSet
                    ? 'AND (c.deleted_batch IS NULL OR c.deleted_batch <> ?) '
                    : '';
                const params = childInSet ? [batchId, batchId] : [batchId];
                const rows = await client.$queryRawUnsafe(`SELECT COUNT(*) AS n FROM \`${fk.child}\` c
             JOIN \`${fk.parent}\` p ON ${join}
            WHERE p.deleted_batch = ? ${stampFilter}`, ...params);
                const n = Number(rows[0].n);
                if (n > 0) {
                    blockers.push({
                        table: fk.child,
                        column: fk.childColumns.join(', '),
                        count: n,
                        message: `${n} row(s) in \`${fk.child}\` still reference this data through ` +
                            `${fk.constraint}. The database will refuse the delete until they are ` +
                            `removed or repointed.`,
                    });
                }
            }
            for (const fk of cascading) {
                if (tables[db].includes(fk.child))
                    continue;
                const join = fk.childColumns
                    .map((c, i) => `c.\`${c}\` = p.\`${fk.parentColumns[i]}\``)
                    .join(' AND ');
                const rows = await client.$queryRawUnsafe(`SELECT COUNT(*) AS n FROM \`${fk.child}\` c
             JOIN \`${fk.parent}\` p ON ${join}
            WHERE p.deleted_batch = ?`, batchId);
                const n = Number(rows[0].n);
                if (n > 0) {
                    collateral.push({ table: fk.child, label: fk.child, count: n });
                }
            }
        }
        return {
            batchId,
            rootLabel: batch.rootLabel,
            rootType: batch.rootType,
            steps,
            total: steps.reduce((a, s) => a + s.count, 0),
            collateral,
            blockers,
        };
    }
    labelFor(plan, table) {
        if (table === plan.table)
            return plan.label;
        return plan.steps.find((s) => s.table === table)?.label ?? table;
    }
    async purge(batchId, actorId) {
        const pre = await this.purgePreview(batchId);
        if (pre.blockers.length > 0) {
            throw new common_1.BadRequestException(pre.blockers[0].message);
        }
        const batch = await this.auth.deletionBatch.findUniqueOrThrow({ where: { id: batchId } });
        const plan = cascade_plan_1.CASCADE_PLANS[batch.rootType];
        const tables = this.purgeTables(plan);
        const counts = [];
        let purgedClient = null;
        if (batch.rootType === 'order' && /^d+$/.test(batch.rootId)) {
            const o = await this.catalog.order.findUnique({
                where: { id: BigInt(batch.rootId) },
                select: { clientId: true },
            });
            purgedClient = o?.clientId ?? null;
        }
        for (const db of ['catalog', 'auth']) {
            if (tables[db].length === 0)
                continue;
            const fks = await this.foreignKeys(db);
            const order = (0, fk_graph_1.purgeOrder)(tables[db], fks);
            const run = async (tx) => {
                for (const table of order) {
                    const n = await tx.$executeRawUnsafe(`DELETE FROM \`${table}\` WHERE deleted_batch = ?`, batchId);
                    if (n > 0)
                        counts.push({ table, label: this.labelFor(plan, table), count: n });
                }
            };
            if (db === 'catalog') {
                await this.catalog.$transaction(run, { timeout: 30_000 });
            }
            else {
                await this.auth.$transaction(run, { timeout: 30_000 });
            }
        }
        if (purgedClient !== null)
            this.clientStats.touchClients([purgedClient]);
        const total = counts.reduce((a, c) => a + c.count, 0);
        await this.auth.deletionBatch.update({
            where: { id: batchId },
            data: { purgedAt: new Date(), purgedBy: actorId ?? null, purgedRows: total },
        });
        await this.invalidate(batch.rootType, batch.rootId);
        this.activity.record({
            action: `${batch.rootType}.purged`,
            entityType: batch.rootType,
            entityId: batch.rootId,
            entityLabel: batch.rootLabel,
            summary: `PERMANENTLY deleted "${batch.rootLabel ?? batch.rootId}" (${total} row(s))`,
            actorId: actorId ?? null,
            diff: { batch: [batchId, null], purged: [null, total] },
        });
        SoftDeleteService_1.logger.warn(`PURGED batch ${batchId} (${batch.rootType}#${batch.rootId}) — ${total} row(s) destroyed`);
        return { batchId, total, steps: counts };
    }
    static BULK_CAP = 100;
    async restoreMany(batchIds, actorId) {
        return this.runBulk(batchIds, (id) => this.restore(id, actorId));
    }
    async purgeMany(batchIds, actorId) {
        return this.runBulk(batchIds, (id) => this.purge(id, actorId));
    }
    async runBulk(batchIds, op) {
        const ids = [...new Set(batchIds)].filter((s) => s && s.trim());
        if (ids.length === 0) {
            throw new common_1.BadRequestException('No archive entries were selected.');
        }
        if (ids.length > SoftDeleteService_1.BULK_CAP) {
            throw new common_1.BadRequestException(`Too many entries selected at once (max ${SoftDeleteService_1.BULK_CAP}).`);
        }
        const results = [];
        for (const batchId of ids) {
            try {
                const r = await op(batchId);
                results.push({
                    batchId,
                    ok: true,
                    total: r.total,
                    drift: r.drift ?? [],
                    error: null,
                });
            }
            catch (e) {
                results.push({
                    batchId,
                    ok: false,
                    total: 0,
                    drift: [],
                    error: e instanceof Error ? e.message : 'Unknown error',
                });
            }
        }
        const okRows = results.filter((r) => r.ok);
        return {
            results,
            ok: okRows.length,
            failed: results.length - okRows.length,
            totalRows: okRows.reduce((a, r) => a + r.total, 0),
        };
    }
    async listBatches(args, canViewPii = false) {
        return this.reads.read('archive.batches', args, canViewPii ? ['pii'] : [], () => this.loadBatches(args, canViewPii));
    }
    async loadBatches(args, canViewPii = false) {
        const perPage = Math.min(Math.max(args.perPage ?? 25, 1), 200);
        const where = {};
        if (args.entity)
            where.rootType = args.entity;
        if (args.restored === true)
            where.restoredAt = { not: null };
        if (args.restored === false)
            where.restoredAt = null;
        if (args.state === 'archived') {
            where.restoredAt = null;
            where.purgedAt = null;
        }
        else if (args.state === 'restored') {
            where.restoredAt = { not: null };
        }
        else if (args.state === 'purged') {
            where.purgedAt = { not: null };
        }
        if (args.search)
            where.rootLabel = { contains: args.search.trim() };
        const total = await this.auth.deletionBatch.count({ where });
        const totalPages = Math.max(Math.ceil(total / perPage), 1);
        const requested = Math.max(args.page ?? 1, 1);
        const page = Math.min(requested, totalPages);
        const rows = await this.auth.deletionBatch.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            skip: (page - 1) * perPage,
            take: perPage,
            include: {
                actor: { select: { id: true, username: true } },
            },
        });
        return {
            rows: rows.map((b) => ({
                id: b.id,
                rootType: b.rootType,
                rootId: b.rootId,
                rootLabel: b.rootLabel,
                steps: this.parseSummary(b.summaryJson),
                totalRows: b.totalRows,
                actorName: b.actor
                    ? (0, merchant_ref_1.merchantRef)(b.actor.id, b.actor.username, canViewPii)
                    : null,
                createdAt: b.createdAt.toISOString(),
                restoredAt: b.restoredAt?.toISOString() ?? null,
                purgedAt: b.purgedAt?.toISOString() ?? null,
                purgedRows: b.purgedRows,
            })),
            pageInfo: {
                page,
                perPage,
                total,
                totalPages,
                from: total === 0 ? 0 : (page - 1) * perPage + 1,
                to: Math.min(page * perPage, total),
                clamped: requested !== page,
            },
        };
    }
    parseSummary(json) {
        if (!json)
            return [];
        try {
            const v = JSON.parse(json);
            return Array.isArray(v) ? v.filter((s) => s && s.count > 0) : [];
        }
        catch {
            return [];
        }
    }
    async invalidateGeo(rootType, rootId) {
        const id = BigInt(rootId);
        const keys = [];
        if (rootType === 'area') {
            const r = await this.catalog.$queryRaw `SELECT city_id FROM areas WHERE id = ${id}`;
            for (const x of r)
                keys.push(`geo:areas:${x.city_id}`);
        }
        else if (rootType === 'city') {
            const r = await this.catalog.$queryRaw `SELECT country_id FROM cities WHERE id = ${id}`;
            for (const x of r)
                keys.push(`geo:cities:${x.country_id}`);
            keys.push(`geo:areas:${rootId}`);
        }
        else {
            const r = await this.catalog.$queryRaw `SELECT id FROM cities WHERE country_id = ${Number(rootId)}`;
            keys.push(`geo:cities:${rootId}`, 'geo:dialcodes', 'geo:countries', 'geo:countries:all');
            for (const x of r)
                keys.push(`geo:areas:${x.id}`);
        }
        if (keys.length)
            await this.cache.del(...keys);
    }
    async syncIntegrationDoor(id) {
        try {
            const rows = await this.catalog.$queryRawUnsafe('SELECT secret_hash, deleted_at FROM integrations WHERE id = ? LIMIT 1', id);
            const hash = rows[0]?.secret_hash;
            if (!hash)
                return;
            if (!rows[0] || rows[0].deleted_at)
                await this.cache.set((0, webhook_shield_1.deadKey)(hash), 'blocked', 90 * 86_400);
            else
                await this.cache.del((0, webhook_shield_1.deadKey)(hash));
        }
        catch {
        }
    }
    async invalidate(rootType, rootId) {
        if (rootType === 'order' && rootId && /^\d+$/.test(rootId)) {
            this.orderMoney.touch([rootId]);
        }
        await Promise.all([
            this.cache.bumpVersion('catalog'),
            this.cache.bumpVersion('admincount'),
            this.cache.bumpVersion('export'),
            this.cache.bumpVersion('authz'),
            this.cache.bumpVersion('lp'),
            ...(rootType === 'integration'
                ? [this.cache.bumpVersion('int'), this.cache.bumpVersion(orders_cache_1.ORDER_DOC_NS)]
                : []),
            ...(rootType === 'product' || rootType === 'sku' || rootType === 'offer' || rootType === 'category'
                ? [
                    this.cache.bumpVersion(orders_cache_1.SELL_CFG_NS),
                    this.cache.bumpVersion(orders_cache_1.REPORTS_CACHE_NS),
                    this.cache.bumpVersion(orders_cache_1.INSIGHTS_CACHE_NS),
                ]
                : []),
            rootType === 'order'
                ? this.cache.bumpVersion(orders_cache_1.ORDER_COUNTS_NS)
                : Promise.resolve(),
            ...(rootType === 'order'
                ? [
                    (0, orders_cache_1.bumpOrderViews)(this.cache),
                    this.cache.bumpVersion(orders_cache_1.REPORTS_CACHE_NS),
                    this.cache.bumpVersion(orders_cache_1.INSIGHTS_CACHE_NS),
                    this.cache.bumpVersion(orders_cache_1.AGENT_PERF_CACHE_NS),
                ]
                : []),
        ]);
        if (rootType === 'user') {
            await this.cache.del('ord:agents:all', 'adm:acctmgr:all');
            if (rootId && /^\d+$/.test(rootId)) {
                await this.cache.del(`auth:actv:u${rootId}`, `user:label:${rootId}`, `user:uname:${rootId}`, `notif:prefs:u${rootId}`);
            }
        }
        if (rootType === 'role' || rootType === 'permission') {
            await this.cache.del('ord:agents:all');
        }
        if (rootType === 'country' && rootId && /^\d+$/.test(rootId)) {
            await this.cache.del('cat:lp:countries', 'cat:lp:fees');
            await this.cache.delMatching('ord:countries:*');
            await this.cache.delMatching(`ord:fprof:${rootId}:*`);
        }
        if (rootType === 'integration' && rootId) {
            await this.syncIntegrationDoor(rootId);
        }
        if (rootId && (rootType === 'city' || rootType === 'area' || rootType === 'country')) {
            await this.invalidateGeo(rootType, rootId);
        }
        this.storefront.publish(['landing:page']);
    }
};
exports.SoftDeleteService = SoftDeleteService;
exports.SoftDeleteService = SoftDeleteService = SoftDeleteService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        activity_service_1.ActivityService,
        admin_read_cache_service_1.AdminReadCacheService,
        storefront_publisher_service_1.StorefrontPublisherService,
        order_money_rollup_service_1.OrderMoneyRollupService,
        client_stats_service_1.ClientStatsService])
], SoftDeleteService);
//# sourceMappingURL=soft-delete.service.js.map