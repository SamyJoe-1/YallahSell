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
var ClientsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.ClientsService = void 0;
exports.dateFilters = dateFilters;
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const generated_1 = require("../prisma/catalog/generated");
const cache_service_1 = require("../cache/cache.service");
const app_exception_1 = require("../common/errors/app.exception");
const public_urls_1 = require("../common/public-urls");
const admin_util_1 = require("../admin/admin.util");
const geo_service_1 = require("../geo/geo.service");
const activity_service_1 = require("../activity/activity.service");
const order_create_service_1 = require("../orders/order-create.service");
const order_mutations_service_1 = require("../orders/order-mutations.service");
const orders_service_1 = require("../orders/orders.service");
const phone_1 = require("../orders/phone");
const client_stats_service_1 = require("./client-stats.service");
const clients_models_1 = require("./clients.models");
const order_finished_1 = require("./order-finished");
function dateFilters(preset, from, to) {
    const w = (0, admin_util_1.resolveDateWindow)(preset, from, to);
    return { dateGte: w.gte, dateLt: w.lt };
}
const LIST_TTL = 30;
const VIEW_ORDERS_LIMIT = 50;
function likeEscape(s) {
    return s.replace(/[\\%_]/g, (m) => `\\${m}`);
}
const two = (v) => new generated_1.Prisma.Decimal(v == null ? 0 : v.toString()).toFixed(2);
const trimmed = (v) => {
    const s = (v ?? '').trim();
    return s === '' ? null : s;
};
let ClientsService = ClientsService_1 = class ClientsService {
    db;
    cache;
    stats;
    geo;
    activity;
    orderCreate;
    mutations;
    orders;
    logger = new common_1.Logger(ClientsService_1.name);
    constructor(db, cache, stats, geo, activity, orderCreate, mutations, orders) {
        this.db = db;
        this.cache = cache;
        this.stats = stats;
        this.geo = geo;
        this.activity = activity;
        this.orderCreate = orderCreate;
        this.mutations = mutations;
        this.orders = orders;
    }
    static assertTab(v, tab) {
        if (!v.all && tab === clients_models_1.ClientTab.hidden)
            throw app_exception_1.AppException.forbidden();
        if (!v.all && !v.agent && tab === clients_models_1.ClientTab.fresh)
            throw app_exception_1.AppException.forbidden();
    }
    static source(v, tab, search, f = {}) {
        const where = [generated_1.Prisma.sql `c.deleted_at IS NULL`];
        if (v.all || v.agent) {
            if (v.agent) {
                where.push(generated_1.Prisma.sql `(EXISTS (SELECT 1 FROM client_group_members gm
                                JOIN client_group_agents ga ON ga.group_id = gm.group_id
                               WHERE gm.client_id = s.client_id AND ga.agent_id = ${v.id})
                     OR EXISTS (SELECT 1 FROM orders o
                                 WHERE o.client_id = s.client_id AND o.agent_id = ${v.id}
                                   AND o.deleted_at IS NULL))`);
            }
            if (tab === clients_models_1.ClientTab.hidden)
                where.push(generated_1.Prisma.sql `s.is_hidden = 1`);
            else
                where.push(generated_1.Prisma.sql `s.is_hidden = 0`);
            if (tab === clients_models_1.ClientTab.active)
                where.push(generated_1.Prisma.sql `s.has_active = 1`);
            if (tab === clients_models_1.ClientTab.junk)
                where.push(generated_1.Prisma.sql `s.is_junk = 1`);
            if (tab === clients_models_1.ClientTab.fresh)
                where.push(generated_1.Prisma.sql `s.total = 0`);
        }
        else {
            where.push(generated_1.Prisma.sql `s.merchant_id = ${v.id}`);
            if (tab === clients_models_1.ClientTab.active)
                where.push(generated_1.Prisma.sql `s.has_active = 1`);
            if (tab === clients_models_1.ClientTab.junk)
                where.push(generated_1.Prisma.sql `s.is_junk = 1`);
        }
        const q = (search ?? '').trim();
        if (q) {
            const digits = q.replace(/\D/g, '');
            const orderScope = !v.all && !v.agent ? generated_1.Prisma.sql ` AND o.merchant_id = ${v.id}` : generated_1.Prisma.empty;
            if (digits.length >= 3 && /^[\d\s+()\-]+$/.test(q)) {
                const nat = digits.replace(/^0+/, '');
                const legs = [
                    generated_1.Prisma.sql `c.phone_e164 LIKE ${`${digits}%`}`,
                    generated_1.Prisma.sql `c.phone_national LIKE ${`${nat || digits}%`}`,
                ];
                if (digits.length <= 12)
                    legs.push(generated_1.Prisma.sql `c.id = ${BigInt(digits)}`);
                if (digits.length <= 15) {
                    legs.push(generated_1.Prisma.sql `EXISTS (SELECT 1 FROM orders o WHERE o.id = ${BigInt(digits)} AND o.client_id = c.id${orderScope})`);
                }
                where.push(generated_1.Prisma.sql `(${generated_1.Prisma.join(legs, ' OR ')})`);
            }
            else if (/^\d{1,2}$/.test(q)) {
                where.push(generated_1.Prisma.sql `c.id = ${BigInt(q)}`);
            }
            else {
                const like = `%${likeEscape(q)}%`;
                where.push(generated_1.Prisma.sql `(c.name LIKE ${like} OR c.email LIKE ${like} OR c.address LIKE ${like}
                    OR c.national_address LIKE ${like}
                    OR c.id IN (SELECT o.client_id FROM orders o WHERE o.reference = ${q}${orderScope}))`);
            }
        }
        if (f.dateGte)
            where.push(generated_1.Prisma.sql `c.created_at >= ${f.dateGte}`);
        if (f.dateLt)
            where.push(generated_1.Prisma.sql `c.created_at < ${f.dateLt}`);
        const toIds = (a) => (a ?? []).filter((x) => /^\d+$/.test(x)).map((x) => BigInt(x));
        const orderLegs = [];
        const statuses = f.statuses ?? [];
        if (statuses.length)
            orderLegs.push(generated_1.Prisma.sql `o.status IN (${generated_1.Prisma.join(statuses)})`);
        const staffLike = v.all || !!v.agent;
        const merchants = staffLike ? toIds(f.merchantIds) : [];
        if (!staffLike)
            orderLegs.push(generated_1.Prisma.sql `o.merchant_id = ${v.id}`);
        else if (merchants.length)
            orderLegs.push(generated_1.Prisma.sql `o.merchant_id IN (${generated_1.Prisma.join(merchants)})`);
        const products = toIds(f.productIds);
        if (products.length) {
            orderLegs.push(generated_1.Prisma.sql `EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.id AND i.product_id IN (${generated_1.Prisma.join(products)}))`);
        }
        if (statuses.length || products.length || merchants.length) {
            where.push(generated_1.Prisma.sql `EXISTS (SELECT 1 FROM orders o WHERE o.client_id = s.client_id AND o.deleted_at IS NULL
                           AND o.status <> 'duplicated' AND ${generated_1.Prisma.join(orderLegs, ' AND ')})`);
        }
        const groups = staffLike ? toIds(f.groupIds) : [];
        if (groups.length) {
            where.push(generated_1.Prisma.sql `EXISTS (SELECT 1 FROM client_group_members fg WHERE fg.client_id = s.client_id AND fg.group_id IN (${generated_1.Prisma.join(groups)}))`);
        }
        const table = v.all || v.agent ? generated_1.Prisma.sql `client_stats s` : generated_1.Prisma.sql `client_merchant_stats s`;
        return generated_1.Prisma.sql `FROM ${table} JOIN clients c ON c.id = s.client_id WHERE ${generated_1.Prisma.join(where, ' AND ')}`;
    }
    async scopeKey(v, kind, extra) {
        const ver = await this.cache.version(client_stats_service_1.CLIENTS_NS);
        const scope = v.all ? 'all' : v.agent ? `a${v.id}` : `m${v.id}`;
        return `clients:${kind}:${ver}:${scope}:${(0, node_crypto_1.createHash)('sha1').update(extra).digest('hex').slice(0, 20)}`;
    }
    async list(v, args) {
        ClientsService_1.assertTab(v, args.tab);
        const indexing = !(await this.stats.isReady());
        const filters = {
            statuses: args.statuses,
            merchantIds: args.merchantIds,
            productIds: args.productIds,
            groupIds: args.groupIds,
            ...dateFilters(args.datePreset, args.dateFrom, args.dateTo),
        };
        const from = ClientsService_1.source(v, args.tab, args.search, filters);
        const key = await this.scopeKey(v, 'page', JSON.stringify([args.tab, args.search ?? '', args.page, args.perPage, args.sort ?? '', args.dir, filters]));
        const doc = await this.cache.getOrLoad(key, LIST_TTL, async () => {
            const [{ n }] = await this.db.$queryRaw(generated_1.Prisma.sql `SELECT COUNT(*) AS n ${from}`);
            const total = Number(n);
            const { skip, take, info } = (0, admin_util_1.paginate)({ page: args.page, perPage: args.perPage }, total);
            const dir = args.dir === 'asc' ? generated_1.Prisma.sql `ASC` : generated_1.Prisma.sql `DESC`;
            const sort = args.sort ??
                (args.tab === clients_models_1.ClientTab.fresh ? 'id' : args.tab === clients_models_1.ClientTab.junk ? 'lastOrder' : 'cod');
            const COUNTERS = {
                cod: generated_1.Prisma.sql `s.cod_usd`,
                cancelled: generated_1.Prisma.sql `s.cancelled`,
                confirmed: generated_1.Prisma.sql `s.confirmed`,
                delivered: generated_1.Prisma.sql `s.delivered`,
                returned: generated_1.Prisma.sql `s.returned`,
            };
            const order = sort === 'id'
                ? generated_1.Prisma.sql `s.client_id ${dir}`
                : sort in COUNTERS
                    ? generated_1.Prisma.sql `${COUNTERS[sort]} ${dir}, s.client_id ${dir}`
                    : generated_1.Prisma.sql `s.last_order_at ${dir}, s.client_id ${dir}`;
            const hiddenCol = v.all ? generated_1.Prisma.sql `s.is_hidden` : generated_1.Prisma.sql `0`;
            const rows = await this.db.$queryRaw(generated_1.Prisma.sql `
        SELECT c.id, c.name, c.phone_code, c.phone_national, c.country_id, c.created_at,
               ${hiddenCol} AS hidden,
               s.total, s.confirmed, s.cancelled, s.delivered, s.returned, s.active,
               s.cod_usd, s.sales_usd, s.cod_local, s.sales_local, s.currency_code,
               s.last_order_id
          ${from}
         ORDER BY ${order}
         LIMIT ${take} OFFSET ${skip}`);
            const allOrders = new Map();
            if (args.tab === clients_models_1.ClientTab.fresh && rows.length) {
                const counts = await this.db.$queryRaw(generated_1.Prisma.sql `
          SELECT client_id, COUNT(*) AS n FROM orders
           WHERE client_id IN (${generated_1.Prisma.join(rows.map((r) => r.id))})
             AND deleted_at IS NOT NULL
           GROUP BY client_id`);
                for (const c of counts)
                    allOrders.set(String(c.client_id), Number(c.n));
            }
            const symbols = await this.currencySymbols(rows.map((r) => r.currency_code));
            const groupsBy = await this.groupsOf(v, rows.map((r) => r.id));
            const lastIds = rows.map((r) => r.last_order_id).filter((x) => x != null);
            const last = await this.lastOrders(lastIds);
            const mapped = rows.map((r) => ({
                id: String(r.id),
                name: r.name,
                phoneCode: r.phone_code,
                phoneNational: r.phone_national,
                countryId: r.country_id == null ? null : Number(r.country_id),
                createdAt: r.created_at,
                hidden: !!r.hidden,
                total: Number(r.total),
                confirmed: Number(r.confirmed),
                cancelled: Number(r.cancelled),
                delivered: Number(r.delivered),
                returned: Number(r.returned),
                active: Number(r.active),
                codUsd: two(r.cod_usd),
                salesUsd: two(r.sales_usd),
                codLocal: two(r.cod_local),
                salesLocal: two(r.sales_local),
                currencySymbol: r.currency_code ? (symbols.get(r.currency_code) ?? r.currency_code) : '',
                lastOrder: r.last_order_id ? (last.get(String(r.last_order_id)) ?? null) : null,
                allOrders: args.tab === clients_models_1.ClientTab.fresh ? (allOrders.get(String(r.id)) ?? 0) : null,
                groups: groupsBy.get(String(r.id)) ?? [],
            }));
            return { rows: mapped, pageInfo: info };
        });
        return { rows: doc.rows, pageInfo: doc.pageInfo, indexing };
    }
    async groupOptions(v) {
        if (!v.all && !v.agent)
            return [];
        const key = await this.scopeKey(v, 'groupopts', '');
        return this.cache.getOrLoad(key, LIST_TTL, async () => {
            const rows = await this.db.$queryRaw(generated_1.Prisma.sql `
        SELECT g.id, g.name FROM client_groups g
        ${v.agent ? generated_1.Prisma.sql `JOIN client_group_agents ga ON ga.group_id = g.id AND ga.agent_id = ${v.id}` : generated_1.Prisma.empty}
        ORDER BY g.name LIMIT 500`);
            return rows.map((r) => ({ id: Number(r.id), name: r.name }));
        });
    }
    async tabCounts(v) {
        const key = await this.scopeKey(v, 'counts', '');
        return this.cache.getOrLoad(key, LIST_TTL, async () => {
            const count = async (tab) => {
                const [{ n }] = await this.db.$queryRaw(generated_1.Prisma.sql `SELECT COUNT(*) AS n ${ClientsService_1.source(v, tab)}`);
                return Number(n);
            };
            if (v.agent) {
                const [all, active, junk, fresh] = await Promise.all([
                    count(clients_models_1.ClientTab.all),
                    count(clients_models_1.ClientTab.active),
                    count(clients_models_1.ClientTab.junk),
                    count(clients_models_1.ClientTab.fresh),
                ]);
                return { all, active, junk, hidden: 0, fresh };
            }
            if (!v.all) {
                const [all, active, junk] = await Promise.all([
                    count(clients_models_1.ClientTab.all),
                    count(clients_models_1.ClientTab.active),
                    count(clients_models_1.ClientTab.junk),
                ]);
                return { all, active, junk, hidden: 0, fresh: 0 };
            }
            const [all, active, junk, hidden, fresh] = await Promise.all([
                count(clients_models_1.ClientTab.all),
                count(clients_models_1.ClientTab.active),
                count(clients_models_1.ClientTab.junk),
                count(clients_models_1.ClientTab.hidden),
                count(clients_models_1.ClientTab.fresh),
            ]);
            return { all, active, junk, hidden, fresh };
        });
    }
    async groupsOf(v, ids) {
        const out = new Map();
        if (ids.length === 0 || (!v.all && !v.agent))
            return out;
        const rows = await this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT gm.client_id, g.id, g.name
        FROM client_group_members gm
        JOIN client_groups g ON g.id = gm.group_id
        ${v.agent ? generated_1.Prisma.sql `JOIN client_group_agents ga ON ga.group_id = g.id AND ga.agent_id = ${v.id}` : generated_1.Prisma.empty}
       WHERE gm.client_id IN (${generated_1.Prisma.join(ids)})
       ORDER BY g.name`);
        for (const r of rows) {
            const k = String(r.client_id);
            out.set(k, [...(out.get(k) ?? []), { id: Number(r.id), name: r.name }]);
        }
        return out;
    }
    async exportPage(v, args, page, perPage) {
        ClientsService_1.assertTab(v, args.tab);
        const base = ClientsService_1.source(v, args.tab, args.search, args.filters);
        const from = args.ids?.length
            ? generated_1.Prisma.sql `${base} AND c.id IN (${generated_1.Prisma.join(args.ids)})`
            : base;
        const [{ n }] = await this.db.$queryRaw(generated_1.Prisma.sql `SELECT COUNT(*) AS n ${from}`);
        const rows = await this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT c.id, c.name, c.phone_code, c.phone_national, c.country_id, c.created_at,
             0 AS hidden, s.total, s.confirmed, s.cancelled, s.delivered, s.returned, s.active,
             s.cod_usd, s.sales_usd, s.cod_local, s.sales_local, s.currency_code, s.last_order_id
        ${from}
       ORDER BY s.cod_usd DESC, s.client_id DESC
       LIMIT ${perPage} OFFSET ${(page - 1) * perPage}`);
        const [groupsBy, last, countries] = await Promise.all([
            this.groupsOf(v, rows.map((r) => r.id)),
            this.lastOrders(rows.map((r) => r.last_order_id).filter((x) => x != null)),
            this.geo.dialCodes(),
        ]);
        const countryName = new Map(countries.map((c) => [c.id, c.nameEn]));
        return {
            total: Number(n),
            rows: rows.map((r) => {
                const lo = r.last_order_id ? last.get(String(r.last_order_id)) : undefined;
                return {
                    id: String(r.id),
                    name: r.name,
                    phone: `+${r.phone_code}${r.phone_national}`,
                    country: r.country_id == null ? '' : (countryName.get(Number(r.country_id)) ?? ''),
                    groups: (groupsBy.get(String(r.id)) ?? []).map((g) => g.name).join(', '),
                    createdAt: r.created_at,
                    orders: Number(r.total),
                    cancelled: Number(r.cancelled),
                    confirmed: Number(r.confirmed),
                    delivered: Number(r.delivered),
                    returned: Number(r.returned),
                    cod: two(r.cod_local),
                    sales: two(r.sales_local),
                    currency: r.currency_code ?? '',
                    lastStatus: lo?.status ?? '',
                    lastOrderAt: lo?.createdAt ?? null,
                };
            }),
        };
    }
    async currencySymbols(codes) {
        const uniq = [...new Set(codes.filter((c) => !!c))];
        const out = new Map();
        if (uniq.length === 0)
            return out;
        const rows = await this.db.country.findMany({
            where: { currencyCode: { in: uniq } },
            select: { currencyCode: true, currencySymbol: true },
        });
        for (const r of rows) {
            if (r.currencySymbol && !out.has(r.currencyCode))
                out.set(r.currencyCode, r.currencySymbol);
        }
        return out;
    }
    async lastOrders(ids) {
        const out = new Map();
        if (ids.length === 0)
            return out;
        const rows = await this.db.order.findMany({
            where: { id: { in: ids } },
            select: {
                id: true,
                type: true,
                status: true,
                payment: true,
                financeManaged: true,
                feeProfileId: true,
                dropProfileId: true,
                confirmedAt: true,
                cancelledAt: true,
                closedAt: true,
                deliveredAt: true,
                returnedAt: true,
                paidAt: true,
                createdAt: true,
            },
        });
        const labels = await this.idLabels(rows);
        for (const o of rows) {
            out.set(String(o.id), {
                id: String(o.id),
                idLabel: labels.get(String(o.id)) ?? String(o.id),
                type: o.type,
                status: o.status,
                createdAt: o.createdAt,
                finishedAt: (0, order_finished_1.finishedAtOf)(o),
            });
        }
        return out;
    }
    async idLabels(rows) {
        const pids = [
            ...new Set(rows
                .map((r) => r.feeProfileId ?? r.dropProfileId)
                .filter((x) => x != null)),
        ];
        const profiles = pids.length
            ? await this.db.profileFee.findMany({
                where: { id: { in: pids } },
                select: { id: true, idPrefix: true, idSuffix: true },
            })
            : [];
        const byId = new Map(profiles.map((p) => [p.id, p]));
        return new Map(rows.map((r) => {
            const p = byId.get((r.feeProfileId ?? r.dropProfileId));
            return [String(r.id), `${p?.idPrefix ?? ''}${r.id}${p?.idSuffix ?? ''}`];
        }));
    }
    async profile(v, clientId) {
        await this.assertVisible(v, clientId);
        const c = await this.db.client.findFirst({
            where: { id: clientId, deletedAt: null },
            select: { id: true, name: true, phoneCode: true, phoneNational: true, countryId: true },
        });
        if (!c)
            throw app_exception_1.AppException.notFound('Client not found');
        return {
            id: String(c.id),
            name: c.name,
            phoneCode: c.phoneCode,
            phoneNational: c.phoneNational,
            countryId: c.countryId,
        };
    }
    async assertVisible(v, clientId) {
        if (v.all)
            return;
        if (v.agent) {
            const mine = await this.db.$queryRaw(generated_1.Prisma.sql `SELECT 1 AS n FROM client_group_members gm
                     JOIN client_group_agents ga ON ga.group_id = gm.group_id
                    WHERE gm.client_id = ${clientId} AND ga.agent_id = ${v.id} LIMIT 1`);
            if (mine.length > 0)
                return;
            const assigned = await this.db.$queryRaw(generated_1.Prisma.sql `SELECT 1 AS n FROM orders
                    WHERE client_id = ${clientId} AND agent_id = ${v.id} AND deleted_at IS NULL LIMIT 1`);
            if (assigned.length === 0)
                throw app_exception_1.AppException.notFound('Client not found');
            return;
        }
        const hit = await this.db.$queryRaw(generated_1.Prisma.sql `SELECT 1 AS n FROM client_merchant_stats
                  WHERE merchant_id = ${v.id} AND client_id = ${clientId} LIMIT 1`);
        if (hit.length === 0)
            throw app_exception_1.AppException.notFound('Client not found');
    }
    async people(ids) {
        const out = new Map();
        if (ids.length === 0)
            return out;
        const users = await this.db.users.findMany({
            where: { id: { in: ids } },
            select: { id: true, first_name: true, last_name: true, username: true, avatar: true },
        });
        for (const u of users) {
            out.set(String(u.id), {
                name: `${u.first_name} ${u.last_name}`.trim() || u.username,
                username: u.username,
                avatar: (0, public_urls_1.absoluteMediaUrl)(u.avatar) ?? null,
            });
        }
        return out;
    }
    partner(id, who, n, symbols) {
        const cur = typeof n.currency_code === 'string' ? n.currency_code : '';
        return {
            id: String(id),
            name: who?.name ?? `#${id}`,
            username: who?.username ?? null,
            avatar: who?.avatar ?? null,
            total: Number(n.total ?? 0),
            confirmed: Number(n.confirmed ?? 0),
            cancelled: Number(n.cancelled ?? 0),
            delivered: Number(n.delivered ?? 0),
            returned: Number(n.returned ?? 0),
            active: Number(n.active ?? 0),
            codUsd: two(n.cod_usd),
            salesUsd: two(n.sales_usd),
            codLocal: two(n.cod_local),
            salesLocal: two(n.sales_local),
            currencySymbol: cur ? (symbols.get(cur) ?? cur) : '',
        };
    }
    async merchantsOf(v, clientId) {
        if (!v.all)
            throw app_exception_1.AppException.forbidden();
        const rows = await this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT merchant_id, total, confirmed, cancelled, delivered, returned, active, cod_usd, sales_usd,
             cod_local, sales_local, currency_code
        FROM client_merchant_stats
       WHERE client_id = ${clientId}
       ORDER BY total DESC, merchant_id
       LIMIT 200`);
        const [who, symbols] = await Promise.all([
            this.people(rows.map((r) => r.merchant_id)),
            this.currencySymbols(rows.map((r) => r.currency_code)),
        ]);
        return rows.map((r) => this.partner(r.merchant_id, who.get(String(r.merchant_id)), r, symbols));
    }
    async agentsOf(v, clientId) {
        if (!v.all)
            throw app_exception_1.AppException.forbidden();
        const rows = await this.db.$queryRaw(generated_1.Prisma.sql `
      SELECT o.agent_id, ${client_stats_service_1.ORDER_AGG}, ${client_stats_service_1.ORDER_AGG_LOCAL}
        FROM orders o
        JOIN (SELECT o2.agent_id, MAX(o2.id) AS mid
                FROM orders o2
               WHERE o2.client_id = ${clientId} AND o2.agent_id IS NOT NULL
                 AND o2.deleted_at IS NULL AND o2.status <> 'duplicated'
               GROUP BY o2.agent_id) m ON m.agent_id = o.agent_id
        JOIN orders lo ON lo.id = m.mid
       WHERE o.client_id = ${clientId} AND o.agent_id IS NOT NULL AND ${client_stats_service_1.ORDER_AGG_WHERE}
       GROUP BY o.agent_id, lo.currency_code, lo.exchange_rate
       ORDER BY total DESC, o.agent_id
       LIMIT 200`);
        const [who, symbols] = await Promise.all([
            this.people(rows.map((r) => r.agent_id)),
            this.currencySymbols(rows.map((r) => r.currency_code)),
        ]);
        return rows.map((r) => this.partner(r.agent_id, who.get(String(r.agent_id)), r, symbols));
    }
    async ordersOf(v, clientId) {
        await this.assertVisible(v, clientId);
        const rows = await this.db.order.findMany({
            where: {
                clientId,
                deletedAt: null,
                status: { not: 'duplicated' },
                ...(v.all || v.agent ? {} : { merchantId: v.id }),
            },
            orderBy: { id: 'desc' },
            take: VIEW_ORDERS_LIMIT,
            select: {
                id: true,
                type: true,
                status: true,
                payment: true,
                financeManaged: true,
                feeProfileId: true,
                dropProfileId: true,
                currencyCode: true,
                grandTotal: true,
                finalTotal: true,
                confirmedAt: true,
                cancelledAt: true,
                closedAt: true,
                deliveredAt: true,
                returnedAt: true,
                paidAt: true,
                createdAt: true,
            },
        });
        if (rows.length === 0)
            return [];
        const ids = rows.map((r) => r.id);
        const [items, labels, symbols] = await Promise.all([
            this.db.orderItem.findMany({
                where: { orderId: { in: ids } },
                orderBy: [{ orderId: 'desc' }, { id: 'asc' }],
                select: {
                    orderId: true,
                    kind: true,
                    qty: true,
                    sku: { select: { products: { select: { titleEn: true, titleAr: true } } } },
                },
            }),
            this.idLabels(rows),
            this.db.country.findMany({
                where: { currencyCode: { in: [...new Set(rows.map((r) => r.currencyCode))] } },
                select: { currencyCode: true, currencySymbol: true },
            }),
        ]);
        const sym = new Map();
        for (const s of symbols)
            if (s.currencySymbol && !sym.has(s.currencyCode))
                sym.set(s.currencyCode, s.currencySymbol);
        const byOrder = new Map();
        for (const it of items) {
            const k = String(it.orderId);
            const list = byOrder.get(k) ?? [];
            list.push({
                title: it.sku.products.titleEn,
                titleAr: it.sku.products.titleAr ?? null,
                kind: it.kind,
                qty: it.qty,
            });
            byOrder.set(k, list);
        }
        return rows.map((o) => ({
            id: String(o.id),
            idLabel: labels.get(String(o.id)) ?? String(o.id),
            type: o.type,
            status: o.status,
            createdAt: o.createdAt,
            finishedAt: (0, order_finished_1.finishedAtOf)(o),
            payable: two(o.finalTotal ?? o.grandTotal),
            currencySymbol: sym.get(o.currencyCode) ?? o.currencyCode,
            lines: byOrder.get(String(o.id)) ?? [],
        }));
    }
    async setHidden(clientIds, hidden, actorId) {
        if (clientIds.length === 0)
            return 0;
        const ids = [...new Set(clientIds)].slice(0, 500);
        const affected = await this.db.$transaction(async (tx) => {
            await tx.$executeRaw(generated_1.Prisma.sql `
        INSERT IGNORE INTO client_stats (client_id)
        SELECT id FROM clients WHERE id IN (${generated_1.Prisma.join(ids)}) AND deleted_at IS NULL`);
            return tx.$executeRaw(generated_1.Prisma.sql `
        UPDATE client_stats
           SET is_hidden = ${hidden ? 1 : 0},
               hidden_at = ${hidden ? new Date() : null},
               hidden_by = ${hidden ? actorId : null}
         WHERE client_id IN (${generated_1.Prisma.join(ids)}) AND is_hidden <> ${hidden ? 1 : 0}`);
        });
        if (affected > 0) {
            await this.cache.bumpVersion(client_stats_service_1.CLIENTS_NS);
            for (const id of ids) {
                this.activity.record({
                    action: 'client.updated',
                    entityType: 'client',
                    entityId: id,
                    entityLabel: String(id),
                    summary: hidden ? 'Hid the client (Hidden page)' : 'Restored the client from Hidden',
                    actorId,
                });
            }
        }
        return affected;
    }
    async deleteClient(clientId, actorId) {
        const affected = await this.db.$executeRaw(generated_1.Prisma.sql `
      UPDATE clients c
         SET c.deleted_at = NOW(), c.deleted_by = ${actorId}
       WHERE c.id = ${clientId} AND c.deleted_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM orders o
                          WHERE o.client_id = c.id AND o.deleted_at IS NULL)`);
        if (affected === 0) {
            throw app_exception_1.AppException.conflict('This client cannot be deleted — it does not exist or it still has orders');
        }
        await this.cache.bumpVersion(client_stats_service_1.CLIENTS_NS);
        this.activity.record({
            action: 'client.archived',
            entityType: "client",
            entityId: clientId,
            entityLabel: String(clientId),
            summary: "Deleted the client (Fresh Leads)",
            actorId,
        });
    }
    async orderDefaults(v, clientId) {
        if (!v.all && !v.agent)
            throw app_exception_1.AppException.forbidden();
        await this.assertVisible(v, clientId);
        const c = await this.db.client.findFirst({
            where: { id: clientId, deletedAt: null },
            select: { countryId: true },
        });
        if (!c)
            throw app_exception_1.AppException.notFound('Client not found');
        const last = await this.db.order.findFirst({
            where: { clientId, deletedAt: null, status: { not: 'duplicated' } },
            orderBy: { id: 'desc' },
            select: { merchantId: true, type: true, feeProfileId: true, dropProfileId: true, countryId: true },
        });
        if (!last) {
            return { merchantId: null, merchantName: null, type: null, profileId: null, countryId: c.countryId };
        }
        const who = await this.people([last.merchantId]);
        const type = last.type === 'logistic' ? null : last.type;
        return {
            merchantId: String(last.merchantId),
            merchantName: who.get(String(last.merchantId))?.name ?? `#${last.merchantId}`,
            type,
            profileId: type ? (last.feeProfileId ?? last.dropProfileId ?? null) : null,
            countryId: c.countryId ?? last.countryId,
        };
    }
    async createOrder(v, input, actorId) {
        if (!v.all && !v.agent)
            throw app_exception_1.AppException.forbidden();
        const clientId = BigInt(input.clientId);
        await this.assertVisible(v, clientId);
        if (input.outcome === 'cancelled' && !input.cancelReasonId) {
            throw app_exception_1.AppException.validation('A cancellation reason is required', { field: 'cancelReasonId' });
        }
        const c = await this.db.client.findFirst({
            where: { id: clientId, deletedAt: null },
            select: {
                id: true,
                name: true,
                phoneCode: true,
                phoneNational: true,
                countryId: true,
                cityId: true,
                areaId: true,
                address: true,
                nationalAddress: true,
                lat: true,
                lng: true,
            },
        });
        if (!c)
            throw app_exception_1.AppException.notFound('Client not found');
        let countryId = c.countryId;
        if (countryId == null) {
            const last = await this.db.order.findFirst({
                where: { clientId, deletedAt: null },
                orderBy: { id: 'desc' },
                select: { countryId: true },
            });
            countryId = last?.countryId ?? null;
        }
        if (countryId == null) {
            throw app_exception_1.AppException.validation('This client has no country — edit the client first');
        }
        const agentId = input.agentId ? BigInt(input.agentId) : actorId;
        const assignable = await this.orders.isAssignableAgent(agentId);
        if (!assignable && agentId !== actorId) {
            throw app_exception_1.AppException.validation('That user is not an operations agent and cannot own orders.', {
                field: 'agentId',
            });
        }
        const type = input.type;
        const created = await this.orderCreate.create({
            type,
            merchantId: BigInt(input.merchantId),
            countryId,
            feeProfileId: type === 'drop_shipping' ? null : (input.profileId ?? null),
            dropProfileId: type === 'drop_shipping' ? (input.profileId ?? null) : null,
            clientName: c.name,
            phoneCode: c.phoneCode,
            phone: c.phoneNational,
            cityId: c.cityId,
            areaId: c.areaId,
            address: c.address,
            nationalAddress: c.nationalAddress,
            lat: c.lat?.toString() ?? null,
            lng: c.lng?.toString() ?? null,
        }, actorId);
        const orderId = BigInt(created.id);
        if (assignable)
            await this.mutations.assign(actorId, [orderId], agentId);
        const before = await this.db.order.findUnique({ where: { id: orderId }, select: { status: true } });
        const alreadyAnswered = before?.status === 'processing';
        if (input.outcome === 'no_answer') {
            await this.mutations.logContact({ orderId, channel: 'phone', result: 'no_answer' }, agentId);
        }
        else if (!alreadyAnswered) {
            await this.mutations.logContact({ orderId, channel: 'phone', result: 'answered' }, agentId);
        }
        if (input.outcome === 'cancelled') {
            await this.mutations.transition(orderId, 'cancelled', agentId, input.cancelReasonId ?? null);
        }
        const after = await this.db.order.findUnique({ where: { id: orderId }, select: { status: true } });
        return { orderId: created.id, status: after?.status ?? 'pending' };
    }
    async assertPlace(countryId, cityId, areaId) {
        if (!cityId) {
            if (areaId)
                throw app_exception_1.AppException.validation('Pick a city before picking an area');
            return;
        }
        const city = await this.db.city.findFirst({
            where: { id: cityId, deletedAt: null },
            select: { id: true, countryId: true },
        });
        if (!city)
            throw app_exception_1.AppException.validation('That city does not exist');
        if (city.countryId !== countryId) {
            throw app_exception_1.AppException.validation('That city is not in the selected country');
        }
        if (areaId) {
            const area = await this.db.area.findFirst({
                where: { id: areaId, deletedAt: null },
                select: { cityId: true },
            });
            if (!area)
                throw app_exception_1.AppException.validation('That area does not exist');
            if (area.cityId !== city.id)
                throw app_exception_1.AppException.validation('That area is not in the selected city');
        }
    }
    async createClient(input, actorId) {
        const name = input.name.trim();
        if (!name)
            throw app_exception_1.AppException.validation('Client name is required');
        const [known, dial] = await Promise.all([
            this.geo.knownDialCodes(),
            this.geo.dialCodeFor(input.countryId),
        ]);
        let phone;
        try {
            phone = (0, phone_1.normalisePhone)(input.phone, dial, known);
        }
        catch (e) {
            if (e instanceof phone_1.PhoneError)
                throw app_exception_1.AppException.validation(e.message, { field: 'phone' });
            throw e;
        }
        const cityId = input.cityId ? BigInt(input.cityId) : null;
        const areaId = input.areaId ? BigInt(input.areaId) : null;
        await this.assertPlace(input.countryId, cityId, areaId);
        try {
            const row = await this.db.$transaction(async (tx) => {
                const created = await tx.client.create({
                    data: {
                        phoneE164: phone.e164,
                        phoneCode: phone.code,
                        phoneNational: phone.national,
                        name,
                        countryId: input.countryId,
                        cityId,
                        areaId,
                        address: trimmed(input.address),
                        note: trimmed(input.note),
                    },
                    select: { id: true, name: true, phoneCode: true, phoneNational: true, countryId: true },
                });
                await tx.$executeRaw(generated_1.Prisma.sql `INSERT IGNORE INTO client_stats (client_id) VALUES (${created.id})`);
                return created;
            });
            await this.cache.bumpVersion(client_stats_service_1.CLIENTS_NS);
            this.activity.record({
                action: 'client.created',
                entityType: 'client',
                entityId: row.id,
                entityLabel: row.name,
                summary: `Created client ${row.name}`,
                actorId,
            });
            return {
                id: String(row.id),
                name: row.name,
                phoneCode: row.phoneCode,
                phoneNational: row.phoneNational,
                countryId: row.countryId,
            };
        }
        catch (e) {
            if (e instanceof generated_1.Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
                throw app_exception_1.AppException.conflict('A client with this phone number already exists', { field: 'phone' });
            }
            throw e;
        }
    }
    async importChunk(rows, actorId) {
        const chunkStart = Date.now();
        const [countries, known] = await Promise.all([this.geo.dialCodes(), this.geo.knownDialCodes()]);
        const norm = (s) => s.trim().toLowerCase();
        const countryOf = (raw) => {
            const k = norm(raw).replace(/^\+/, '');
            if (!k)
                return null;
            const hit = countries.find((c) => norm(c.nameEn) === k ||
                norm(c.nameAr ?? '') === k ||
                norm(c.code) === k ||
                (c.phoneCode ?? '') === k);
            return hit ? { id: hit.id, dial: hit.phoneCode ?? '' } : null;
        };
        const results = new Map();
        const fail = (row, reason, detail) => {
            results.set(row, { row, status: 'failed', reason, detail, clientId: null });
        };
        const ready = [];
        const seen = new Set();
        for (const r of rows) {
            const name = r.name.trim();
            if (!name) {
                fail(r.row, 'name_required', 'Name is empty');
                continue;
            }
            if (name.length > 120) {
                fail(r.row, 'name_too_long', 'Name is longer than 120 characters');
                continue;
            }
            const country = countryOf(r.country);
            if (!country) {
                fail(r.row, 'country_unknown', `Country "${r.country}" is not one we operate in`);
                continue;
            }
            let phone;
            try {
                phone = (0, phone_1.normalisePhoneImport)(r.phone, country.dial, known);
            }
            catch (e) {
                if (e instanceof phone_1.PhoneError) {
                    fail(r.row, 'phone_invalid', e.message);
                    continue;
                }
                throw e;
            }
            if (seen.has(phone.e164)) {
                results.set(r.row, { row: r.row, status: 'skipped', reason: 'duplicated', detail: 'Same phone appears earlier in the file', clientId: null });
                continue;
            }
            seen.add(phone.e164);
            const address = trimmed(r.address);
            if (address && address.length > 500) {
                fail(r.row, 'address_too_long', 'Address is longer than 500 characters');
                continue;
            }
            const note = trimmed(r.note);
            if (note && note.length > 1000) {
                fail(r.row, 'note_too_long', 'Note is longer than 1000 characters');
                continue;
            }
            ready.push({
                row: r.row, name, e164: phone.e164, code: phone.code, national: phone.national,
                countryId: country.id, cityName: trimmed(r.city), areaName: trimmed(r.area), address, note,
            });
        }
        const existing = ready.length
            ? await this.db.client.findMany({
                where: { phoneE164: { in: ready.map((x) => x.e164) } },
                select: { phoneE164: true, id: true },
            })
            : [];
        const exists = new Map(existing.map((e) => [e.phoneE164, e.id]));
        const fresh = [];
        for (const x of ready) {
            if (exists.has(x.e164)) {
                results.set(x.row, { row: x.row, status: 'skipped', reason: 'duplicated', detail: 'A client with this phone already exists', clientId: String(exists.get(x.e164)) });
            }
            else
                fresh.push(x);
        }
        const cityByCountry = new Map();
        const areaByCity = new Map();
        const place = async (x) => {
            let cityId = null;
            let areaId = null;
            let address = x.address;
            if (x.cityName) {
                if (!cityByCountry.has(x.countryId)) {
                    cityByCountry.set(x.countryId, await this.db.city.findMany({
                        where: { countryId: x.countryId, deletedAt: null },
                        select: { id: true, nameEn: true, nameAr: true },
                    }));
                }
                const k = norm(x.cityName);
                const city = cityByCountry.get(x.countryId).find((c) => norm(c.nameEn) === k || norm(c.nameAr ?? '') === k);
                if (city)
                    cityId = city.id;
                else
                    address = [x.cityName, address].filter(Boolean).join(', ');
            }
            if (x.areaName) {
                let hit;
                if (cityId) {
                    const ck = String(cityId);
                    if (!areaByCity.has(ck)) {
                        areaByCity.set(ck, await this.db.area.findMany({
                            where: { cityId, deletedAt: null },
                            select: { id: true, nameEn: true, nameAr: true },
                        }));
                    }
                    const k = norm(x.areaName);
                    hit = areaByCity.get(ck).find((a) => norm(a.nameEn) === k || norm(a.nameAr ?? '') === k);
                }
                if (hit)
                    areaId = hit.id;
                else
                    address = [x.areaName, address].filter(Boolean).join(', ');
            }
            return { cityId, areaId, address: address ? address.slice(0, 500) : null };
        };
        const data = [];
        for (const x of fresh) {
            const p = await place(x);
            data.push({
                phoneE164: x.e164,
                phoneCode: x.code,
                phoneNational: x.national,
                name: x.name,
                countryId: x.countryId,
                cityId: p.cityId,
                areaId: p.areaId,
                address: p.address,
                note: x.note,
            });
        }
        if (data.length) {
            let allCreated = false;
            const ids = await this.db.$transaction(async (tx) => {
                const res = await tx.client.createMany({ data, skipDuplicates: true });
                allCreated = res.count === data.length;
                const made = await tx.client.findMany({
                    where: { phoneE164: { in: data.map((d) => d.phoneE164) } },
                    select: { id: true, phoneE164: true, createdAt: true },
                });
                await tx.$executeRaw(generated_1.Prisma.sql `
          INSERT IGNORE INTO client_stats (client_id)
          SELECT id FROM clients WHERE id IN (${generated_1.Prisma.join(made.map((m) => m.id))})`);
                return made;
            });
            const idByPhone = new Map(ids.map((m) => [m.phoneE164, m.id]));
            const startedAt = chunkStart - 2_000;
            const recent = new Set(ids.filter((m) => allCreated || m.createdAt.getTime() >= startedAt).map((m) => m.phoneE164));
            for (const x of fresh) {
                const id = idByPhone.get(x.e164);
                results.set(x.row, recent.has(x.e164)
                    ? { row: x.row, status: 'created', reason: null, detail: null, clientId: id ? String(id) : null }
                    : { row: x.row, status: 'skipped', reason: 'duplicated', detail: 'A client with this phone already exists', clientId: id ? String(id) : null });
            }
            await this.cache.bumpVersion(client_stats_service_1.CLIENTS_NS);
        }
        const out = rows.map((r) => results.get(r.row) ?? { row: r.row, status: 'failed', reason: 'unknown', detail: 'Row was not processed', clientId: null });
        const created = out.filter((r) => r.status === 'created').length;
        if (created > 0) {
            this.activity.record({
                action: 'client.created',
                entityType: 'client',
                entityId: 0n,
                entityLabel: 'import',
                summary: `Imported ${created} client(s)`,
                actorId,
            });
        }
        return {
            created,
            skipped: out.filter((r) => r.status === 'skipped').length,
            failed: out.filter((r) => r.status === 'failed').length,
            rows: out,
        };
    }
};
exports.ClientsService = ClientsService;
exports.ClientsService = ClientsService = ClientsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [catalog_prisma_service_1.CatalogPrismaService,
        cache_service_1.CacheService,
        client_stats_service_1.ClientStatsService,
        geo_service_1.GeoService,
        activity_service_1.ActivityService,
        order_create_service_1.OrderCreateService,
        order_mutations_service_1.OrderMutationsService,
        orders_service_1.OrdersService])
], ClientsService);
//# sourceMappingURL=clients.service.js.map