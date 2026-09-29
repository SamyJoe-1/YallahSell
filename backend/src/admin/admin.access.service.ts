import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AdminPermissionsArgs, AdminRolesArgs } from './admin.args';
import {
  AdminPermissionPageModel,
  AdminRolePageModel,
  AdminRoleRowModel,
} from './admin.models';
import { orderBy, paginate, resolveDateWindow } from './admin.util';
import { searchWhere } from '../common/search-query';
import { AdminCountService } from './admin.count.service';
import { AdminReadCacheService } from './admin.read-cache.service';
import { AppException } from '../common/errors/app.exception';

/**
 * Roles & Permissions.
 *
 * Both lists exist to answer ONE question that a plain name list cannot:
 * "what happens if I change this?" So every row carries its blast radius —
 * how many users hold the role, how many roles grant the permission, how many
 * users override it. Those counts are the columns; the names are the label.
 */
@Injectable()
export class AdminAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly counts: AdminCountService,
    private readonly reads: AdminReadCacheService,
  ) {}

  private static readonly ROLE_SORTS: Record<
    string,
    (dir: 'asc' | 'desc') => Prisma.RoleOrderByWithRelationInput
  > = {
    createdAt: (dir) => ({ createdAt: dir }),
    name: (dir) => ({ name: dir }),
    key: (dir) => ({ key: dir }),
    scope: (dir) => ({ scope: dir }),
    users: (dir) => ({ members: { _count: dir } }),
    permissions: (dir) => ({ permissions: { _count: dir } }),
    system: (dir) => ({ isSystem: dir }),
  };

  /**
   * Cache policy — `admin:v{admincount}:read:roles.list:{hash}`, TTL 24h,
   * invalidated by the `admincount` version bump every admin write performs.
   *
   * The key includes the RESOLVED date window, not the preset name. Keying on
   * `"this_month"` would make one entry serve January and February — the
   * dashboard's own date presets would go stale at midnight on the 1st, which
   * is the exact class of calendar-triggered bug this file has been bitten by
   * before (see `AdminListArgs.datePreset`).
   *
   * No `capabilities`: this payload is identical for every viewer who is
   * permitted to reach the resolver at all.
   */
  async roles(args: AdminRolesArgs): Promise<AdminRolePageModel> {
    return this.reads.read(
      'roles.list',
      {
        args,
        window: resolveDateWindow(args.datePreset, args.dateFrom, args.dateTo),
      },
      [],
      () => this.loadRoles(args),
    );
  }

  private async loadRoles(args: AdminRolesArgs): Promise<AdminRolePageModel> {
    const w = resolveDateWindow(args.datePreset, args.dateFrom, args.dateTo);
    // Archived roles/permissions live in the Archive section, not here.
    const where: Prisma.RoleWhereInput = { deletedAt: null };
    if (w.gte || w.lt) {
      where.createdAt = { ...(w.gte && { gte: w.gte }), ...(w.lt && { lt: w.lt }) };
    }
    Object.assign(
      where,
      searchWhere<Prisma.RoleWhereInput>(
        args.search,
        (q) => [
          { name: { contains: q } },
          { key: { contains: q } },
          { description: { contains: q } },
        ],
        (id) => ({ id }),
      ),
    );
    if (args.scope) where.scope = args.scope as Prisma.RoleWhereInput['scope'];

    const total = await this.counts.count('roles', where, () =>
      this.prisma.role.count({ where }),
    );
    const { skip, take, info } = paginate(args, total);

    const rows = await this.prisma.role.findMany({
      where,
      orderBy: orderBy(
        AdminAccessService.ROLE_SORTS,
        args.sort,
        args.dir,
        'createdAt',
      ),
      skip,
      take,
      select: {
        id: true,
        key: true,
        name: true,
        scope: true,
        description: true,
        isSystem: true,
        createdAt: true,
        // members, NOT users: `users` is "who has this as PRIMARY role", which
        // undercounts anyone holding it as a secondary role. The membership
        // table is the count that matters — it is what permissions resolve from.
        _count: { select: { members: true, permissions: true } },
      },
    });

    // Distinct permission GROUPS per role, without loading the join rows.
    //
    // `permissions: { select: { permission: { select: { group } } } }` pulls one
    // row per granted permission for every role on the page — a super-admin
    // with 400 permissions × 25 roles is 10,000 rows fetched to produce a
    // handful of distinct strings. `distinct` pushes the de-duplication into
    // MySQL, so the result is bounded by (roles × groups), not by grants.
    const roleIds = rows.map((r) => r.id);
    const links = roleIds.length
      ? await this.prisma.rolePermission.findMany({
          where: { roleId: { in: roleIds } },
          // `permissionId` is selected as well as the group because the EDIT
          // dialog needs the exact granted set to pre-tick its matrix. Without
          // it the dialog would open with every box empty and a save would
          // silently revoke everything the role had.
          select: {
            roleId: true,
            permissionId: true,
            permission: { select: { group: true } },
          },
          distinct: ['roleId', 'permissionId'],
        })
      : [];

    const groupsByRole = new Map<string, Set<string>>();
    const idsByRole = new Map<string, string[]>();
    for (const l of links) {
      const k = String(l.roleId);
      const s = groupsByRole.get(k) ?? new Set<string>();
      s.add(l.permission.group);
      groupsByRole.set(k, s);
      const ids = idsByRole.get(k) ?? [];
      ids.push(String(l.permissionId));
      idsByRole.set(k, ids);
    }

    return {
      rows: rows.map((r) => ({
        id: String(r.id),
        key: r.key,
        name: r.name,
        scope: r.scope,
        description: r.description ?? undefined,
        isSystem: r.isSystem,
        userCount: r._count.members,
        permissionCount: r._count.permissions,
        // Distinct groups, sorted — "what this role can reach" as a row of
        // chips instead of a number the reader has to go look up.
        permissionGroups: [...(groupsByRole.get(String(r.id)) ?? [])].sort(),
        permissionIds: idsByRole.get(String(r.id)) ?? [],
        createdAt: r.createdAt.toISOString(),
      })),
      pageInfo: info,
    };
  }

  /**
   * ONE role, for the Permissions page now that it lives on its own route
   * rather than inside the edit dialog — same reasoning as `adminUser`
   * alongside `adminUsers`. `roles.view`; the write stays behind
   * `roles.manage` on `adminSaveRole`.
   */
  async role(id: bigint): Promise<AdminRoleRowModel> {
    return this.reads.read('roles.one', { id }, [], async () => {
      const r = await this.prisma.role.findFirst({
        where: { id, deletedAt: null },
        select: {
          id: true,
          key: true,
          name: true,
          scope: true,
          description: true,
          isSystem: true,
          createdAt: true,
          _count: { select: { members: true, permissions: true } },
          permissions: {
            // An archived permission grants nothing — excluded here too, same
            // rule `loadRoles` and `AuthzService` already apply.
            where: { permission: { deletedAt: null } },
            select: { permissionId: true, permission: { select: { group: true } } },
          },
        },
      });
      if (!r) throw AppException.notFound('That role does not exist.');

      return {
        id: String(r.id),
        key: r.key,
        name: r.name,
        scope: r.scope,
        description: r.description ?? undefined,
        isSystem: r.isSystem,
        userCount: r._count.members,
        permissionCount: r._count.permissions,
        permissionGroups: [...new Set(r.permissions.map((p) => p.permission.group))].sort(),
        permissionIds: r.permissions.map((p) => String(p.permissionId)),
        createdAt: r.createdAt.toISOString(),
      };
    });
  }

  private static readonly PERM_SORTS: Record<
    string,
    (dir: 'asc' | 'desc') => Prisma.PermissionOrderByWithRelationInput
  > = {
    createdAt: (dir) => ({ createdAt: dir }),
    key: (dir) => ({ key: dir }),
    group: (dir) => ({ group: dir }),
    roles: (dir) => ({ roles: { _count: dir } }),
    // Total overrides (allow + deny). The split is shown per row but cannot be
    // ordered on separately — MySQL cannot ORDER BY a filtered relation count.
    usage: (dir) => ({ users: { _count: dir } }),
  };

  /** Cache policy — as `roles` above. TTL 24h, `admincount` namespace. */
  async permissions(
    args: AdminPermissionsArgs,
  ): Promise<AdminPermissionPageModel> {
    return this.reads.read(
      'permissions.list',
      {
        args,
        window: resolveDateWindow(args.datePreset, args.dateFrom, args.dateTo),
      },
      [],
      () => this.loadPermissions(args),
    );
  }

  private async loadPermissions(
    args: AdminPermissionsArgs,
  ): Promise<AdminPermissionPageModel> {
    const w = resolveDateWindow(args.datePreset, args.dateFrom, args.dateTo);
    // Archived roles/permissions live in the Archive section, not here.
    const where: Prisma.PermissionWhereInput = { deletedAt: null };
    if (w.gte || w.lt) {
      where.createdAt = { ...(w.gte && { gte: w.gte }), ...(w.lt && { lt: w.lt }) };
    }
    Object.assign(
      where,
      searchWhere<Prisma.PermissionWhereInput>(
        args.search,
        (q) => [
          { key: { contains: q } },
          { group: { contains: q } },
          { description: { contains: q } },
        ],
        (id) => ({ id }),
      ),
    );
    if (args.group) where.group = args.group;

    const total = await this.counts.count('permissions', where, () =>
      this.prisma.permission.count({ where }),
    );
    const { skip, take, info } = paginate(args, total);

    const rows = await this.prisma.permission.findMany({
      where,
      orderBy: orderBy(
        AdminAccessService.PERM_SORTS,
        args.sort,
        args.dir,
        'group',
      ),
      skip,
      take,
      select: {
        id: true,
        key: true,
        group: true,
        description: true,
        createdAt: true,
        _count: { select: { roles: true } },
      },
    });

    // Allow/deny counted with a GROUPED AGGREGATE, never by loading the rows.
    //
    // The obvious `users: { select: { effect: true } }` reads every
    // user_permissions row for every permission on the page just to call
    // `.length` on it. One permission held by 50,000 users means 50,000 rows
    // crossing the wire and landing in Node's heap to produce the number
    // "50000". It is correct at seed scale and a guaranteed OOM at real scale.
    //
    // One groupBy over the page's permission ids returns at most 2 rows per
    // permission (allow, deny) regardless of how many users are behind them.
    const ids = rows.map((r) => r.id);
    const effects = ids.length
      ? await this.prisma.userPermission.groupBy({
          by: ['permissionId', 'effect'],
          where: { permissionId: { in: ids } },
          _count: { _all: true },
        })
      : [];

    const tally = new Map<string, { allow: number; deny: number }>();
    for (const e of effects) {
      const k = String(e.permissionId);
      const cur = tally.get(k) ?? { allow: 0, deny: 0 };
      if (e.effect === 'allow') cur.allow = e._count._all;
      else cur.deny = e._count._all;
      tally.set(k, cur);
    }

    return {
      rows: rows.map((p) => {
        const { allow: allowCount, deny: denyCount } = tally.get(String(p.id)) ?? {
          allow: 0,
          deny: 0,
        };
        return {
          id: String(p.id),
          key: p.key,
          group: p.group,
          description: p.description ?? undefined,
          roleCount: p._count.roles,
          allowCount,
          denyCount,
          // Nothing references it: safe to delete, which is the only question
          // anyone actually asks of a permissions list.
          orphaned: p._count.roles === 0 && allowCount + denyCount === 0,
          createdAt: p.createdAt.toISOString(),
        };
      }),
      pageInfo: info,
    };
  }

  /**
   * Distinct groups, for the Permissions page's group filter.
   *
   * Cache policy — TTL 24h, `admincount` namespace, no arguments so exactly
   * one key. Permission groups are defined in the seed and change when the
   * application's feature set changes, i.e. on a deploy. Re-deriving them with
   * a `DISTINCT` on every page load was the clearest example of the gap this
   * pass closes.
   */
  async permissionGroups(): Promise<string[]> {
    return this.reads.read('permissions.groups', null, [], () =>
      this.loadPermissionGroups(),
    );
  }

  private async loadPermissionGroups(): Promise<string[]> {
    const rows = await this.prisma.permission.findMany({
      // An archived permission must not contribute a group to the filter, or
      // the dropdown offers a value that matches nothing.
      where: { deletedAt: null },
      distinct: ['group'],
      select: { group: true },
      orderBy: { group: 'asc' },
    });
    return rows.map((r) => r.group);
  }

  /**
   * All roles as {key,name,scope,permissionIds} — the Users page's role
   * filter options AND the edit form's roles/primary-role pickers.
   * `permissionIds` is what lets the Access tab show "total permissions from
   * roles ∪ overrides" without a second round trip per role selected.
   *
   * Cache policy — TTL 24h, `admincount` namespace, one key. This fires on
   * every visit to the Users screen and on every open of the user form, to
   * return a list that changes when someone creates a role or reassigns its
   * permissions (both bump `admincount` already — see `AdminCrudService`).
   */
  async roleOptions(): Promise<
    Array<{ id: string; key: string; name: string; scope: string; permissionIds: string[] }>
  > {
    return this.reads.read('roles.options', null, [], () =>
      this.loadRoleOptions(),
    );
  }

  private async loadRoleOptions(): Promise<
    Array<{ id: string; key: string; name: string; scope: string; permissionIds: string[] }>
  > {
    const rows = await this.prisma.role.findMany({
      // Assignment options. An archived role must never be OFFERED — granting
      // it would create members of a role that no screen lists.
      where: { deletedAt: null },
      orderBy: [{ scope: 'asc' }, { name: 'asc' }],
      select: {
        id: true,
        key: true,
        name: true,
        scope: true,
        // An archived permission grants nothing (AuthzService applies the
        // same rule at resolution time) — excluded here too, or the picker's
        // "total permissions" count would include one nobody actually holds.
        permissions: {
          where: { permission: { deletedAt: null } },
          select: { permissionId: true },
        },
      },
    });
    return rows.map((r) => ({
      id: String(r.id),
      key: r.key,
      name: r.name,
      scope: r.scope,
      permissionIds: r.permissions.map((p) => String(p.permissionId)),
    }));
  }
}
