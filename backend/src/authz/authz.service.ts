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
 * - `authz:v{N}:perms:u{id}` — the resolved permission set, TTL 5min.
 *   Every guard check and me() reads THIS, so a user refreshing every second
 *   costs one Redis GET, not a 5-query MySQL chain per resolver.
 * - Invalidation: user-level grant/deny writes call `invalidateUserPerms`;
 *   role/role_permission writes call `invalidateAllPerms` (version bump —
 *   no wildcard scans). TTL is the safety net if an invalidation is missed.
 */
@Injectable()
export class AuthzService {
  private static readonly NS = 'authz';
  private static readonly PERMS_TTL_SEC = 300;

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

  /** The uncached 5-query resolution — runs only on cache miss. */
  private async loadEffectivePermissions(userId: bigint): Promise<string[]> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { roleId: true },
    });

    const [rolePerms, overrides] = await Promise.all([
      user?.roleId
        ? this.prisma.rolePermission.findMany({
            where: { roleId: user.roleId },
            select: { permission: { select: { key: true } } },
          })
        : Promise.resolve([]),
      this.prisma.userPermission.findMany({
        where: { userId },
        select: { effect: true, permission: { select: { key: true } } },
      }),
    ]);

    const set = new Set<string>(rolePerms.map((r) => r.permission.key));
    for (const o of overrides) {
      if (o.effect === PermissionEffect.allow) set.add(o.permission.key);
      else set.delete(o.permission.key);
    }
    return [...set];
  }

  async hasAll(userId: bigint, required: string[]): Promise<boolean> {
    if (required.length === 0) return true;
    const set = await this.getEffectivePermissions(userId);
    return required.every((p) => set.has(p));
  }

  /** Call after writing user_permissions or changing a user's role. */
  async invalidateUserPerms(userId: bigint): Promise<void> {
    await this.cache.del(await this.permsKey(userId));
  }

  /** Call after writing roles / role_permissions / permissions tables. */
  async invalidateAllPerms(): Promise<void> {
    await this.cache.bumpVersion(AuthzService.NS);
  }
}
