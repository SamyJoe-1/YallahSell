/**
 * Clients — the customer list behind /clients (admin and merchant).
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * SCOPE IS DECIDED IN ONE PLACE (`Viewer`)
 * ─────────────────────────────────────────────────────────────────────────────
 *   all = true   (`clients.view`, staff)   reads `client_stats`: every client,
 *                every merchant's orders summed, plus Hidden / Fresh Leads.
 *   all = false  (`clients.viewOwn`, a merchant) reads `client_merchant_stats`
 *                WHERE merchant_id = me: only clients who ordered from HIM, and
 *                every number, COD and order is limited to HIS orders. A
 *                merchant never sees another merchant's name, agents or orders.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * CACHE POLICY (CLAUDE.md §5.1)
 * ─────────────────────────────────────────────────────────────────────────────
 *   key      clients:{page|counts}:{ver:clients}:{scope}:{args-hash}
 *   TTL      30s. Combinatorial (one key per tab × search × page) and the
 *            numbers move with every order write, so the TTL only bounds an
 *            unbounded keyspace; freshness is the `clients` version bump that
 *            ClientStatsService performs whenever a client's numbers move.
 *   writes   hide / unhide / create / import bump `clients` themselves.
 *   popups   merchants / agents / orders are NOT cached: opened one client at a
 *            time, indexed by client_id, and must be exact.
 */

import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { AppException } from '../common/errors/app.exception';
import { absoluteMediaUrl } from '../common/public-urls';
import { paginate, resolveDateWindow } from '../admin/admin.util';
import type { DatePreset } from '../admin/admin.args';
import { GeoService } from '../geo/geo.service';
import { ActivityService } from '../activity/activity.service';
import { OrderCreateService } from '../orders/order-create.service';
import { OrderMutationsService } from '../orders/order-mutations.service';
import { OrdersService } from '../orders/orders.service';
import { normalisePhone, normalisePhoneImport, PhoneError } from '../orders/phone';
import {
  CLIENTS_NS,
  ClientStatsService,
  ORDER_AGG,
  ORDER_AGG_LOCAL,
  ORDER_AGG_WHERE,
  type AggRow,
} from './client-stats.service';
import {
  ClientListArgs,
  ClientOrderDefaultsModel,
  ClientOrderModel,
  ClientPageModel,
  ClientPartnerModel,
  ClientProfileModel,
  ClientRowModel,
  ClientTab,
  ClientTabCountsModel,
  CreateClientInput,
  CreateClientOrderInput,
  ImportClientRowInput,
  ImportClientRowResultModel,
  ImportClientsResultModel,
  ClientOrderCreatedModel,
} from './clients.models';
import { finishedAtOf } from './order-finished';

export interface Viewer {
  id: bigint;
  /** `clients.view` (staff, global) vs `clients.viewOwn` (merchant, own orders). */
  all: boolean;
  /**
   * `clients.viewGroups` (an agent): global numbers, but ONLY the clients of the
   * groups assigned to him. Never true together with `all`.
   */
  agent?: boolean;
}

/** The multi-choice filters of the Clients table (all optional, ids already validated by the args DTO). */
export interface ClientFilters {
  statuses?: string[];
  merchantIds?: string[];
  productIds?: string[];
  groupIds?: string[];
  /** Client creation window, half-open [dateGte, dateLt). */
  dateGte?: Date;
  dateLt?: Date;
}

/** The Date filter's preset / bounds -> the window fields of ClientFilters. */
export function dateFilters(preset: DatePreset, from?: string, to?: string): Pick<ClientFilters, 'dateGte' | 'dateLt'> {
  const w = resolveDateWindow(preset, from, to);
  return { dateGte: w.gte, dateLt: w.lt };
}

const LIST_TTL = 30;
/** How many of a client's orders the View pop-up lists (newest first). */
const VIEW_ORDERS_LIMIT = 50;

/** Escape `%`, `_` and `\` so user text can never widen a LIKE. */
function likeEscape(s: string): string {
  return s.replace(/[\\%_]/g, (m) => `\\${m}`);
}

const two = (v: Prisma.Decimal | number | string | null | undefined): string =>
  new Prisma.Decimal(v == null ? 0 : v.toString()).toFixed(2);

const trimmed = (v: string | null | undefined): string | null => {
  const s = (v ?? '').trim();
  return s === '' ? null : s;
};

interface RawRow {
  id: bigint;
  name: string;
  phone_code: string;
  phone_national: string;
  country_id: number | null;
  created_at: Date;
  hidden: number | boolean;
  total: number;
  confirmed: number;
  cancelled: number;
  delivered: number;
  returned: number;
  active: number;
  cod_usd: Prisma.Decimal;
  sales_usd: Prisma.Decimal;
  cod_local: Prisma.Decimal;
  sales_local: Prisma.Decimal;
  currency_code: string | null;
  last_order_id: bigint | null;
}

@Injectable()
export class ClientsService {
  private readonly logger = new Logger(ClientsService.name);

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly stats: ClientStatsService,
    private readonly geo: GeoService,
    private readonly activity: ActivityService,
    private readonly orderCreate: OrderCreateService,
    private readonly mutations: OrderMutationsService,
    private readonly orders: OrdersService,
  ) {}

  // ───────────────────────────────────────────────────────────────────────────
  // Lists
  // ───────────────────────────────────────────────────────────────────────────

  private static assertTab(v: Viewer, tab: ClientTab): void {
    if (!v.all && tab === ClientTab.hidden) throw AppException.forbidden();
    if (!v.all && !v.agent && tab === ClientTab.fresh) throw AppException.forbidden();
  }

  /** FROM + WHERE for one viewer / tab / search. Shared by rows and counts. */
  private static source(v: Viewer, tab: ClientTab, search?: string, f: ClientFilters = {}): Prisma.Sql {
    const where: Prisma.Sql[] = [Prisma.sql`c.deleted_at IS NULL`];
    if (v.all || v.agent) {
      if (v.agent) {
        // An agent's whole scope: clients in a group assigned to him, OR clients with
        // an order assigned to him (grouped or not). Read-only reach: hide / delete
        // stay staff permissions.
        where.push(
          Prisma.sql`(EXISTS (SELECT 1 FROM client_group_members gm
                                JOIN client_group_agents ga ON ga.group_id = gm.group_id
                               WHERE gm.client_id = s.client_id AND ga.agent_id = ${v.id})
                     OR EXISTS (SELECT 1 FROM orders o
                                 WHERE o.client_id = s.client_id AND o.agent_id = ${v.id}
                                   AND o.deleted_at IS NULL))`,
        );
      }
      if (tab === ClientTab.hidden) where.push(Prisma.sql`s.is_hidden = 1`);
      else where.push(Prisma.sql`s.is_hidden = 0`);
      if (tab === ClientTab.active) where.push(Prisma.sql`s.has_active = 1`);
      if (tab === ClientTab.junk) where.push(Prisma.sql`s.is_junk = 1`);
      if (tab === ClientTab.fresh) where.push(Prisma.sql`s.total = 0`);
    } else {
      where.push(Prisma.sql`s.merchant_id = ${v.id}`);
      if (tab === ClientTab.active) where.push(Prisma.sql`s.has_active = 1`);
      if (tab === ClientTab.junk) where.push(Prisma.sql`s.is_junk = 1`);
    }

    const q = (search ?? '').trim();
    if (q) {
      const digits = q.replace(/\D/g, '');
      // Several parts at once: client id, name, phone, e-mail, address, and the
      // client's order (id / reference). Each branch is one OR leg.
      const orderScope = !v.all && !v.agent ? Prisma.sql` AND o.merchant_id = ${v.id}` : Prisma.empty;
      if (digits.length >= 3 && /^[\d\s+()\-]+$/.test(q)) {
        const nat = digits.replace(/^0+/, '');
        const legs: Prisma.Sql[] = [
          Prisma.sql`c.phone_e164 LIKE ${`${digits}%`}`,
          Prisma.sql`c.phone_national LIKE ${`${nat || digits}%`}`,
        ];
        if (digits.length <= 12) legs.push(Prisma.sql`c.id = ${BigInt(digits)}`);
        if (digits.length <= 15) {
          legs.push(
            Prisma.sql`EXISTS (SELECT 1 FROM orders o WHERE o.id = ${BigInt(digits)} AND o.client_id = c.id${orderScope})`,
          );
        }
        where.push(Prisma.sql`(${Prisma.join(legs, ' OR ')})`);
      } else if (/^\d{1,2}$/.test(q)) {
        where.push(Prisma.sql`c.id = ${BigInt(q)}`);
      } else {
        const like = `%${likeEscape(q)}%`;
        where.push(
          Prisma.sql`(c.name LIKE ${like} OR c.email LIKE ${like} OR c.address LIKE ${like}
                    OR c.national_address LIKE ${like}
                    OR c.id IN (SELECT o.client_id FROM orders o WHERE o.reference = ${q}${orderScope}))`,
        );
      }
    }

    if (f.dateGte) where.push(Prisma.sql`c.created_at >= ${f.dateGte}`);
    if (f.dateLt) where.push(Prisma.sql`c.created_at < ${f.dateLt}`);

    // Order-based filters: ONE live order of the client must satisfy all that are set.
    const toIds = (a?: string[]): bigint[] => (a ?? []).filter((x) => /^\d+$/.test(x)).map((x) => BigInt(x));
    const orderLegs: Prisma.Sql[] = [];
    const statuses = f.statuses ?? [];
    if (statuses.length) orderLegs.push(Prisma.sql`o.status IN (${Prisma.join(statuses)})`);
    const staffLike = v.all || !!v.agent;
    const merchants = staffLike ? toIds(f.merchantIds) : [];
    // A merchant only ever sees his own orders; the merchant filter is staff / agent only.
    if (!staffLike) orderLegs.push(Prisma.sql`o.merchant_id = ${v.id}`);
    else if (merchants.length) orderLegs.push(Prisma.sql`o.merchant_id IN (${Prisma.join(merchants)})`);
    const products = toIds(f.productIds);
    if (products.length) {
      orderLegs.push(
        Prisma.sql`EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.id AND i.product_id IN (${Prisma.join(products)}))`,
      );
    }
    if (statuses.length || products.length || merchants.length) {
      where.push(
        Prisma.sql`EXISTS (SELECT 1 FROM orders o WHERE o.client_id = s.client_id AND o.deleted_at IS NULL
                           AND o.status <> 'duplicated' AND ${Prisma.join(orderLegs, ' AND ')})`,
      );
    }
    const groups = staffLike ? toIds(f.groupIds) : [];
    if (groups.length) {
      where.push(
        Prisma.sql`EXISTS (SELECT 1 FROM client_group_members fg WHERE fg.client_id = s.client_id AND fg.group_id IN (${Prisma.join(groups)}))`,
      );
    }

    const table = v.all || v.agent ? Prisma.sql`client_stats s` : Prisma.sql`client_merchant_stats s`;
    return Prisma.sql`FROM ${table} JOIN clients c ON c.id = s.client_id WHERE ${Prisma.join(where, ' AND ')}`;
  }

  private async scopeKey(v: Viewer, kind: string, extra: string): Promise<string> {
    const ver = await this.cache.version(CLIENTS_NS);
    const scope = v.all ? 'all' : v.agent ? `a${v.id}` : `m${v.id}`;
    return `clients:${kind}:${ver}:${scope}:${createHash('sha1').update(extra).digest('hex').slice(0, 20)}`;
  }

  async list(v: Viewer, args: ClientListArgs): Promise<ClientPageModel> {
    ClientsService.assertTab(v, args.tab);
    const indexing = !(await this.stats.isReady());
    const filters: ClientFilters = {
      statuses: args.statuses,
      merchantIds: args.merchantIds,
      productIds: args.productIds,
      groupIds: args.groupIds,
      ...dateFilters(args.datePreset, args.dateFrom, args.dateTo),
    };
    const from = ClientsService.source(v, args.tab, args.search, filters);

    const key = await this.scopeKey(
      v,
      'page',
      JSON.stringify([args.tab, args.search ?? '', args.page, args.perPage, args.sort ?? '', args.dir, filters]),
    );
    const doc = await this.cache.getOrLoad(key, LIST_TTL, async () => {
      const [{ n }] = await this.db.$queryRaw<Array<{ n: bigint }>>(
        Prisma.sql`SELECT COUNT(*) AS n ${from}`,
      );
      const total = Number(n);
      const { skip, take, info } = paginate({ page: args.page, perPage: args.perPage }, total);

      const dir = args.dir === 'asc' ? Prisma.sql`ASC` : Prisma.sql`DESC`;
      const sort =
        args.sort ??
        (args.tab === ClientTab.fresh ? 'id' : args.tab === ClientTab.junk ? 'lastOrder' : 'cod');
      const COUNTERS = {
        cod: Prisma.sql`s.cod_usd`,
        cancelled: Prisma.sql`s.cancelled`,
        confirmed: Prisma.sql`s.confirmed`,
        delivered: Prisma.sql`s.delivered`,
        returned: Prisma.sql`s.returned`,
      } as const;
      // Every key is a fixed fragment from this table — the client never supplies SQL.
      const order =
        sort === 'id'
          ? Prisma.sql`s.client_id ${dir}`
          : sort in COUNTERS
            ? Prisma.sql`${COUNTERS[sort as keyof typeof COUNTERS]} ${dir}, s.client_id ${dir}`
            : Prisma.sql`s.last_order_at ${dir}, s.client_id ${dir}`;
      const hiddenCol = v.all ? Prisma.sql`s.is_hidden` : Prisma.sql`0`;
      const rows = await this.db.$queryRaw<RawRow[]>(Prisma.sql`
        SELECT c.id, c.name, c.phone_code, c.phone_national, c.country_id, c.created_at,
               ${hiddenCol} AS hidden,
               s.total, s.confirmed, s.cancelled, s.delivered, s.returned, s.active,
               s.cod_usd, s.sales_usd, s.cod_local, s.sales_local, s.currency_code,
               s.last_order_id
          ${from}
         ORDER BY ${order}
         LIMIT ${take} OFFSET ${skip}`);

      // Fresh Leads only: the count of ARCHIVED (soft-deleted) orders. One grouped
      // read on idx_orders_client over the page's ≤100 ids.
      const allOrders = new Map<string, number>();
      if (args.tab === ClientTab.fresh && rows.length) {
        const counts = await this.db.$queryRaw<Array<{ client_id: bigint; n: bigint }>>(Prisma.sql`
          SELECT client_id, COUNT(*) AS n FROM orders
           WHERE client_id IN (${Prisma.join(rows.map((r) => r.id))})
             AND deleted_at IS NOT NULL
           GROUP BY client_id`);
        for (const c of counts) allOrders.set(String(c.client_id), Number(c.n));
      }

      const symbols = await this.currencySymbols(rows.map((r) => r.currency_code));
      const groupsBy = await this.groupsOf(v, rows.map((r) => r.id));
      const lastIds = rows.map((r) => r.last_order_id).filter((x): x is bigint => x != null);
      const last = await this.lastOrders(lastIds);
      const mapped: ClientRowModel[] = rows.map((r) => ({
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
        allOrders: args.tab === ClientTab.fresh ? (allOrders.get(String(r.id)) ?? 0) : null,
        groups: groupsBy.get(String(r.id)) ?? [],
      }));
      return { rows: mapped, pageInfo: info };
    });

    return { rows: doc.rows, pageInfo: doc.pageInfo, indexing };
  }

  /** The groups the Group filter can pick: every group for staff, only his own for an agent. */
  async groupOptions(v: Viewer): Promise<Array<{ id: number; name: string }>> {
    if (!v.all && !v.agent) return [];
    const key = await this.scopeKey(v, 'groupopts', '');
    return this.cache.getOrLoad(key, LIST_TTL, async () => {
      const rows = await this.db.$queryRaw<Array<{ id: number | bigint; name: string }>>(Prisma.sql`
        SELECT g.id, g.name FROM client_groups g
        ${v.agent ? Prisma.sql`JOIN client_group_agents ga ON ga.group_id = g.id AND ga.agent_id = ${v.id}` : Prisma.empty}
        ORDER BY g.name LIMIT 500`);
      return rows.map((r) => ({ id: Number(r.id), name: r.name }));
    });
  }

  async tabCounts(v: Viewer): Promise<ClientTabCountsModel> {
    const key = await this.scopeKey(v, 'counts', '');
    return this.cache.getOrLoad(key, LIST_TTL, async () => {
      const count = async (tab: ClientTab): Promise<number> => {
        const [{ n }] = await this.db.$queryRaw<Array<{ n: bigint }>>(
          Prisma.sql`SELECT COUNT(*) AS n ${ClientsService.source(v, tab)}`,
        );
        return Number(n);
      };
      if (v.agent) {
        const [all, active, junk, fresh] = await Promise.all([
          count(ClientTab.all),
          count(ClientTab.active),
          count(ClientTab.junk),
          count(ClientTab.fresh),
        ]);
        return { all, active, junk, hidden: 0, fresh };
      }
      if (!v.all) {
        const [all, active, junk] = await Promise.all([
          count(ClientTab.all),
          count(ClientTab.active),
          count(ClientTab.junk),
        ]);
        return { all, active, junk, hidden: 0, fresh: 0 };
      }
      const [all, active, junk, hidden, fresh] = await Promise.all([
        count(ClientTab.all),
        count(ClientTab.active),
        count(ClientTab.junk),
        count(ClientTab.hidden),
        count(ClientTab.fresh),
      ]);
      return { all, active, junk, hidden, fresh };
    });
  }

  /**
   * The groups of a page of clients — ONE query on idx_cgm_client over ≤100 ids.
   * Staff see every group; an agent only the groups assigned to him; a merchant none.
   */
  private async groupsOf(
    v: Viewer,
    ids: bigint[],
  ): Promise<Map<string, Array<{ id: number; name: string }>>> {
    const out = new Map<string, Array<{ id: number; name: string }>>();
    if (ids.length === 0 || (!v.all && !v.agent)) return out;
    const rows = await this.db.$queryRaw<Array<{ client_id: bigint; id: number | bigint; name: string }>>(Prisma.sql`
      SELECT gm.client_id, g.id, g.name
        FROM client_group_members gm
        JOIN client_groups g ON g.id = gm.group_id
        ${v.agent ? Prisma.sql`JOIN client_group_agents ga ON ga.group_id = g.id AND ga.agent_id = ${v.id}` : Prisma.empty}
       WHERE gm.client_id IN (${Prisma.join(ids)})
       ORDER BY g.name`);
    for (const r of rows) {
      const k = String(r.client_id);
      out.set(k, [...(out.get(k) ?? []), { id: Number(r.id), name: r.name }]);
    }
    return out;
  }

  /**
   * One chunk of the clients export — the SAME scope, tab and search as the screen
   * (`source`), optionally narrowed to ticked rows. Default order matches the table's
   * (COD, biggest first). Not cached: an export is a one-off read.
   */
  async exportPage(
    v: Viewer,
    args: { tab: ClientTab; search?: string; ids?: bigint[]; filters?: ClientFilters },
    page: number,
    perPage: number,
  ): Promise<{ total: number; rows: Array<Record<string, unknown>> }> {
    ClientsService.assertTab(v, args.tab);
    const base = ClientsService.source(v, args.tab, args.search, args.filters);
    const from = args.ids?.length
      ? Prisma.sql`${base} AND c.id IN (${Prisma.join(args.ids)})`
      : base;
    const [{ n }] = await this.db.$queryRaw<Array<{ n: bigint }>>(Prisma.sql`SELECT COUNT(*) AS n ${from}`);
    const rows = await this.db.$queryRaw<RawRow[]>(Prisma.sql`
      SELECT c.id, c.name, c.phone_code, c.phone_national, c.country_id, c.created_at,
             0 AS hidden, s.total, s.confirmed, s.cancelled, s.delivered, s.returned, s.active,
             s.cod_usd, s.sales_usd, s.cod_local, s.sales_local, s.currency_code, s.last_order_id
        ${from}
       ORDER BY s.cod_usd DESC, s.client_id DESC
       LIMIT ${perPage} OFFSET ${(page - 1) * perPage}`);

    const [groupsBy, last, countries] = await Promise.all([
      this.groupsOf(v, rows.map((r) => r.id)),
      this.lastOrders(rows.map((r) => r.last_order_id).filter((x): x is bigint => x != null)),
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

  /** ISO code -> display symbol (the country's own, else the code). One small query. */
  private async currencySymbols(
    codes: Array<string | null | undefined>,
  ): Promise<Map<string, string>> {
    const uniq = [...new Set(codes.filter((c): c is string => !!c))];
    const out = new Map<string, string>();
    if (uniq.length === 0) return out;
    const rows = await this.db.country.findMany({
      where: { currencyCode: { in: uniq } },
      select: { currencyCode: true, currencySymbol: true },
    });
    for (const r of rows) {
      if (r.currencySymbol && !out.has(r.currencyCode)) out.set(r.currencyCode, r.currencySymbol);
    }
    return out;
  }

  /** The latest-order widget data for a page of clients, ONE bounded query. */
  private async lastOrders(
    ids: bigint[],
  ): Promise<Map<string, NonNullable<ClientRowModel['lastOrder']>>> {
    const out = new Map<string, NonNullable<ClientRowModel['lastOrder']>>();
    if (ids.length === 0) return out;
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
        finishedAt: finishedAtOf(o),
      });
    }
    return out;
  }

  /** `${prefix}${id}${suffix}` — the same label /orders shows. */
  private async idLabels(
    rows: Array<{ id: bigint; feeProfileId: number | null; dropProfileId: number | null }>,
  ): Promise<Map<string, string>> {
    const pids = [
      ...new Set(
        rows
          .map((r) => r.feeProfileId ?? r.dropProfileId)
          .filter((x): x is number => x != null),
      ),
    ];
    const profiles = pids.length
      ? await this.db.profileFee.findMany({
          where: { id: { in: pids } },
          select: { id: true, idPrefix: true, idSuffix: true },
        })
      : [];
    const byId = new Map(profiles.map((p) => [p.id, p]));
    return new Map(
      rows.map((r) => {
        const p = byId.get((r.feeProfileId ?? r.dropProfileId) as number);
        return [String(r.id), `${p?.idPrefix ?? ''}${r.id}${p?.idSuffix ?? ''}`] as const;
      }),
    );
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Pop-ups
  // ───────────────────────────────────────────────────────────────────────────

  async profile(v: Viewer, clientId: bigint): Promise<ClientProfileModel> {
    await this.assertVisible(v, clientId);
    const c = await this.db.client.findFirst({
      where: { id: clientId, deletedAt: null },
      select: { id: true, name: true, phoneCode: true, phoneNational: true, countryId: true },
    });
    if (!c) throw AppException.notFound('Client not found');
    return {
      id: String(c.id),
      name: c.name,
      phoneCode: c.phoneCode,
      phoneNational: c.phoneNational,
      countryId: c.countryId,
    };
  }

  /** Throws NotFound unless the client is inside the viewer's scope. */
  private async assertVisible(v: Viewer, clientId: bigint): Promise<void> {
    if (v.all) return;
    if (v.agent) {
      const mine = await this.db.$queryRaw<Array<{ n: number }>>(
        Prisma.sql`SELECT 1 AS n FROM client_group_members gm
                     JOIN client_group_agents ga ON ga.group_id = gm.group_id
                    WHERE gm.client_id = ${clientId} AND ga.agent_id = ${v.id} LIMIT 1`,
      );
      if (mine.length > 0) return;
      const assigned = await this.db.$queryRaw<Array<{ n: number }>>(
        Prisma.sql`SELECT 1 AS n FROM orders
                    WHERE client_id = ${clientId} AND agent_id = ${v.id} AND deleted_at IS NULL LIMIT 1`,
      );
      if (assigned.length === 0) throw AppException.notFound('Client not found');
      return;
    }
    const hit = await this.db.$queryRaw<Array<{ n: number }>>(
      Prisma.sql`SELECT 1 AS n FROM client_merchant_stats
                  WHERE merchant_id = ${v.id} AND client_id = ${clientId} LIMIT 1`,
    );
    if (hit.length === 0) throw AppException.notFound('Client not found');
  }

  private async people(
    ids: bigint[],
  ): Promise<Map<string, { name: string; username: string | null; avatar: string | null }>> {
    const out = new Map<string, { name: string; username: string | null; avatar: string | null }>();
    if (ids.length === 0) return out;
    const users = await this.db.users.findMany({
      where: { id: { in: ids } },
      select: { id: true, first_name: true, last_name: true, username: true, avatar: true },
    });
    for (const u of users) {
      out.set(String(u.id), {
        name: `${u.first_name} ${u.last_name}`.trim() || u.username,
        username: u.username,
        avatar: absoluteMediaUrl(u.avatar) ?? null,
      });
    }
    return out;
  }

  private partner(
    id: bigint,
    who: { name: string; username: string | null; avatar: string | null } | undefined,
    n: {
      total: unknown;
      confirmed: unknown;
      cancelled: unknown;
      delivered: unknown;
      returned: unknown;
      active: unknown;
      cod_usd: unknown;
      sales_usd: unknown;
      cod_local: unknown;
      sales_local: unknown;
      currency_code: unknown;
    },
    symbols: Map<string, string>,
  ): ClientPartnerModel {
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
      codUsd: two(n.cod_usd as Prisma.Decimal | number | null),
      salesUsd: two(n.sales_usd as Prisma.Decimal | number | null),
      codLocal: two(n.cod_local as Prisma.Decimal | number | null),
      salesLocal: two(n.sales_local as Prisma.Decimal | number | null),
      currencySymbol: cur ? (symbols.get(cur) ?? cur) : '',
    };
  }

  /** Staff only (a merchant must never learn who ELSE this customer ordered from). */
  async merchantsOf(v: Viewer, clientId: bigint): Promise<ClientPartnerModel[]> {
    if (!v.all) throw AppException.forbidden();
    const rows = await this.db.$queryRaw<
      Array<{
        merchant_id: bigint;
        total: number;
        confirmed: number;
        cancelled: number;
        delivered: number;
        returned: number;
        active: number;
        cod_usd: Prisma.Decimal;
        sales_usd: Prisma.Decimal;
        cod_local: Prisma.Decimal;
        sales_local: Prisma.Decimal;
        currency_code: string | null;
      }>
    >(Prisma.sql`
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

  /** Staff only. Aggregated live from the client's orders (indexed by client_id). */
  async agentsOf(v: Viewer, clientId: bigint): Promise<ClientPartnerModel[]> {
    if (!v.all) throw AppException.forbidden();
    const rows = await this.db.$queryRaw<Array<AggRow & { agent_id: bigint }>>(Prisma.sql`
      SELECT o.agent_id, ${ORDER_AGG}, ${ORDER_AGG_LOCAL}
        FROM orders o
        JOIN (SELECT o2.agent_id, MAX(o2.id) AS mid
                FROM orders o2
               WHERE o2.client_id = ${clientId} AND o2.agent_id IS NOT NULL
                 AND o2.deleted_at IS NULL AND o2.status <> 'duplicated'
               GROUP BY o2.agent_id) m ON m.agent_id = o.agent_id
        JOIN orders lo ON lo.id = m.mid
       WHERE o.client_id = ${clientId} AND o.agent_id IS NOT NULL AND ${ORDER_AGG_WHERE}
       GROUP BY o.agent_id, lo.currency_code, lo.exchange_rate
       ORDER BY total DESC, o.agent_id
       LIMIT 200`);
    const [who, symbols] = await Promise.all([
      this.people(rows.map((r) => r.agent_id)),
      this.currencySymbols(rows.map((r) => r.currency_code)),
    ]);
    return rows.map((r) => this.partner(r.agent_id, who.get(String(r.agent_id)), r, symbols));
  }

  /** The View pop-up: the client's orders with their product lines, newest first. */
  async ordersOf(v: Viewer, clientId: bigint): Promise<ClientOrderModel[]> {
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
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const [items, labels, symbols] = await Promise.all([
      this.db.orderItem.findMany({
        where: { orderId: { in: ids } },
        orderBy: [{ orderId: 'desc' }, { id: 'asc' }],
        select: {
          orderId: true,
          kind: true,
          qty: true,
          // No `deletedAt` filter on purpose: an order is immutable history, an
          // archived product must not blank its name on a sold line.
          sku: { select: { products: { select: { titleEn: true, titleAr: true } } } },
        },
      }),
      this.idLabels(rows),
      this.db.country.findMany({
        where: { currencyCode: { in: [...new Set(rows.map((r) => r.currencyCode))] } },
        select: { currencyCode: true, currencySymbol: true },
      }),
    ]);
    const sym = new Map<string, string>();
    for (const s of symbols) if (s.currencySymbol && !sym.has(s.currencyCode)) sym.set(s.currencyCode, s.currencySymbol);
    const byOrder = new Map<string, ClientOrderModel['lines']>();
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
      finishedAt: finishedAtOf(o),
      payable: two(o.finalTotal ?? o.grandTotal),
      currencySymbol: sym.get(o.currencyCode) ?? o.currencyCode,
      lines: byOrder.get(String(o.id)) ?? [],
    }));
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Hide / unhide
  // ───────────────────────────────────────────────────────────────────────────

  async setHidden(clientIds: bigint[], hidden: boolean, actorId: bigint): Promise<number> {
    if (clientIds.length === 0) return 0;
    const ids = [...new Set(clientIds)].slice(0, 500);
    const affected = await this.db.$transaction(async (tx) => {
      // The row is guaranteed first so the UPDATE below is a row write, never a miss.
      await tx.$executeRaw(Prisma.sql`
        INSERT IGNORE INTO client_stats (client_id)
        SELECT id FROM clients WHERE id IN (${Prisma.join(ids)}) AND deleted_at IS NULL`);
      return tx.$executeRaw(Prisma.sql`
        UPDATE client_stats
           SET is_hidden = ${hidden ? 1 : 0},
               hidden_at = ${hidden ? new Date() : null},
               hidden_by = ${hidden ? actorId : null}
         WHERE client_id IN (${Prisma.join(ids)}) AND is_hidden <> ${hidden ? 1 : 0}`);
    });
    if (affected > 0) {
      await this.cache.bumpVersion(CLIENTS_NS);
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

  // ───────────────────────────────────────────────────────────────────────────
  // Delete (Fresh Leads only)
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Soft-delete a client that has NO live order. ONE conditional UPDATE, so an
   * order attached a millisecond earlier makes it a no-op instead of orphaning that
   * order under a deleted client. The phone stays reserved (unique index), so a
   * re-import reports it as duplicated rather than silently resurrecting it.
   */
  async deleteClient(clientId: bigint, actorId: bigint): Promise<void> {
    const affected = await this.db.$executeRaw(Prisma.sql`
      UPDATE clients c
         SET c.deleted_at = NOW(), c.deleted_by = ${actorId}
       WHERE c.id = ${clientId} AND c.deleted_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM orders o
                          WHERE o.client_id = c.id AND o.deleted_at IS NULL)`);
    if (affected === 0) {
      throw AppException.conflict(
        'This client cannot be deleted — it does not exist or it still has orders',
      );
    }
    await this.cache.bumpVersion(CLIENTS_NS);
    this.activity.record({
      action: 'client.archived',
      entityType: "client",
      entityId: clientId,
      entityLabel: String(clientId),
      summary: "Deleted the client (Fresh Leads)",
      actorId,
    });
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Create Order (from a client row)
  // ───────────────────────────────────────────────────────────────────────────

  /** Defaults for the pop-up: the merchant / type / profile of the latest order. */
  async orderDefaults(v: Viewer, clientId: bigint): Promise<ClientOrderDefaultsModel> {
    if (!v.all && !v.agent) throw AppException.forbidden();
    await this.assertVisible(v, clientId);
    const c = await this.db.client.findFirst({
      where: { id: clientId, deletedAt: null },
      select: { countryId: true },
    });
    if (!c) throw AppException.notFound('Client not found');
    const last = await this.db.order.findFirst({
      where: { clientId, deletedAt: null, status: { not: 'duplicated' } },
      orderBy: { id: 'desc' },
      select: { merchantId: true, type: true, feeProfileId: true, dropProfileId: true, countryId: true },
    });
    if (!last) {
      return { merchantId: null, merchantName: null, type: null, profileId: null, countryId: c.countryId };
    }
    const who = await this.people([last.merchantId]);
    const type = last.type === 'logistic' ? null : (last.type as ClientOrderDefaultsModel['type']);
    return {
      merchantId: String(last.merchantId),
      merchantName: who.get(String(last.merchantId))?.name ?? `#${last.merchantId}`,
      type,
      profileId: type ? (last.feeProfileId ?? last.dropProfileId ?? null) : null,
      countryId: c.countryId ?? last.countryId,
    };
  }

  /**
   * One order from a client row, then the call the agent just made.
   *
   *   processing → answered call           (pending → processing)
   *   no_answer  → no-answer call          (pending → no_answer)
   *   cancelled  → answered call, then cancel with the chosen reason
   *
   * "Confirmed" is deliberately not offered: a new order has no products or
   * price, and the confirm checkpoint refuses price 0 / a missing address. The
   * agent adds the lines on the order page and confirms there.
   */
  async createOrder(
    v: Viewer,
    input: CreateClientOrderInput,
    actorId: bigint,
  ): Promise<ClientOrderCreatedModel> {
    if (!v.all && !v.agent) throw AppException.forbidden();
    const clientId = BigInt(input.clientId);
    await this.assertVisible(v, clientId);
    if (input.outcome === 'cancelled' && !input.cancelReasonId) {
      throw AppException.validation('A cancellation reason is required', { field: 'cancelReasonId' });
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
    if (!c) throw AppException.notFound('Client not found');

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
      throw AppException.validation('This client has no country — edit the client first');
    }

    // Who owns the call: the chosen agent, else the actor. Assignment follows
    // the same "operations agent only" rule as the Assign dialog; an actor who is
    // not assignable (an admin) still logs the call under their own id.
    const agentId = input.agentId ? BigInt(input.agentId) : actorId;
    const assignable = await this.orders.isAssignableAgent(agentId);
    if (!assignable && agentId !== actorId) {
      throw AppException.validation('That user is not an operations agent and cannot own orders.', {
        field: 'agentId',
      });
    }

    const type = input.type;
    const created = await this.orderCreate.create(
      {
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
      },
      actorId,
    );
    const orderId = BigInt(created.id);

    if (assignable) await this.mutations.assign(actorId, [orderId], agentId);

    const before = await this.db.order.findUnique({ where: { id: orderId }, select: { status: true } });
    // An in-house merchant's order is born with its answered call already
    // logged (cold orders) — don't log it twice.
    const alreadyAnswered = before?.status === 'processing';
    if (input.outcome === 'no_answer') {
      await this.mutations.logContact({ orderId, channel: 'phone', result: 'no_answer' }, agentId);
    } else if (!alreadyAnswered) {
      await this.mutations.logContact({ orderId, channel: 'phone', result: 'answered' }, agentId);
    }
    if (input.outcome === 'cancelled') {
      await this.mutations.transition(orderId, 'cancelled', agentId, input.cancelReasonId ?? null);
    }

    const after = await this.db.order.findUnique({ where: { id: orderId }, select: { status: true } });
    return { orderId: created.id, status: after?.status ?? 'pending' };
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Create / import clients
  // ───────────────────────────────────────────────────────────────────────────

  private async assertPlace(
    countryId: number,
    cityId: bigint | null,
    areaId: bigint | null,
  ): Promise<void> {
    if (!cityId) {
      if (areaId) throw AppException.validation('Pick a city before picking an area');
      return;
    }
    const city = await this.db.city.findFirst({
      where: { id: cityId, deletedAt: null },
      select: { id: true, countryId: true },
    });
    if (!city) throw AppException.validation('That city does not exist');
    if (city.countryId !== countryId) {
      throw AppException.validation('That city is not in the selected country');
    }
    if (areaId) {
      const area = await this.db.area.findFirst({
        where: { id: areaId, deletedAt: null },
        select: { cityId: true },
      });
      if (!area) throw AppException.validation('That area does not exist');
      if (area.cityId !== city.id) throw AppException.validation('That area is not in the selected city');
    }
  }

  async createClient(input: CreateClientInput, actorId: bigint): Promise<ClientProfileModel> {
    const name = input.name.trim();
    if (!name) throw AppException.validation('Client name is required');
    const [known, dial] = await Promise.all([
      this.geo.knownDialCodes(),
      this.geo.dialCodeFor(input.countryId),
    ]);
    let phone;
    try {
      phone = normalisePhone(input.phone, dial, known);
    } catch (e) {
      if (e instanceof PhoneError) throw AppException.validation(e.message, { field: 'phone' });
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
        await tx.$executeRaw(
          Prisma.sql`INSERT IGNORE INTO client_stats (client_id) VALUES (${created.id})`,
        );
        return created;
      });
      await this.cache.bumpVersion(CLIENTS_NS);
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
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw AppException.conflict('A client with this phone number already exists', { field: 'phone' });
      }
      throw e;
    }
  }

  /**
   * One chunk (≤ 500 rows) of the client importer. Existing phones — in the
   * database OR earlier in the same file — are SKIPPED as `duplicated`, never
   * updated. Each chunk is its own transaction; partial success is intended.
   */
  async importChunk(rows: ImportClientRowInput[], actorId: bigint): Promise<ImportClientsResultModel> {
    const chunkStart = Date.now();
    const [countries, known] = await Promise.all([this.geo.dialCodes(), this.geo.knownDialCodes()]);
    const norm = (s: string): string => s.trim().toLowerCase();
    const countryOf = (raw: string): { id: number; dial: string } | null => {
      const k = norm(raw).replace(/^\+/, '');
      if (!k) return null;
      const hit = countries.find(
        (c) =>
          norm(c.nameEn) === k ||
          norm(c.nameAr ?? '') === k ||
          norm(c.code) === k ||
          (c.phoneCode ?? '') === k,
      );
      return hit ? { id: hit.id, dial: hit.phoneCode ?? '' } : null;
    };

    const results = new Map<number, ImportClientRowResultModel>();
    const fail = (row: number, reason: string, detail: string): void => {
      results.set(row, { row, status: 'failed', reason, detail, clientId: null });
    };

    interface Ready {
      row: number;
      name: string;
      e164: string;
      code: string;
      national: string;
      countryId: number;
      cityName: string | null;
      areaName: string | null;
      address: string | null;
      note: string | null;
    }
    const ready: Ready[] = [];
    const seen = new Set<string>();
    for (const r of rows) {
      const name = r.name.trim();
      if (!name) { fail(r.row, 'name_required', 'Name is empty'); continue; }
      if (name.length > 120) { fail(r.row, 'name_too_long', 'Name is longer than 120 characters'); continue; }
      const country = countryOf(r.country);
      if (!country) { fail(r.row, 'country_unknown', `Country "${r.country}" is not one we operate in`); continue; }
      let phone;
      try {
        phone = normalisePhoneImport(r.phone, country.dial, known);
      } catch (e) {
        if (e instanceof PhoneError) { fail(r.row, 'phone_invalid', e.message); continue; }
        throw e;
      }
      if (seen.has(phone.e164)) {
        results.set(r.row, { row: r.row, status: 'skipped', reason: 'duplicated', detail: 'Same phone appears earlier in the file', clientId: null });
        continue;
      }
      seen.add(phone.e164);
      const address = trimmed(r.address);
      if (address && address.length > 500) { fail(r.row, 'address_too_long', 'Address is longer than 500 characters'); continue; }
      const note = trimmed(r.note);
      if (note && note.length > 1000) { fail(r.row, 'note_too_long', 'Note is longer than 1000 characters'); continue; }
      ready.push({
        row: r.row, name, e164: phone.e164, code: phone.code, national: phone.national,
        countryId: country.id, cityName: trimmed(r.city), areaName: trimmed(r.area), address, note,
      });
    }

    // Existing phones (soft-deleted rows still own their unique phone → duplicate).
    const existing = ready.length
      ? await this.db.client.findMany({
          where: { phoneE164: { in: ready.map((x) => x.e164) } },
          select: { phoneE164: true, id: true },
        })
      : [];
    const exists = new Map(existing.map((e) => [e.phoneE164, e.id]));
    const fresh: Ready[] = [];
    for (const x of ready) {
      if (exists.has(x.e164)) {
        results.set(x.row, { row: x.row, status: 'skipped', reason: 'duplicated', detail: 'A client with this phone already exists', clientId: String(exists.get(x.e164)) });
      } else fresh.push(x);
    }

    // City / area by name inside the row's country. Unmatched = imported without
    // it (the text is kept in the address line), never a failed row.
    const cityByCountry = new Map<number, Array<{ id: bigint; nameEn: string; nameAr: string | null }>>();
    const areaByCity = new Map<string, Array<{ id: bigint; nameEn: string; nameAr: string | null }>>();
    const place = async (x: Ready): Promise<{ cityId: bigint | null; areaId: bigint | null; address: string | null }> => {
      let cityId: bigint | null = null;
      let areaId: bigint | null = null;
      let address = x.address;
      if (x.cityName) {
        if (!cityByCountry.has(x.countryId)) {
          cityByCountry.set(
            x.countryId,
            await this.db.city.findMany({
              where: { countryId: x.countryId, deletedAt: null },
              select: { id: true, nameEn: true, nameAr: true },
            }),
          );
        }
        const k = norm(x.cityName);
        const city = cityByCountry.get(x.countryId)!.find((c) => norm(c.nameEn) === k || norm(c.nameAr ?? '') === k);
        if (city) cityId = city.id;
        else address = [x.cityName, address].filter(Boolean).join(', ');
      }
      if (x.areaName) {
        let hit: { id: bigint } | undefined;
        if (cityId) {
          const ck = String(cityId);
          if (!areaByCity.has(ck)) {
            areaByCity.set(
              ck,
              await this.db.area.findMany({
                where: { cityId, deletedAt: null },
                select: { id: true, nameEn: true, nameAr: true },
              }),
            );
          }
          const k = norm(x.areaName);
          hit = areaByCity.get(ck)!.find((a) => norm(a.nameEn) === k || norm(a.nameAr ?? '') === k);
        }
        if (hit) areaId = hit.id;
        else address = [x.areaName, address].filter(Boolean).join(', ');
      }
      return { cityId, areaId, address: address ? address.slice(0, 500) : null };
    };

    const data: Prisma.ClientCreateManyInput[] = [];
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
        // skipDuplicates: a concurrent importer that wins a phone must not abort
        // the whole chunk; the loser's row is reported `duplicated` below.
        const res = await tx.client.createMany({ data, skipDuplicates: true });
        allCreated = res.count === data.length;
        const made = await tx.client.findMany({
          where: { phoneE164: { in: data.map((d) => d.phoneE164) } },
          select: { id: true, phoneE164: true, createdAt: true },
        });
        await tx.$executeRaw(Prisma.sql`
          INSERT IGNORE INTO client_stats (client_id)
          SELECT id FROM clients WHERE id IN (${Prisma.join(made.map((m) => m.id))})`);
        return made;
      });
      const idByPhone = new Map(ids.map((m) => [m.phoneE164, m.id]));
      // Exact when every insert landed; only a lost race (another importer took
      // a phone between our check and insert) needs the timestamp fallback.
      const startedAt = chunkStart - 2_000;
      const recent = new Set(
        ids.filter((m) => allCreated || m.createdAt.getTime() >= startedAt).map((m) => m.phoneE164),
      );
      for (const x of fresh) {
        const id = idByPhone.get(x.e164);
        results.set(x.row, recent.has(x.e164)
          ? { row: x.row, status: 'created', reason: null, detail: null, clientId: id ? String(id) : null }
          : { row: x.row, status: 'skipped', reason: 'duplicated', detail: 'A client with this phone already exists', clientId: id ? String(id) : null });
      }
      await this.cache.bumpVersion(CLIENTS_NS);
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
}
