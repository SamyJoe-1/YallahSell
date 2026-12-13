import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthzService } from '../authz/authz.service';
import { AdminCountService } from './admin.count.service';
import { AdminReadCacheService } from './admin.read-cache.service';
import { AppException } from '../common/errors/app.exception';
import { CacheService } from '../cache/cache.service';
import { AdminUsersArgs, SortDir } from './admin.args';
import { AdminUserPageModel, AdminUserRowModel } from './admin.models';
import { numericIds, orderBy, paginate, resolveDateWindow } from './admin.util';
import { searchWhere } from '../common/search-query';
import { AdminMerchantStatsService } from './admin.merchant-stats';

/**
 * Roles whose holders may be picked as an account manager — "moderation or
 * above". Holding `users.assignManager` is the real rule; these are the roles
 * that carry that grant by seed (permissions.mjs), and matching on the role key
 * keeps the picker query a single indexed `some` instead of an effective-
 * permission resolve per candidate.
 */
const MANAGER_ROLE_KEYS = ['moderation', 'admin', 'super-admin', 'developer'];

/** Cached operator directory for the Assign-account-manager picker. Identity
 *  tier — a role change is rare and already busts this key (see
 *  AdminCrudService). */
const ACCT_MGR_KEY = 'adm:acctmgr:all';
const ACCT_MGR_TTL = 86_400;

/** Sorts no single SQL `ORDER BY` can do: order data lives in the other database,
 *  and the account manager is a bare id with no relation to order by. */
type ComputedSort = 'accountManager' | 'merchants' | 'orders48h' | 'stats30d';

/** What counts as a merchant under an account manager (the Merchants page's set). */
const MERCHANT_KEYS = ['seller', 'merchant', 'agency'];

/**
 * The Users list.
 *
 * CACHED (doctrine §5.1), which reverses an earlier decision here. The old
 * reasoning was: the payload is a function of (filters × page × sort × the
 * VIEWER'S PII permission), so the keyspace is unbounded and — worse — a
 * payload whose contents depend on who asked is the classic cache-poisoning
 * shape, where one admin with PII rights warms a key that a viewer without
 * them then reads.
 *
 * The poisoning half of that was a real risk and is solved properly rather
 * than avoided: `users.viewPii` is part of the CACHE KEY (see
 * `AdminReadCacheService`), so the redacted and unredacted generations are
 * different keys and neither can be served to the other audience.
 *
 * The keyspace half was simply wrong at this scale. This deployment gains 3-5
 * users a week and serves a handful of operators who open the same default
 * view ("this month, page 1, no filter") over and over. That is a high hit
 * rate on a tiny keyspace, not an unbounded one — and the search filter uses
 * `contains`, which cannot use a B-tree prefix, so the uncached path was a
 * table scan per keystroke-driven navigation.
 */
@Injectable()
export class AdminUsersService {
  private readonly logger = new Logger(AdminUsersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly authz: AuthzService,
    private readonly counts: AdminCountService,
    private readonly reads: AdminReadCacheService,
    private readonly cache: CacheService,
    private readonly merchantStats: AdminMerchantStatsService,
  ) {}

  /**
   * Active staff who may be set as a user's account manager — the Assign
   * dialog's picker, and the allow-list `assignAccountManager` validates
   * against. Cached as one 24h identity-tier document.
   */
  async accountManagerOptions(): Promise<Array<{ id: string; label: string }>> {
    return this.cache.getOrLoad(ACCT_MGR_KEY, ACCT_MGR_TTL, async () => {
      const rows = await this.prisma.user.findMany({
        where: {
          deletedAt: null,
          active: true,
          roles: { some: { role: { key: { in: MANAGER_ROLE_KEYS } } } },
        },
        select: { id: true, firstName: true, lastName: true, username: true },
        orderBy: [{ firstName: 'asc' }, { username: 'asc' }],
        take: 500,
      });
      return rows.map((u) => ({
        id: String(u.id),
        label: `${u.firstName} ${u.lastName}`.trim() || u.username,
      }));
    });
  }

  /** True iff `id` is one of the assignable account managers. */
  async isAssignableAccountManager(id: bigint): Promise<boolean> {
    const options = await this.accountManagerOptions();
    return options.some((o) => o.id === id.toString());
  }

  /**
   * id → display name for whatever account managers a page of rows references.
   * Starts from the cached picker directory; any id not in it (manager since
   * archived or moved off an eligible role) is resolved with one extra query so
   * the column still shows a name instead of `#<id>`.
   */
  private async managerLabelMap(
    rows: Array<{ accountManagerId: bigint | null }>,
  ): Promise<Map<string, string>> {
    const wanted = new Set(
      rows.flatMap((r) =>
        r.accountManagerId ? [String(r.accountManagerId)] : [],
      ),
    );
    if (wanted.size === 0) return new Map();

    const map = new Map<string, string>();
    for (const o of await this.accountManagerOptions()) {
      if (wanted.has(o.id)) map.set(o.id, o.label);
    }
    const missing = [...wanted].filter((id) => !map.has(id));
    if (missing.length) {
      const extra = await this.prisma.user.findMany({
        where: { id: { in: missing.map((s) => BigInt(s)) } },
        select: { id: true, firstName: true, lastName: true, username: true },
      });
      for (const u of extra) {
        map.set(
          String(u.id),
          `${u.firstName} ${u.lastName}`.trim() || u.username,
        );
      }
    }
    return map;
  }

  /** Whitelisted sorts. Anything else falls back to `createdAt`. */
  private static readonly SORTS: Record<
    string,
    (dir: 'asc' | 'desc') => Prisma.UserOrderByWithRelationInput
  > = {
    createdAt: (dir) => ({ createdAt: dir }),
    name: (dir) => ({ firstName: dir }),
    contact: (dir) => ({ email: dir }),
    email: (dir) => ({ email: dir }),
    status: (dir) => ({ status: dir }),
    country: (dir) => ({ countryCode: dir }),
    id: (dir) => ({ id: dir }),
    // Relation counts ORDER IN SQL, not in Node — sorting a page of 25 by a
    // value computed after the LIMIT would sort the page, not the table, and
    // page 2 would overlap page 1.
    roles: (dir) => ({ roles: { _count: dir } }),
    overrides: (dir) => ({ permissions: { _count: dir } }),
  };

  async list(
    args: AdminUsersArgs,
    viewerId: bigint,
  ): Promise<AdminUserPageModel> {
    const where = this.buildWhere(
      args,
      await this.busyIdsFor(args, viewerId),
      await this.managerIdsOf(args.managesIds),
    );

    // PII is resolved ONCE per request, not per row: the check is a cached
    // Redis GET, but calling it 200 times per page is still 200 awaits.
    //
    // Resolved BEFORE the cache lookup because it is part of the cache key —
    // it decides which generation of this page the viewer is allowed to see.
    const canViewPii = await this.authz.hasAll(viewerId, ['users.viewPii']);

    const computed = await this.computedSort(args, viewerId);

    return this.reads.read(
      'users.list',
      {
        where,
        sort: args.sort,
        dir: args.dir,
        period: args.period,
        page: args.page,
        perPage: args.perPage,
        // Order writes do not bump the admin namespace, so an order-based
        // sort carries its own freshness stamp.
        activity:
          computed === 'orders48h' || computed === 'stats30d'
            ? await this.merchantStats.stamp()
            : undefined,
      },
      canViewPii ? ['pii'] : [],
      async () => {
        if (computed) {
          return this.computedPage(args, where, computed, canViewPii);
        }
        // COUNT FIRST, then page. Not for elegance: the requested page may not
        // exist, and `paginate` can only clamp it once the total is known.
        // Issuing both in parallel would mean fetching the wrong offset and
        // then refetching — two round trips in the failure case instead of
        // one, plus a duplicated select block that will drift the first time a
        // column is added.
        const total = await this.counts.count('users', where, () =>
          this.prisma.user.count({ where }),
        );
        const { skip, take, info } = paginate(args, total);

        const rows = await this.prisma.user.findMany({
          where,
          orderBy: orderBy(
            AdminUsersService.SORTS,
            args.sort,
            args.dir,
            'createdAt',
          ),
          skip,
          take,
          select: AdminUsersService.ROW_SELECT,
        });

        const managers = await this.managerLabelMap(rows);

        return {
          rows: rows.map((u) => this.toRow(u, canViewPii, managers)),
          pageInfo: info,
        };
      },
    );
  }

  private async computedSort(
    args: AdminUsersArgs,
    viewerId: bigint,
  ): Promise<ComputedSort | null> {
    if (args.sort === 'accountManager' || args.sort === 'merchants') {
      return args.sort;
    }
    if (args.sort !== 'orders48h' && args.sort !== 'stats30d') return null;
    // The order would reveal the numbers; without the grant it stays default.
    return (await this.authz.hasAll(viewerId, ['reports.view']))
      ? args.sort
      : null;
  }

  /**
   * One page of a computed sort: rank every matching id, then load that page.
   * Reads two narrow columns for the whole filtered set.
   */
  private async computedPage(
    args: AdminUsersArgs,
    where: Prisma.UserWhereInput,
    sort: ComputedSort,
    canViewPii: boolean,
  ): Promise<AdminUserPageModel> {
    const found = await this.prisma.user.findMany({
      where,
      select: { id: true, accountManagerId: true },
    });
    const keys = await this.sortKeys(sort, found, args.period === 'all');
    const sign = args.dir === SortDir.asc ? 1 : -1;
    const ordered = found
      .map((u) => u.id)
      .sort((a, b) => {
        const x = keys.get(String(a));
        const y = keys.get(String(b));
        // No value (unassigned, nothing shipped) sorts last in BOTH directions.
        if (x === undefined || y === undefined) {
          if (x !== y) return x === undefined ? 1 : -1;
        } else if (x !== y) {
          return x < y ? -sign : sign;
        }
        return a < b ? 1 : -1;
      });

    const { skip, take, info } = paginate(args, ordered.length);
    const ids = ordered.slice(skip, skip + take);
    const rows = await this.prisma.user.findMany({
      where: { id: { in: ids } },
      select: AdminUsersService.ROW_SELECT,
    });
    const byId = new Map(rows.map((r) => [r.id, r]));
    const page = ids.flatMap((id) => byId.get(id) ?? []);
    const managers = await this.managerLabelMap(page);

    return {
      rows: page.map((u) => this.toRow(u, canViewPii, managers)),
      pageInfo: info,
    };
  }

  /** user id → the value it sorts on. An absent id has nothing to sort by. */
  private async sortKeys(
    sort: ComputedSort,
    users: Array<{ id: bigint; accountManagerId: bigint | null }>,
    allTime: boolean,
  ): Promise<Map<string, string | number>> {
    const keys = new Map<string, string | number>();
    if (sort === 'merchants') {
      const counts = await this.managedCounts(users.map((u) => String(u.id)));
      for (const c of counts) keys.set(c.managerId, c.merchants);
      return keys;
    }
    if (sort === 'accountManager') {
      const names = await this.managerLabelMap(users);
      for (const u of users) {
        const name =
          u.accountManagerId && names.get(String(u.accountManagerId));
        if (name) keys.set(String(u.id), name.toLowerCase());
      }
      return keys;
    }

    const stats = new Map(
      (await this.merchantStats.all(allTime)).map((s) => [s.merchantId, s]),
    );
    for (const u of users) {
      const s = stats.get(String(u.id));
      if (sort === 'orders48h') {
        keys.set(String(u.id), (allTime ? s?.orders : s?.orders48h) ?? 0);
      } else if (s && s.shipDenom > 0) {
        // "Stats" sorts by delivery rate.
        keys.set(String(u.id), s.delivered / s.shipDenom);
      }
    }
    return keys;
  }

  /**
   * ONE user, in exactly the shape the list returns.
   *
   * Exists because the create/edit form moved off a modal onto its own route
   * (`/users/[id]/edit`). A dialog opened from the table already had the row in
   * memory; a page reached by URL — bookmarked, refreshed, opened in a new tab
   * — has nothing but the id, and there was no way to ask for a single user.
   *
   * Returns `AdminUserRowModel` rather than a new "user detail" model so the
   * form's existing `seed(row)` keeps working untouched. A second shape for the
   * same record is a second place to forget a field.
   *
   * `userProfile` was NOT reusable here: it exposes `roleNames`, and the form
   * needs role IDs to drive the membership checkboxes and the primary-role
   * pointer.
   *
   * PII is resolved the same way the list resolves it, so a viewer without
   * `users.viewPii` cannot reach the hidden columns by loading the edit route
   * directly instead of the table.
   */
  async one(id: bigint, viewerId: bigint): Promise<AdminUserRowModel> {
    const canViewPii = await this.authz.hasAll(viewerId, ['users.viewPii']);
    return this.reads.read(
      'users.one',
      { id },
      canViewPii ? ['pii'] : [],
      async () => {
        const user = await this.prisma.user.findFirst({
          // `deletedAt: null` for the same reason the list filters it: a
          // soft-deleted user is gone, and editing one through a stale
          // bookmark would resurrect fields on a row the Archive screen owns.
          where: { id, deletedAt: null },
          select: AdminUsersService.ROW_SELECT,
        });
        // Thrown INSIDE the loader on purpose: `getOrLoad` only caches a
        // resolved value, so a miss stays a miss and we never cache a 404.
        // Caching negatives here would mean a user created seconds after
        // someone mistyped their id stays "not found" for a day.
        if (!user) throw AppException.notFound('That user does not exist.');
        const managers = await this.managerLabelMap([user]);
        return this.toRow(user, canViewPii, managers);
      },
    );
  }

  /**
   * The column set behind BOTH `list` and `one`.
   *
   * Shared rather than copied: `toRow` is typed against this exact shape, so a
   * column added for the list and forgotten here would either drop out of the
   * edit form silently or fail to compile — and the second is what we want.
   */
  private static readonly ROW_SELECT = {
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
    emailVerifiedAt: true,
    phoneVerifiedAt: true,
    twoFactorEmail: true,
    createdAt: true,
    updatedAt: true,
    roleId: true,
    accountManagerId: true,
    profile: { select: { storeName: true } },
    roles: {
      select: {
        roleId: true,
        role: { select: { id: true, key: true, name: true, scope: true } },
      },
    },
    // One aggregate in the same round trip beats a query per row.
    _count: { select: { permissions: true } },
  } satisfies Prisma.UserSelect;

  private toRow(
    u: {
      id: bigint;
      username: string;
      firstName: string;
      lastName: string;
      email: string;
      phone: string | null;
      avatar: string | null;
      countryCode: string | null;
      status: string;
      active: boolean;
      emailVerifiedAt: Date | null;
      phoneVerifiedAt: Date | null;
      twoFactorEmail: boolean;
      createdAt: Date;
      updatedAt: Date;
      roleId: bigint | null;
      accountManagerId: bigint | null;
      profile: { storeName: string | null } | null;
      roles: Array<{
        roleId: bigint;
        role: { id: bigint; key: string; name: string; scope: string };
      }>;
      _count: { permissions: number };
    },
    canViewPii: boolean,
    managers?: Map<string, string>,
  ): AdminUserRowModel {
    // Primary role first, then the rest alphabetically — so the chip that
    // matters is always in the same position and the row doesn't reshuffle.
    const roles = [...u.roles].sort((a, b) => {
      if (a.roleId === u.roleId) return -1;
      if (b.roleId === u.roleId) return 1;
      return a.role.name.localeCompare(b.role.name);
    });

    return {
      id: String(u.id),
      // The real column now (migration 20260805000000). It used to be derived
      // from `store_name` with a `user#id` fallback, which was neither unique
      // nor stable — two merchants could pick the same store name, and a user
      // with no profile row rendered as an opaque number. It remains the
      // non-PII identity: safe to show to a viewer without `users.viewPii`.
      username: u.username,
      firstName: canViewPii ? u.firstName : undefined,
      lastName: canViewPii ? u.lastName : undefined,
      email: canViewPii ? u.email : undefined,
      phone: canViewPii ? (u.phone ?? undefined) : undefined,
      avatar: u.avatar ?? undefined,
      countryCode: u.countryCode ?? undefined,
      status: u.status,
      active: u.active,
      emailVerified: u.emailVerifiedAt !== null,
      phoneVerified: u.phoneVerifiedAt !== null,
      twoFactorEmail: u.twoFactorEmail,
      roles: roles.map((r) => ({
        id: String(r.role.id),
        key: r.role.key,
        name: r.role.name,
        scope: r.role.scope,
      })),
      overrideCount: u._count.permissions,
      storeName: u.profile?.storeName ?? undefined,
      accountManagerId: u.accountManagerId
        ? String(u.accountManagerId)
        : undefined,
      accountManagerLabel: u.accountManagerId
        ? (managers?.get(String(u.accountManagerId)) ?? undefined)
        : undefined,
      createdAt: u.createdAt.toISOString(),
      updatedAt: u.updatedAt.toISOString(),
    };
  }

  /**
   * The user's ABAC overrides — permission ids granted on top of their roles.
   *
   * ALLOW ONLY. `UserPermission.effect` also supports `deny` (a role
   * permission revoked for one user — see AuthzService), but nothing in the
   * admin UI writes deny rows today; reading only `allow` here keeps this
   * screen from silently surfacing rows a future deny-revoke feature writes,
   * which would read as "this user has this permission" when the row actually
   * means the opposite.
   */
  async permissionOverrides(userId: bigint): Promise<string[]> {
    return this.reads.read(
      'users.permissionOverrides',
      { userId },
      [],
      async () => {
        const rows = await this.prisma.userPermission.findMany({
          where: { userId, effect: 'allow', permission: { deletedAt: null } },
          select: { permissionId: true },
        });
        return rows.map((r) => String(r.permissionId));
      },
    );
  }

  /**
   * A pasted list of user ids, or null when the box is anything else.
   * Strict on purpose: 2+ tokens, EVERY token 1–18 digits with no leading zero
   * (ids never have one; a phone like "050 123 4567" does, so it stays a phone).
   */
  private static bulkIdList(raw?: string | null): bigint[] | null {
    const q = (raw ?? '').trim();
    if (!q) return null;
    const tokens = [...new Set(q.split(/[\s,;]+/).filter(Boolean))];
    if (tokens.length < 2) return null;
    if (!tokens.every((t) => /^[1-9]\d{0,17}$/.test(t))) return null;
    return tokens.map((t) => BigInt(t));
  }

  /**
   * `idle` / `busy` are order activity, not a `users.status` value. It reveals
   * who is ordering, so it needs the same grant as the order numbers.
   */
  /**
   * How many merchants each of these users is account manager of. Every id
   * gets a row, 0 included. CACHE: admin namespace — assigning a manager and
   * every other user write already bump it.
   */
  async managedCounts(
    ids: string[],
  ): Promise<Array<{ managerId: string; merchants: number }>> {
    const wanted = [...new Set(ids)].sort();
    if (wanted.length === 0) return [];
    return this.reads.read('users.managed', { ids: wanted }, [], async () => {
      const groups = await this.prisma.user.groupBy({
        by: ['accountManagerId'],
        where: {
          deletedAt: null,
          accountManagerId: { in: wanted.map((i) => BigInt(i)) },
          roles: { some: { role: { key: { in: MERCHANT_KEYS } } } },
        },
        _count: { _all: true },
      });
      const found = new Map(
        groups.map((g) => [String(g.accountManagerId), g._count._all]),
      );
      return wanted.map((id) => ({
        managerId: id,
        merchants: found.get(id) ?? 0,
      }));
    });
  }

  /** "Filtered by merchants": the ids of whoever manages any of them. */
  private async managerIdsOf(merchantIds?: string[]): Promise<bigint[] | null> {
    const ids = numericIds(merchantIds);
    if (!ids) return null;
    const rows = await this.prisma.user.findMany({
      where: { id: { in: ids.map((n) => BigInt(n)) }, deletedAt: null },
      select: { accountManagerId: true },
    });
    return rows.flatMap((r) =>
      r.accountManagerId ? [r.accountManagerId] : [],
    );
  }

  private async busyIdsFor(
    args: AdminUsersArgs,
    viewerId: bigint,
  ): Promise<bigint[] | null> {
    if (args.status !== 'idle' && args.status !== 'busy') return null;
    if (!(await this.authz.hasAll(viewerId, ['reports.view']))) {
      throw AppException.forbidden();
    }
    return (await this.merchantStats.all())
      .filter((s) => s.orders48h > 0)
      .map((s) => BigInt(s.merchantId));
  }

  private buildWhere(
    args: AdminUsersArgs,
    busy: bigint[] | null,
    managers: bigint[] | null = null,
  ): Prisma.UserWhereInput {
    const w = resolveDateWindow(args.datePreset, args.dateFrom, args.dateTo);
    const where: Prisma.UserWhereInput = {
      // Soft-deleted users are gone from every list. Restoring one is a
      // deliberate action on a dedicated screen, not a filter toggle that an
      // operator can trip by accident.
      deletedAt: null,
    };

    // Checked-rows selection → export exactly these users; other filters still
    // apply on top.
    const picked = numericIds(args.ids);
    if (picked) where.id = { in: picked.map((n) => BigInt(n)) };

    // A checked-rows export means "exactly these users". Applying the date
    // window on top would silently drop any picked user created outside it,
    // which is why the client also hides the date control once rows are ticked.
    // Same reasoning for a pasted id list: "these exact users", wherever created.
    const bulkIds = AdminUsersService.bulkIdList(args.search);
    if (!picked && !bulkIds && (w.gte || w.lt)) {
      where.createdAt = {
        ...(w.gte && { gte: w.gte }),
        ...(w.lt && { lt: w.lt }),
      };
    }

    // Digits only → id lookup; anything else → text over the identity columns
    // (see common/search-query.ts). `contains` cannot use a B-tree prefix, so
    // the text path is a scan on a large table — which is exactly why the date
    // window defaults to this_month and bounds it. The id path is a PK seek.
    // Bulk: 2+ plain ids pasted (comma / space / newline separated) → one
    // indexed PK `IN`. Anything else — a single id, text, a "john doe" name, a
    // phone — never enters this branch and takes the exact path below.
    const found = bulkIds
      ? { OR: [{ id: { in: bulkIds } }] }
      : searchWhere<Prisma.UserWhereInput>(
          args.search,
          (q) => [
            // Username first: it is the only one of these a viewer without
            // `users.viewPii` can actually see on screen.
            { username: { contains: q } },
            { firstName: { contains: q } },
            { lastName: { contains: q } },
            { email: { contains: q } },
            { phone: { contains: q } },
          ],
          (id) => ({ id }),
        );
    // Digits-only is an id lookup by the shared rule, but a phone typed without
    // "+" or spaces is digits-only too — so for users, 4+ digits ALSO matches
    // phone (short ones stay id-only: "12" as a phone fragment is noise).
    const digits = (args.search ?? '').trim();
    if (!bulkIds && found && 'OR' in found && /^\d{4,18}$/.test(digits)) {
      found.OR.push({ phone: { contains: digits } });
    }
    if (found) {
      where.AND = [
        ...(Array.isArray(where.AND)
          ? where.AND
          : where.AND
            ? [where.AND]
            : []),
        ...('AND' in found ? found.AND : [found]),
      ];
    }

    // Role membership drives the sidebar's per-department pages. `some` over
    // user_roles, by KEY — see AdminUsersArgs.roleKeys for why not ids.
    if (args.roleKeys?.length) {
      where.roles = { some: { role: { key: { in: args.roleKeys } } } };
    }

    if (busy) {
      // An enabled, active-status account, split by whether it ordered. In
      // `AND` so the Access filter and a pasted id list still apply on top.
      where.AND = [
        ...(Array.isArray(where.AND)
          ? where.AND
          : where.AND
            ? [where.AND]
            : []),
        {
          status: 'active',
          active: true,
          id: args.status === 'busy' ? { in: busy } : { notIn: busy },
        },
      ];
    } else if (args.status) {
      where.status = args.status as Prisma.UserWhereInput['status'];
    }
    if (args.active !== undefined) where.active = args.active;
    // Affiliate (099) — indexed by users_referred_by_idx.
    if (args.referredBy) where.referredBy = BigInt(args.referredBy);
    // Agency (127) — indexed by idx_users_agency.
    if (args.agencyId) where.agencyId = BigInt(args.agencyId);
    if (args.accountManagerId)
      where.accountManagerId = BigInt(args.accountManagerId);
    // In `AND` so a picked or pasted id list still applies on top. Merchants
    // nobody manages give an empty list, which matches nobody.
    if (managers) {
      where.AND = [
        ...(Array.isArray(where.AND)
          ? where.AND
          : where.AND
            ? [where.AND]
            : []),
        { id: { in: managers } },
      ];
    }
    if (args.countryCode) where.countryCode = args.countryCode.toUpperCase();
    if (args.verified !== undefined) {
      where.emailVerifiedAt = args.verified ? { not: null } : null;
    }

    return where;
  }
}
