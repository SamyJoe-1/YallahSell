import { Injectable } from '@nestjs/common';
import { PermissionEffect } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';

/**
 * RBAC + ABAC resolution. Effective permission set =
 *   (permissions granted by the user's role)
 *   ∪ (user-level ALLOW overrides)
 *   − (user-level DENY overrides)
 * ABAC deny always wins, so a role permission can be revoked for one user
 * without editing the role. (auth spec)
 *
 * Caching (doctrine: reads hit Redis, not MySQL):
 * - `authz:v{N}:perms:u{id}` — the resolved permission set, TTL 24h.
 *   Every guard check and me() reads THIS, so a user refreshing every second
 *   costs one Redis GET, not a 5-query MySQL chain per resolver.
 * - Invalidation: user-level grant/deny writes call `invalidateUserPerms`;
 *   role/role_permission writes call `invalidateAllPerms` (version bump —
 *   no wildcard scans). TTL is the safety net if an invalidation is missed.
 *
 * WHY 24h AND NOT LONGER
 * This is the one namespace where a long TTL is a SECURITY decision, not a
 * performance one. Every other cached slice degrades to "a stale label"; this
 * one degrades to "a revoked admin still has admin". The invalidation path is
 * complete and tested, so 24h is the blast radius of a bug in it — a bad day,
 * not a standing hole. That is why permissions do not get the 7–30 day windows
 * the catalog and reference tiers get, even though roles change far less often
 * than products do.
 */
@Injectable()
export class AuthzService {
  private static readonly NS = 'authz';
  private static readonly PERMS_TTL_SEC = 86_400;

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}

  private async permsKey(userId: bigint): Promise<string> {
    const v = await this.cache.version(AuthzService.NS);
    return `authz:v${v}:perms:u${userId}`;
  }

  async getEffectivePermissions(userId: bigint): Promise<Set<string>> {
    const key = await this.permsKey(userId);
    const perms = await this.cache.getOrLoad(
      key,
      AuthzService.PERMS_TTL_SEC,
      () => this.loadEffectivePermissions(userId),
    );
    return new Set(perms);
  }

  /**
   * The uncached resolution — runs only on cache miss.
   *
   * Two queries, both driven by `user_roles`:
   *
   *   RBAC  union of the permissions of EVERY role the user holds. The union is
   *         the whole point of multi-role: Finance ∪ Support is a user who can
   *         do both, not a third hand-maintained role that duplicates the two
   *         and drifts the moment either is edited.
   *   ABAC  per-user overrides applied on top, DENY LAST so deny always wins.
   *         Order matters and is not incidental: allow-last would let a stale
   *         grant resurrect a permission an admin explicitly revoked.
   *
   * `users.role_id` is deliberately NOT read here. It is the primary-role
   * pointer for the JWT and the "signed in as" label; if it ever disagreed with
   * user_roles, permissions must follow the membership table, not the pointer.
   */
  private async loadEffectivePermissions(userId: bigint): Promise<string[]> {
    const [rolePerms, overrides] = await Promise.all([
      // One join through user_roles — not a per-role query. A user with six
      // roles must still cost one round trip, or the cache miss that happens
      // during a deploy becomes six times the load it was sized for.
      this.prisma.rolePermission.findMany({
        // An ARCHIVED role grants nothing. `user_roles` rows are deliberately
        // left intact when a role is archived — that is what lets a restore
        // return the role with all its members — so membership alone cannot be
        // the test. Without this clause, archiving a role would remove it from
        // every screen while its holders silently kept every permission it
        // carried, which is the worst possible outcome: an invisible grant.
        //
        // The permission itself is checked too: archiving a permission must
        // revoke it everywhere, not just hide it from the Permissions page.
        where: {
          role: { deletedAt: null, members: { some: { userId } } },
          permission: { deletedAt: null },
        },
        select: { permission: { select: { key: true } } },
      }),
      this.prisma.userPermission.findMany({
        // Same rule for per-user overrides. Note this filters ALLOW and DENY
        // alike: an archived permission cannot be denied either, because it no
        // longer exists to be reasoned about.
        where: { userId, permission: { deletedAt: null } },
        select: { effect: true, permission: { select: { key: true } } },
      }),
    ]);

    const set = new Set<string>(rolePerms.map((r) => r.permission.key));
    for (const o of overrides) {
      if (o.effect === PermissionEffect.allow) set.add(o.permission.key);
    }
    // Second pass: deny wins over both role grants and allow overrides,
    // regardless of the order rows came back in.
    for (const o of overrides) {
      if (o.effect === PermissionEffect.deny) set.delete(o.permission.key);
    }
    return [...set];
  }

  /** Any-of, for a resolver that accepts several alternative permissions. */
  async hasAny(userId: bigint, candidates: string[]): Promise<boolean> {
    if (candidates.length === 0) return true;
    const set = await this.getEffectivePermissions(userId);
    return candidates.some((p) => set.has(p));
  }

  async hasAll(userId: bigint, required: string[]): Promise<boolean> {
    if (required.length === 0) return true;
    const set = await this.getEffectivePermissions(userId);
    return required.every((p) => set.has(p));
  }

  /** Call after writing user_permissions or changing a user's role. */
  async invalidateUserPerms(userId: bigint): Promise<void> {
    const v = await this.cache.version(AuthzService.NS);
    // The cached me() snapshot embeds this user's permissions (key owned by
    // AuthService.meKey, same authz version). Dropping only the perms set left the sidebar
    // reading stale permissions for up to 24h after a user-level grant.
    await this.cache.del(await this.permsKey(userId), `auth:v${v}:me:u${userId}`);
  }

  /** Call after writing roles / role_permissions / permissions tables. */
  async invalidateAllPerms(): Promise<void> {
    await this.cache.bumpVersion(AuthzService.NS);
  }
}
