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
var ClientGroupsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.ClientGroupsService = void 0;
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const cache_service_1 = require("../cache/cache.service");
const app_exception_1 = require("../common/errors/app.exception");
const activity_service_1 = require("../activity/activity.service");
const orders_service_1 = require("../orders/orders.service");
const admin_util_1 = require("../admin/admin.util");
const client_stats_service_1 = require("./client-stats.service");
const client_groups_models_1 = require("./client-groups.models");
const TTL = 30;
const two = (v) => new generated_1.Prisma.Decimal(v == null ? 0 : v.toString()).toFixed(2);
const n = (v) => (v == null ? 0 : Number(v));
function cleanName(raw) {
    const name = raw.trim().replace(/\s+/g, ' ');
    if (!name)
        throw app_exception_1.AppException.validation('Group name is required', { field: 'name' });
    if (name.length > 80)
        throw app_exception_1.AppException.validation('Group name is too long (max 80)', { field: 'name' });
    return name;
}
let ClientGroupsService = ClientGroupsService_1 = class ClientGroupsService {
    db;
    cache;
    activity;
    orders;
    constructor(db, cache, activity, orders) {
        this.db = db;
        this.cache = cache;
        this.activity = activity;
        this.orders = orders;
    }
    async changed() {
        await this.cache.bumpVersion(client_stats_service_1.CLIENTS_NS);
    }
    async options() {
        const rows = await this.db.clientGroup.findMany({
            select: { id: true, name: true },
            orderBy: { name: 'asc' },
            take: 1000,
        });
        return rows;
    }
    async list(args) {
        const ver = await this.cache.version(client_stats_service_1.CLIENTS_NS);
        const key = `clients:groups:${ver}:${(0, node_crypto_1.createHash)('sha1')
            .update(JSON.stringify([args.page, args.perPage, args.search ?? '']))
            .digest('hex')
            .slice(0, 20)}`;
        return this.cache.getOrLoad(key, TTL, async () => {
            const q = (args.search ?? '').trim();
            const where = q
                ? generated_1.Prisma.sql `WHERE g.name LIKE ${`%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`}`
                : generated_1.Prisma.empty;
            const [{ c }] = await this.db.$queryRaw(generated_1.Prisma.sql `SELECT COUNT(*) AS c FROM client_groups g ${where}`);
            const { skip, take, info } = (0, admin_util_1.paginate)({ page: args.page, perPage: args.perPage }, Number(c));
            const rows = await this.db.$queryRaw(generated_1.Prisma.sql `
        SELECT g.id, g.name, g.created_at,
               COUNT(c.id) AS clients,
               COALESCE(SUM(s.total), 0) AS total,
               COALESCE(SUM(s.confirmed), 0) AS confirmed,
               COALESCE(SUM(s.cancelled), 0) AS cancelled,
               COALESCE(SUM(s.delivered), 0) AS delivered,
               COALESCE(SUM(s.returned), 0) AS returned,
               COALESCE(SUM(s.active), 0) AS active,
               COALESCE(SUM(s.cod_usd), 0) AS cod_usd,
               COALESCE(SUM(s.sales_usd), 0) AS sales_usd,
               COALESCE(SUM(s.cod_local), 0) AS cod_local,
               COALESCE(SUM(s.sales_local), 0) AS sales_local,
               COUNT(DISTINCT s.currency_code) AS ncur,
               MIN(s.currency_code) AS cur
          FROM (SELECT id, name, created_at FROM client_groups g ${where}
                 ORDER BY name LIMIT ${take} OFFSET ${skip}) g
          LEFT JOIN client_group_members gm ON gm.group_id = g.id
          LEFT JOIN clients c ON c.id = gm.client_id AND c.deleted_at IS NULL
          LEFT JOIN client_stats s ON s.client_id = c.id
         GROUP BY g.id, g.name, g.created_at
         ORDER BY g.name`);
            const ids = rows.map((r) => Number(r.id));
            const agentRows = ids.length
                ? await this.db.$queryRaw(generated_1.Prisma.sql `SELECT group_id, agent_id FROM client_group_agents WHERE group_id IN (${generated_1.Prisma.join(ids)})`)
                : [];
            const names = await this.userNames(agentRows.map((a) => a.agent_id));
            const symbols = await this.symbols(rows.map((r) => r.cur));
            const out = rows.map((r) => {
                const single = n(r.ncur) <= 1;
                return {
                    id: Number(r.id),
                    name: r.name,
                    createdAt: r.created_at,
                    clients: n(r.clients),
                    total: n(r.total),
                    confirmed: n(r.confirmed),
                    cancelled: n(r.cancelled),
                    delivered: n(r.delivered),
                    returned: n(r.returned),
                    active: n(r.active),
                    cod: two(single ? r.cod_local : r.cod_usd),
                    sales: two(single ? r.sales_local : r.sales_usd),
                    currencySymbol: single ? (r.cur ? (symbols.get(r.cur) ?? r.cur) : '') : '$',
                    agents: agentRows
                        .filter((a) => Number(a.group_id) === Number(r.id))
                        .map((a) => ({ id: String(a.agent_id), name: names.get(String(a.agent_id)) ?? `#${a.agent_id}` })),
                };
            });
            return { rows: out, pageInfo: info };
        });
    }
    async userNames(ids) {
        const out = new Map();
        const uniq = [...new Set(ids.map(String))].map((x) => BigInt(x));
        if (uniq.length === 0)
            return out;
        const users = await this.db.users.findMany({
            where: { id: { in: uniq } },
            select: { id: true, first_name: true, last_name: true, username: true },
        });
        for (const u of users)
            out.set(String(u.id), `${u.first_name} ${u.last_name}`.trim() || u.username);
        return out;
    }
    async symbols(codes) {
        const uniq = [...new Set(codes.filter((c) => !!c))];
        const out = new Map();
        if (uniq.length === 0)
            return out;
        const rows = await this.db.country.findMany({
            where: { currencyCode: { in: uniq } },
            select: { currencyCode: true, currencySymbol: true },
        });
        for (const r of rows)
            if (r.currencySymbol && !out.has(r.currencyCode))
                out.set(r.currencyCode, r.currencySymbol);
        return out;
    }
    async create(rawName, actorId) {
        const name = cleanName(rawName);
        try {
            const g = await this.db.clientGroup.create({ data: { name, createdBy: actorId }, select: { id: true, name: true } });
            await this.changed();
            this.activity.record({
                action: 'client-group.created',
                entityType: 'client-group',
                entityId: BigInt(g.id),
                entityLabel: g.name,
                summary: `Created client group ${g.name}`,
                actorId,
            });
            return g;
        }
        catch (e) {
            throw ClientGroupsService_1.dup(e);
        }
    }
    async rename(id, rawName, actorId) {
        const name = cleanName(rawName);
        const before = await this.db.clientGroup.findUnique({ where: { id }, select: { name: true } });
        if (!before)
            throw app_exception_1.AppException.notFound('Group not found');
        try {
            const g = await this.db.clientGroup.update({ where: { id }, data: { name }, select: { id: true, name: true } });
            await this.changed();
            this.activity.record({
                action: 'client-group.updated',
                entityType: 'client-group',
                entityId: BigInt(id),
                entityLabel: name,
                summary: `Renamed client group ${before.name} → ${name}`,
                diff: { name: [before.name, name] },
                actorId,
            });
            return g;
        }
        catch (e) {
            throw ClientGroupsService_1.dup(e);
        }
    }
    static dup(e) {
        if (e instanceof generated_1.Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
            return app_exception_1.AppException.conflict('A group with this name already exists', { field: 'name' });
        }
        return e;
    }
    async remove(id, actorId) {
        const g = await this.db.clientGroup.findUnique({ where: { id }, select: { name: true } });
        if (!g)
            throw app_exception_1.AppException.notFound('Group not found');
        await this.db.$transaction(async (tx) => {
            await tx.$executeRaw(generated_1.Prisma.sql `DELETE FROM client_group_members WHERE group_id = ${id}`);
            await tx.$executeRaw(generated_1.Prisma.sql `DELETE FROM client_group_agents WHERE group_id = ${id}`);
            await tx.$executeRaw(generated_1.Prisma.sql `DELETE FROM client_groups WHERE id = ${id}`);
        });
        await this.changed();
        this.activity.record({
            action: 'client-group.archived',
            entityType: 'client-group',
            entityId: BigInt(id),
            entityLabel: g.name,
            summary: `Deleted client group ${g.name} (unset from every client)`,
            actorId,
        });
    }
    async setForClients(clientIds, groupIds, mode, actorId) {
        const cids = [...new Set(clientIds)];
        const gids = [...new Set(groupIds)];
        const live = await this.db.clientGroup.findMany({ where: { id: { in: gids } }, select: { id: true } });
        if (live.length === 0)
            throw app_exception_1.AppException.validation('Those groups no longer exist');
        const liveIds = live.map((g) => g.id);
        let affected = 0;
        if (mode === client_groups_models_1.ClientGroupMode.add) {
            affected = await this.db.$executeRaw(generated_1.Prisma.sql `
        INSERT IGNORE INTO client_group_members (group_id, client_id)
        SELECT g.id, c.id
          FROM clients c
          JOIN client_groups g ON g.id IN (${generated_1.Prisma.join(liveIds)})
         WHERE c.id IN (${generated_1.Prisma.join(cids)}) AND c.deleted_at IS NULL`);
        }
        else {
            affected = await this.db.$executeRaw(generated_1.Prisma.sql `
        DELETE FROM client_group_members
         WHERE group_id IN (${generated_1.Prisma.join(liveIds)}) AND client_id IN (${generated_1.Prisma.join(cids)})`);
        }
        if (affected > 0) {
            await this.changed();
            this.activity.record({
                action: 'client-group.updated',
                entityType: 'client-group',
                entityId: BigInt(liveIds[0]),
                entityLabel: String(liveIds.length) + ' group(s)',
                summary: `${mode === client_groups_models_1.ClientGroupMode.add ? 'Set' : 'Removed'} ${liveIds.length} group(s) on ${cids.length} client(s)`,
                actorId,
            });
        }
        return affected;
    }
    async setAgents(groupId, agentIds, actorId) {
        const g = await this.db.clientGroup.findUnique({ where: { id: groupId }, select: { name: true } });
        if (!g)
            throw app_exception_1.AppException.notFound('Group not found');
        const ids = [...new Set(agentIds)];
        for (const a of ids) {
            if (!(await this.orders.isAssignableAgent(a))) {
                throw app_exception_1.AppException.validation('One of those users is not an operations agent', { field: 'agentIds' });
            }
        }
        await this.db.$transaction(async (tx) => {
            if (ids.length) {
                await tx.$executeRaw(generated_1.Prisma.sql `DELETE FROM client_group_agents WHERE group_id = ${groupId} AND agent_id NOT IN (${generated_1.Prisma.join(ids)})`);
                await tx.$executeRaw(generated_1.Prisma.sql `
          INSERT IGNORE INTO client_group_agents (group_id, agent_id)
          VALUES ${generated_1.Prisma.join(ids.map((a) => generated_1.Prisma.sql `(${groupId}, ${a})`))}`);
            }
            else {
                await tx.$executeRaw(generated_1.Prisma.sql `DELETE FROM client_group_agents WHERE group_id = ${groupId}`);
            }
        });
        await this.changed();
        this.activity.record({
            action: 'client-group.updated',
            entityType: 'client-group',
            entityId: BigInt(groupId),
            entityLabel: g.name,
            summary: `Assigned client group ${g.name} to ${ids.length} agent(s)`,
            actorId,
        });
    }
};
exports.ClientGroupsService = ClientGroupsService;
exports.ClientGroupsService = ClientGroupsService = ClientGroupsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        activity_service_1.ActivityService,
        orders_service_1.OrdersService])
], ClientGroupsService);
//# sourceMappingURL=client-groups.service.js.map