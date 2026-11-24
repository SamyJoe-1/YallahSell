/**
 * Client groups — named sets of clients, assignable to agents.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHAT A GROUP DOES
 * ─────────────────────────────────────────────────────────────────────────────
 *   • staff file clients into groups (a client may be in several);
 *   • the Groups page shows each group's clients count and their summed numbers;
 *   • a group can be ASSIGNED to agents — an agent who opens Clients then sees only
 *     the clients of the groups assigned to him (ClientsService, Viewer.agent).
 *
 * DELETING A GROUP unsets it everywhere: its member rows and its agent assignments
 * go in the same transaction as the group itself. Clients are never touched.
 *
 * CACHE POLICY (CLAUDE.md §5.1)
 *   Groups page    clients:groups:{ver:clients}:{search/page hash}, TTL 30s.
 *   Invalidation   every write here bumps the `clients` namespace — the SAME one the
 *                  Clients lists ride — so a changed group, membership or agent
 *                  assignment is visible on the next read of every page.
 *   Pickers        (`options`) are not cached: a handful of rows by primary key.
 */

import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { AppException } from '../common/errors/app.exception';
import { ActivityService } from '../activity/activity.service';
import { OrdersService } from '../orders/orders.service';
import { paginate } from '../admin/admin.util';
import { CLIENTS_NS } from './client-stats.service';
import {
  ClientGroupMode,
  ClientGroupPageModel,
  ClientGroupRefModel,
  ClientGroupRowModel,
} from './client-groups.models';

const TTL = 30;
const two = (v: Prisma.Decimal | number | string | null | undefined): string =>
  new Prisma.Decimal(v == null ? 0 : v.toString()).toFixed(2);
const n = (v: unknown): number => (v == null ? 0 : Number(v));

function cleanName(raw: string): string {
  const name = raw.trim().replace(/\s+/g, ' ');
  if (!name) throw AppException.validation('Group name is required', { field: 'name' });
  if (name.length > 80) throw AppException.validation('Group name is too long (max 80)', { field: 'name' });
  return name;
}

@Injectable()
export class ClientGroupsService {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly activity: ActivityService,
    private readonly orders: OrdersService,
  ) {}

  private async changed(): Promise<void> {
    await this.cache.bumpVersion(CLIENTS_NS);
  }

  // ── read ────────────────────────────────────────────────────────────────

  /** id + name of every group, for the Set / Remove Group pop-up. */
  async options(): Promise<ClientGroupRefModel[]> {
    const rows = await this.db.clientGroup.findMany({
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
      take: 1000,
    });
    return rows;
  }

  async list(args: { page: number; perPage: number; search?: string }): Promise<ClientGroupPageModel> {
    const ver = await this.cache.version(CLIENTS_NS);
    const key = `clients:groups:${ver}:${createHash('sha1')
      .update(JSON.stringify([args.page, args.perPage, args.search ?? '']))
      .digest('hex')
      .slice(0, 20)}`;
    return this.cache.getOrLoad(key, TTL, async () => {
      const q = (args.search ?? '').trim();
      const where = q
        ? Prisma.sql`WHERE g.name LIKE ${`%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`}`
        : Prisma.empty;
      const [{ c }] = await this.db.$queryRaw<Array<{ c: bigint }>>(
        Prisma.sql`SELECT COUNT(*) AS c FROM client_groups g ${where}`,
      );
      const { skip, take, info } = paginate({ page: args.page, perPage: args.perPage }, Number(c));

      // One grouped read over the page's groups. A group's clients are its member
      // rows (PK prefix); their numbers come from `client_stats` by primary key.
      const rows = await this.db.$queryRaw<
        Array<{
          id: number | bigint;
          name: string;
          created_at: Date;
          clients: bigint;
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
          ncur: bigint;
          cur: string | null;
        }>
      >(Prisma.sql`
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
        ? await this.db.$queryRaw<Array<{ group_id: number | bigint; agent_id: bigint }>>(
            Prisma.sql`SELECT group_id, agent_id FROM client_group_agents WHERE group_id IN (${Prisma.join(ids)})`,
          )
        : [];
      const names = await this.userNames(agentRows.map((a) => a.agent_id));
      const symbols = await this.symbols(rows.map((r) => r.cur));

      const out: ClientGroupRowModel[] = rows.map((r) => {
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
          // One currency → local amounts in it; several → USD (never a guessed mix).
          cod: two(single ? (r.cod_local as Prisma.Decimal) : (r.cod_usd as Prisma.Decimal)),
          sales: two(single ? (r.sales_local as Prisma.Decimal) : (r.sales_usd as Prisma.Decimal)),
          currencySymbol: single ? (r.cur ? (symbols.get(r.cur) ?? r.cur) : '') : '$',
          agents: agentRows
            .filter((a) => Number(a.group_id) === Number(r.id))
            .map((a) => ({ id: String(a.agent_id), name: names.get(String(a.agent_id)) ?? `#${a.agent_id}` })),
        };
      });
      return { rows: out, pageInfo: info };
    });
  }

  private async userNames(ids: bigint[]): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    const uniq = [...new Set(ids.map(String))].map((x) => BigInt(x));
    if (uniq.length === 0) return out;
    const users = await this.db.users.findMany({
      where: { id: { in: uniq } },
      select: { id: true, first_name: true, last_name: true, username: true },
    });
    for (const u of users) out.set(String(u.id), `${u.first_name} ${u.last_name}`.trim() || u.username);
    return out;
  }

  private async symbols(codes: Array<string | null>): Promise<Map<string, string>> {
    const uniq = [...new Set(codes.filter((c): c is string => !!c))];
    const out = new Map<string, string>();
    if (uniq.length === 0) return out;
    const rows = await this.db.country.findMany({
      where: { currencyCode: { in: uniq } },
      select: { currencyCode: true, currencySymbol: true },
    });
    for (const r of rows) if (r.currencySymbol && !out.has(r.currencyCode)) out.set(r.currencyCode, r.currencySymbol);
    return out;
  }

  // ── group CRUD ──────────────────────────────────────────────────────────

  async create(rawName: string, actorId: bigint): Promise<ClientGroupRefModel> {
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
    } catch (e) {
      throw ClientGroupsService.dup(e);
    }
  }

  async rename(id: number, rawName: string, actorId: bigint): Promise<ClientGroupRefModel> {
    const name = cleanName(rawName);
    const before = await this.db.clientGroup.findUnique({ where: { id }, select: { name: true } });
    if (!before) throw AppException.notFound('Group not found');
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
    } catch (e) {
      throw ClientGroupsService.dup(e);
    }
  }

  private static dup(e: unknown): unknown {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      return AppException.conflict('A group with this name already exists', { field: 'name' });
    }
    return e;
  }

  /**
   * Delete = unset it everywhere. Members and agent assignments go with it, in ONE
   * transaction; the clients themselves are never touched.
   */
  async remove(id: number, actorId: bigint): Promise<void> {
    const g = await this.db.clientGroup.findUnique({ where: { id }, select: { name: true } });
    if (!g) throw AppException.notFound('Group not found');
    await this.db.$transaction(async (tx) => {
      await tx.$executeRaw(Prisma.sql`DELETE FROM client_group_members WHERE group_id = ${id}`);
      await tx.$executeRaw(Prisma.sql`DELETE FROM client_group_agents WHERE group_id = ${id}`);
      await tx.$executeRaw(Prisma.sql`DELETE FROM client_groups WHERE id = ${id}`);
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

  // ── membership ──────────────────────────────────────────────────────────

  /** Set (add) or Remove the given groups on the given clients. Idempotent. */
  async setForClients(
    clientIds: bigint[],
    groupIds: number[],
    mode: ClientGroupMode,
    actorId: bigint,
  ): Promise<number> {
    const cids = [...new Set(clientIds)];
    const gids = [...new Set(groupIds)];
    // Only groups that exist; a stale id from an open pop-up is dropped, not an error —
    // unless NOTHING is left, which is.
    const live = await this.db.clientGroup.findMany({ where: { id: { in: gids } }, select: { id: true } });
    if (live.length === 0) throw AppException.validation('Those groups no longer exist');
    const liveIds = live.map((g) => g.id);

    let affected = 0;
    if (mode === ClientGroupMode.add) {
      // One statement: every live client × every live group. INSERT IGNORE makes a
      // repeat (or a concurrent double click) a no-op instead of a PK error.
      affected = await this.db.$executeRaw(Prisma.sql`
        INSERT IGNORE INTO client_group_members (group_id, client_id)
        SELECT g.id, c.id
          FROM clients c
          JOIN client_groups g ON g.id IN (${Prisma.join(liveIds)})
         WHERE c.id IN (${Prisma.join(cids)}) AND c.deleted_at IS NULL`);
    } else {
      affected = await this.db.$executeRaw(Prisma.sql`
        DELETE FROM client_group_members
         WHERE group_id IN (${Prisma.join(liveIds)}) AND client_id IN (${Prisma.join(cids)})`);
    }
    if (affected > 0) {
      await this.changed();
      this.activity.record({
        action: 'client-group.updated',
        entityType: 'client-group',
        entityId: BigInt(liveIds[0]),
        entityLabel: String(liveIds.length) + ' group(s)',
        summary: `${mode === ClientGroupMode.add ? 'Set' : 'Removed'} ${liveIds.length} group(s) on ${cids.length} client(s)`,
        actorId,
      });
    }
    return affected;
  }

  // ── agents ──────────────────────────────────────────────────────────────

  /** Replace the agents a group is assigned to. Same "operations agent only" rule as Assign. */
  async setAgents(groupId: number, agentIds: bigint[], actorId: bigint): Promise<void> {
    const g = await this.db.clientGroup.findUnique({ where: { id: groupId }, select: { name: true } });
    if (!g) throw AppException.notFound('Group not found');
    const ids = [...new Set(agentIds)];
    for (const a of ids) {
      if (!(await this.orders.isAssignableAgent(a))) {
        throw AppException.validation('One of those users is not an operations agent', { field: 'agentIds' });
      }
    }
    await this.db.$transaction(async (tx) => {
      if (ids.length) {
        await tx.$executeRaw(
          Prisma.sql`DELETE FROM client_group_agents WHERE group_id = ${groupId} AND agent_id NOT IN (${Prisma.join(ids)})`,
        );
        await tx.$executeRaw(Prisma.sql`
          INSERT IGNORE INTO client_group_agents (group_id, agent_id)
          VALUES ${Prisma.join(ids.map((a) => Prisma.sql`(${groupId}, ${a})`))}`);
      } else {
        await tx.$executeRaw(Prisma.sql`DELETE FROM client_group_agents WHERE group_id = ${groupId}`);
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
}
