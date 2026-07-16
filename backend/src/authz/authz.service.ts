import { Injectable } from '@nestjs/common';
import { PermissionEffect } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/**
 * RBAC + ABAC resolution. Effective permission set =
 *   (permissions granted by the user's role)
 *   ∪ (user-level ALLOW overrides)
 *   − (user-level DENY overrides)
 * ABAC deny always wins, so a role permission can be revoked for one user
 * without editing the role. (auth spec)
 */
@Injectable()
export class AuthzService {
  constructor(private readonly prisma: PrismaService) {}

  async getEffectivePermissions(userId: bigint): Promise<Set<string>> {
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
    return set;
  }

  async hasAll(userId: bigint, required: string[]): Promise<boolean> {
    if (required.length === 0) return true;
    const set = await this.getEffectivePermissions(userId);
    return required.every((p) => set.has(p));
  }
}
