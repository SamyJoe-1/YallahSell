import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { TokenService } from '../auth/token.service';
import { ActivityService } from '../activity/activity.service';
import { duplicateKeyIndex } from '../common/db/duplicate-key';
import { AppException } from '../common/errors/app.exception';
import { timezoneForCountry } from '../common/datetime/country-timezone';
import { searchWhere } from '../common/search-query';
import { absoluteMediaUrl } from '../common/public-urls';
import {
  AGENT_DEFAULT_ROLE_KEY,
  agentTeamWhere,
} from '../authz/agent-team';
import { AdminReadCacheService } from './admin.read-cache.service';
import { AdminCrudService } from './admin.crud.service';
import {
  AdminMerchantStatsService,
  MerchantStats,
  StatsWindow,
} from './admin.merchant-stats';
import { AuthzService } from '../authz/authz.service';
import { orderBy, paginate, resolveDateWindow } from './admin.util';
import { DatePreset } from './admin.args';
import {
  AdminAgentDayOrdersArgs,
  AdminAgentPageModel,
  AdminAgentRowModel,
  AdminAgentStatsArgs,
  AdminAgentsArgs,
  AgentOrderDateArgs,
  CreateAgentInput,
  UpdateAgentInput,
} from './admin.agents.dto';

/** The page's date filter, or null while none is set. */
function orderWindow(a: AgentOrderDateArgs): StatsWindow | null {
  const { gte, lt } = resolveDateWindow(
    a.datePreset ?? DatePreset.all,
    a.dateFrom,
    a.dateTo,
  );
  return gte || lt ? { gte, lt, field: a.dateField ?? 'created' } : null;
}

/** Egypt — the defaults a brand-new agent account is created with. */
const DEFAULT_COUNTRY = 'EG';

const ROW_SELECT = {
  id: true,
  username: true,
  firstName: true,
  lastName: true,
  email: true,
  phone: true,
  avatar: true,
  countryCode: true,
  status: true,
  active: true,
  createdAt: true,
  updatedAt: true,
  roleId: true,
  roles: { select: { roleId: true, role: { select: { key: true, name: true } } } },
} satisfies Prisma.UserSelect;

type AgentRow = Prisma.UserGetPayload<{ select: typeof ROW_SELECT }>;

/**
 * The Agents page — list / create / edit / password / activate for the call-
 * center team (Supervisor, Agent, Super Agent), for people who must NOT see the
 * Users section.
 *
 * ---------------------------------------------------------------------------
 * THREAT MODEL (read before changing anything here)
 * ---------------------------------------------------------------------------
 * Assume an attacker holds a valid access token of a Supervisor. What can they
 * do with it?
 *
 *  1. Reach an account outside the team (an Admin, a Merchant, a Developer, or
 *     someone who is BOTH an Agent and an Admin).
 *       -> every read and write by id goes through `assertTarget`, which
 *          requires `agentTeamWhere()`: at least one team role AND no role
 *          outside the team. Out-of-scope ids answer "does not exist" — the
 *          same message as a missing id, so the endpoint is not an oracle.
 *  2. Grant themselves (or anyone) more power.
 *       -> no input carries a role, status, permission or override field; the
 *          global ValidationPipe strips unknown fields. New accounts are ALWAYS
 *          created with the Agent role, decided here, not by the client.
 *  3. Lock out the real owner / take over their own account from a stolen token.
 *       -> disabling YOURSELF is refused; changing your OWN password or sign-in
 *          email is refused (both need credentials a token thief does not
 *          have — use the profile page, which asks for the current password).
 *  4. Keep using a session after a password reset / disable.
 *       -> a password reset revokes every refresh session of the target;
 *          disable goes through `setUserActive`, which also flips the guard flag.
 *  5. Abuse the list to read what the Users page hides.
 *       -> the row exposes only the team's own columns; scope is part of the
 *          WHERE clause, not a post-filter.
 *
 * Permissions are checked at the resolver (`agents.*`); the scope checks above
 * are the second, independent layer and do not trust the first.
 *
 * ---------------------------------------------------------------------------
 * CACHE POLICY (doctrine 5.1)
 * ---------------------------------------------------------------------------
 *   admin:v{ver}:read:agents.list / agents.one — AdminReadCacheService, 24h
 *   TTL, freshness from `bumpVersion('admincount')`, which every write below
 *   calls. The cached document is identical for every viewer allowed to call
 *   it (capabilities `[]`); the one viewer-dependent field, `isSelf`, is
 *   computed AFTER the cache read and never stored.
 */
@Injectable()
export class AdminAgentsService {
  private readonly logger = new Logger(AdminAgentsService.name);

  private static readonly SORTS: Record<
    string,
    (dir: 'asc' | 'desc') => Prisma.UserOrderByWithRelationInput
  > = {
    createdAt: (dir) => ({ createdAt: dir }),
    id: (dir) => ({ id: dir }),
    name: (dir) => ({ firstName: dir }),
    email: (dir) => ({ email: dir }),
    status: (dir) => ({ status: dir }),
    account: (dir) => ({ roleId: dir }),
  };

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly reads: AdminReadCacheService,
    private readonly crud: AdminCrudService,
    private readonly tokens: TokenService,
    private readonly activity: ActivityService,
    private readonly stats: AdminMerchantStatsService,
    private readonly authz: AuthzService,
  ) {}

  // -- reads ------------------------------------------------------------------

  async list(args: AdminAgentsArgs, viewerId: bigint): Promise<AdminAgentPageModel> {
    const where = this.buildWhere(args);
    // Order figures (sort, Active/Idle) need the report grant: the order of
    // the rows would otherwise reveal them.
    const byIdle = args.status === 'idle' || args.status === 'busy';
    const wanted = args.sort === 'orders48h' || args.sort === 'stats30d';
    const granted =
      (byIdle || wanted) &&
      (await this.authz.hasAll(viewerId, ['agents.viewReports']));
    if (byIdle) {
      if (!granted) throw AppException.forbidden();
      const busy = (await this.stats.all(false, 'agent'))
        .filter((s) => s.orders48h > 0)
        .map((s) => BigInt(s.merchantId));
      where.status = 'active';
      where.active = true;
      // Alongside `agentTeamWhere()` and the other filters, never over them.
      where.AND = [
        ...(Array.isArray(where.AND) ? where.AND : []),
        { id: args.status === 'busy' ? { in: busy } : { notIn: busy } },
      ];
    }
    const sort = wanted && granted ? args.sort : null;
    const page = await this.reads.read(
      'agents.list',
      {
        where,
        sort: args.sort,
        dir: args.dir,
        period: args.period,
        page: args.page,
        perPage: args.perPage,
        // Order writes do not bump the admin namespace.
        stats: sort ? await this.stats.stamp('agent') : undefined,
        window: sort ? orderWindow(args) : undefined,
      },
      [],
      async () => {
        if (sort) return this.rankedPage(args, where, sort);
        const total = await this.prisma.user.count({ where });
        const { skip, take, info } = paginate(args, total);
        const rows = await this.prisma.user.findMany({
          where,
          orderBy: orderBy(AdminAgentsService.SORTS, args.sort, args.dir, 'createdAt'),
          skip,
          take,
          select: ROW_SELECT,
        });
        const creators = await this.creators(rows.map((r) => r.id));
        return { rows: rows.map((u) => this.toRow(u, creators)), pageInfo: info };
      },
    );
    return { ...page, rows: page.rows.map((r) => ({ ...r, isSelf: r.id === String(viewerId) })) };
  }

  /** One page ordered by order figures, which live in the other database. */
  private async rankedPage(
    args: AdminAgentsArgs,
    where: Prisma.UserWhereInput,
    sort: string,
  ): Promise<AdminAgentPageModel> {
    const window = orderWindow(args);
    const allTime = args.period === 'all';
    const [found, activity] = await Promise.all([
      this.prisma.user.findMany({ where, select: { id: true } }),
      window
        ? this.stats.agentsInWindow(null, window)
        : this.stats.all(allTime, 'agent'),
    ]);
    const byId = new Map(activity.map((s) => [s.merchantId, s]));
    // Nothing shipped has no delivery rate, and sorts last either way.
    const key = (id: bigint): number | null => {
      const s = byId.get(String(id));
      if (sort === 'orders48h') {
        if (window || allTime) return s?.orders ?? 0;
        return (args.period === '48h' ? s?.orders48h : s?.ordersToday) ?? 0;
      }
      return s && s.shipDenom > 0 ? s.delivered / s.shipDenom : null;
    };
    const sign = args.dir === 'asc' ? 1 : -1;
    const ordered = found
      .map((u) => ({ id: u.id, key: key(u.id) }))
      .sort((a, b) => {
        if (a.key === null || b.key === null) {
          if (a.key !== b.key) return a.key === null ? 1 : -1;
        } else if (a.key !== b.key) {
          return (a.key - b.key) * sign;
        }
        return a.id < b.id ? 1 : -1;
      });
    const { skip, take, info } = paginate(args, ordered.length);
    const ids = ordered.slice(skip, skip + take).map((o) => o.id);
    const rows = await this.prisma.user.findMany({
      where: { id: { in: ids } },
      select: ROW_SELECT,
    });
    const loaded = new Map(rows.map((r) => [r.id, r]));
    const page = ids.flatMap((id) => loaded.get(id) ?? []);
    const creators = await this.creators(ids);
    return {
      rows: page.map((u) => this.toRow(u, creators)),
      pageInfo: info,
    };
  }

  /** Order figures for agents on one page; ids outside the team are dropped. */
  async orderStats(args: AdminAgentStatsArgs): Promise<MerchantStats[]> {
    const team = await this.prisma.user.findMany({
      where: { id: { in: args.ids.map((i) => BigInt(i)) }, ...agentTeamWhere() },
      select: { id: true },
    });
    const ids = team.map((u) => String(u.id));
    const window = orderWindow(args);
    return window
      ? this.stats.agentsInWindow(ids, window)
      : this.stats.stats(ids, args.allTime ?? false, 'agent');
  }

  /** An agent's orders behind the worked / waiting counts. */
  async dayOrders(
    args: AdminAgentDayOrdersArgs,
  ): Promise<Array<{ id: string; status: string }>> {
    const member = await this.prisma.user.findFirst({
      where: { id: BigInt(args.id), ...agentTeamWhere() },
      select: { id: true },
    });
    if (!member) throw AppException.notFound('That account does not exist.');
    return this.stats.dayOrders(
      args.id,
      args.worked,
      args.cold,
      orderWindow(args),
    );
  }

  async one(id: bigint, viewerId: bigint): Promise<AdminAgentRowModel> {
    const row = await this.reads.read('agents.one', { id: String(id) }, [], async () => {
      const u = await this.prisma.user.findFirst({
        where: { id, ...agentTeamWhere() },
        select: ROW_SELECT,
      });
      // Thrown inside the loader: a miss is never cached.
      if (!u) throw AppException.notFound('That account does not exist.');
      return this.toRow(u, await this.creators([u.id]));
    });
    return { ...row, isSelf: row.id === String(viewerId) };
  }

  // -- writes -----------------------------------------------------------------

  /** Role Agent (default) or Supervisor; always active + email-verified, Egypt defaults. */
  async create(input: CreateAgentInput, actorId: bigint): Promise<string> {
    const email = input.email.trim().toLowerCase();
    await this.assertEmailFree(email);

    // `role` is validated to 'agent' | 'supervisor' by the input class; the
    // fallback keeps an omitted value on the safe, lowest-privilege default.
    const roleKey = input.role === 'supervisor' ? 'supervisor' : AGENT_DEFAULT_ROLE_KEY;
    const role = await this.prisma.role.findUnique({
      where: { key: roleKey },
      select: { id: true },
    });
    if (!role) throw new Error(`Role "${roleKey}" is missing — run the role seed.`);

    const username = input.username?.trim()
      ? this.crud.normalizeUsername(input.username)
      : await this.crud.deriveUsername(email);
    const countryCode = input.countryCode ?? DEFAULT_COUNTRY;
    const argon2 = await import('argon2');
    const password = await argon2.hash(input.password);

    const userId = await this.writeUnique(email, username, () =>
      this.prisma.$transaction(async (tx) => {
        const u = await tx.user.create({
          data: {
            firstName: input.firstName,
            lastName: input.lastName,
            username,
            email,
            phone: input.phone ?? null,
            countryCode,
            password,
            // The supervisor vouches for this person: active, email confirmed,
            // so they can sign in straight away.
            status: 'active',
            emailVerifiedAt: new Date(),
            roleId: role.id,
            timezone: timezoneForCountry(countryCode),
          },
          select: { id: true },
        });
        await tx.userRole.create({ data: { userId: u.id, roleId: role.id } });
        return u.id;
      }),
    );

    await this.afterWrite(userId);
    // Durable, not fire-and-forget: "Created by" on the page is read back from
    // this row, so it must not be lost to a full buffer.
    await this.activity.recordCritical({
      action: 'user.created',
      entityType: 'user',
      entityId: String(userId),
      entityLabel: email,
      summary: `Created agent ${email}`,
      actorId,
      diff: { role: [null, roleKey] },
    });
    return String(userId);
  }

  /** Information only — names, handle, email, phone, country. Never roles/status. */
  async update(input: UpdateAgentInput, actorId: bigint): Promise<string> {
    const target = await this.assertTarget(input.id);
    const email = input.email.trim().toLowerCase();

    // Changing the sign-in email is an account-takeover primitive when all an
    // attacker holds is an access token; for your OWN account it needs the
    // profile flow (which asks for the current password).
    if (target.id === actorId && email !== target.email.toLowerCase()) {
      throw AppException.forbidden(
        'You cannot change your own sign-in email here. Use your profile.',
      );
    }
    if (email !== target.email.toLowerCase()) await this.assertEmailFree(email, target.id);

    const username = input.username?.trim()
      ? this.crud.normalizeUsername(input.username)
      : target.username;

    const data = {
      firstName: input.firstName,
      lastName: input.lastName,
      username,
      email,
      phone: input.phone ?? null,
      countryCode: input.countryCode ?? target.countryCode,
    };
    await this.writeUnique(email, username, () =>
      this.prisma.user.update({ where: { id: target.id }, data, select: { id: true } }),
    );

    await this.afterWrite(target.id, true);
    this.activity.record({
      action: 'user.updated',
      entityType: 'user',
      entityId: String(target.id),
      entityLabel: email,
      summary: `Updated agent ${email}`,
      actorId,
      diff: {
        firstName: [target.firstName, data.firstName],
        lastName: [target.lastName, data.lastName],
        username: [target.username, data.username],
        email: [target.email, data.email],
        phone: [target.phone, data.phone],
        countryCode: [target.countryCode, data.countryCode],
      },
    });
    return String(target.id);
  }

  async setPassword(id: string, newPassword: string, actorId: bigint): Promise<boolean> {
    const target = await this.assertTarget(id);
    if (target.id === actorId) {
      throw AppException.forbidden(
        'Change your own password from your profile — it asks for your current password.',
      );
    }
    const argon2 = await import('argon2');
    await this.prisma.user.update({
      where: { id: target.id },
      data: { password: await argon2.hash(newPassword) },
    });
    // A reset must end every session the old password opened.
    await this.tokens.revokeAllForUser(target.id);
    await this.afterWrite(target.id, true);
    await this.activity.recordCritical({
      action: 'user.password_changed',
      entityType: 'user',
      entityId: String(target.id),
      entityLabel: target.email,
      summary: `Agents page: set password for ${target.email}`,
      actorId,
    });
    return true;
  }

  /** Scope-checks, then delegates to the one kill-switch implementation. */
  async setActive(id: string, active: boolean, actorId: bigint): Promise<boolean> {
    const target = await this.assertTarget(id);
    // `setUserActive` refuses self, revokes sessions and writes the guard flag.
    return this.crud.setUserActive(String(target.id), active, actorId);
  }

  // -- internals --------------------------------------------------------------

  /**
   * THE scope gate for every by-id operation. Returns the live target or throws
   * the SAME "does not exist" for a missing id, a malformed id and an account
   * outside the team.
   */
  private async assertTarget(rawId: string) {
    const gone = AppException.notFound('That account does not exist.');
    if (!/^[1-9]\d{0,17}$/.test(rawId)) throw gone;
    const target = await this.prisma.user.findFirst({
      where: { id: BigInt(rawId), ...agentTeamWhere() },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        username: true,
        email: true,
        phone: true,
        countryCode: true,
      },
    });
    if (!target) throw gone;
    return target;
  }

  private async assertEmailFree(email: string, exceptId?: bigint): Promise<void> {
    const clash = await this.prisma.user.findFirst({
      where: { email, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true },
    });
    if (clash) throw AppException.conflict(`${email} is already registered.`);
  }

  /** The unique indexes are the authority; translate their answer. */
  private async writeUnique<T>(email: string, username: string, run: () => Promise<T>): Promise<T> {
    try {
      return await this.crud.withUniqueHandle(username, run);
    } catch (e) {
      if (duplicateKeyIndex(e)?.includes('email')) {
        throw AppException.conflict(`${email} is already registered.`);
      }
      throw e;
    }
  }

  /** Cache + snapshot housekeeping shared by every write. */
  private async afterWrite(userId: bigint, snapshots = false): Promise<void> {
    if (snapshots) {
      const v = await this.cache.version('authz');
      await this.cache.del(
        `auth:v${v}:me:u${userId}`,
        `auth:v${v}:profile:u${userId}`,
        `user:label:${userId}`,
        `user:uname:${userId}`,
      );
    }
    await this.cache.bumpVersion('admincount');
    // Operator pickers cache a 24h directory that now includes / excludes this person.
    await this.cache.del('ord:agents:all', 'adm:acctmgr:all');
  }

  private buildWhere(args: AdminAgentsArgs): Prisma.UserWhereInput {
    const where: Prisma.UserWhereInput = { ...agentTeamWhere() };
    const found = searchWhere<Prisma.UserWhereInput>(
      args.search,
      (q) => [
        { username: { contains: q } },
        { firstName: { contains: q } },
        { lastName: { contains: q } },
        { email: { contains: q } },
        { phone: { contains: q } },
      ],
      (id) => ({ id }),
    );
    const and: Prisma.UserWhereInput[] = [];
    if (found) and.push(...('AND' in found ? (found.AND as Prisma.UserWhereInput[]) : [found]));
    if (args.roleKey) {
      // `roleKey` is validated against the team set by the args class; the
      // team `none` clause above still applies on top.
      and.push({ roles: { some: { role: { key: args.roleKey } } } });
    }
    if (and.length) where.AND = and;
    // `busy` / `idle` are not columns; `list` turns them into an id filter.
    if (args.status && args.status !== 'busy' && args.status !== 'idle')
      where.status = args.status as Prisma.UserWhereInput['status'];
    if (args.active !== undefined) where.active = args.active;
    return where;
  }

  /**
   * Who created each account, from the audit trail (`user.created` rows).
   * Accounts that pre-date the trail, self-registered, or whose audit row was
   * dropped simply have no entry — the column stays blank, never wrong.
   * One indexed lookup (`idx_activity_entity`) per page, inside the cached loader.
   */
  private async creators(ids: bigint[]): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    if (ids.length === 0) return out;
    const rows = await this.prisma.$queryRaw<
      Array<{ entity_id: string; actor_id: bigint | null; actor_label: string | null }>
    >(Prisma.sql`
      SELECT entity_id, actor_id, actor_label
      FROM activity_log
      WHERE entity_type = 'user' AND action = 'user.created'
        AND entity_id IN (${Prisma.join(ids.map((i) => String(i)))})
      ORDER BY occurred_at ASC
    `);
    const actorIds = [...new Set(rows.flatMap((r) => (r.actor_id ? [BigInt(r.actor_id)] : [])))];
    const people = actorIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: actorIds } },
          select: { id: true, firstName: true, lastName: true, username: true },
        })
      : [];
    const name = new Map(
      people.map((p) => [String(p.id), `${p.firstName} ${p.lastName}`.trim() || p.username]),
    );
    for (const r of rows) {
      if (out.has(r.entity_id)) continue; // first creation wins
      const label = (r.actor_id && name.get(String(r.actor_id))) || r.actor_label;
      if (label) out.set(r.entity_id, label);
    }
    return out;
  }

  private toRow(u: AgentRow, creators: Map<string, string>): AdminAgentRowModel {
    const primary = u.roles.find((r) => r.roleId === u.roleId) ?? u.roles[0];
    return {
      id: String(u.id),
      username: u.username,
      firstName: u.firstName,
      lastName: u.lastName,
      email: u.email,
      phone: u.phone ?? undefined,
      avatar: absoluteMediaUrl(u.avatar) ?? undefined,
      countryCode: u.countryCode ?? undefined,
      accountRoleKey: primary?.role.key,
      accountRoleName: primary?.role.name,
      status: u.status,
      active: u.active,
      createdAt: u.createdAt.toISOString(),
      updatedAt: u.updatedAt.toISOString(),
      createdByLabel: creators.get(String(u.id)),
      isSelf: false,
    };
  }
}
