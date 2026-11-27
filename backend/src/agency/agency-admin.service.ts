import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { AuthzService } from '../authz/authz.service';
import { ActivityService } from '../activity/activity.service';
import { AppException } from '../common/errors/app.exception';
import { AGENCY_MAX_MEMBERS, MerchantScopeService } from '../scope/merchant-scope.service';
import type {
  AgencyAttachResult,
  AgencyMemberPage,
  AgencyProfileModel,
  AgencySettingsInput,
} from './agency.models';

const MERCHANT_ROLE = 'merchant';
const AGENCY_ROLE = 'agency';

/**
 * Staff side of agencies (spec Part 4.2). Everything here is `agencies.manage`.
 *
 * CACHE POLICY (§5.1): none for reads — staff-only, a handful of hits a day,
 * every query is an indexed lookup (`agencies` PK, `idx_users_agency`,
 * `referral_codes.owner_user_id`). Every WRITE bumps the `agency` namespace,
 * which drops the member lists, branding and contact documents at once, plus
 * `admincount` for the cached Users list.
 *
 * CONCURRENCY: enable/disable lock the user row; attach locks the agency row
 * so two staff cannot push an agency past AGENCY_MAX_MEMBERS, and each user is
 * claimed with a conditional `UPDATE … WHERE agency_id IS NULL` so two agencies
 * cannot both win the same merchant.
 */
@Injectable()
export class AgencyAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly authz: AuthzService,
    private readonly scope: MerchantScopeService,
    private readonly activity: ActivityService,
  ) {}

  async profile(userId: bigint): Promise<AgencyProfileModel> {
    await this.assertUser(userId);
    const [agency, code, memberCount] = await Promise.all([
      this.prisma.agency.findUnique({ where: { userId } }),
      this.prisma.referralCode.findFirst({
        where: { ownerUserId: userId },
        select: { code: true },
      }),
      this.prisma.user.count({ where: { agencyId: userId, deletedAt: null } }),
    ]);
    return {
      userId: userId.toString(),
      isAgency: agency !== null,
      active: agency?.active ?? false,
      billingOnAgency: agency?.billingOnAgency ?? false,
      logoPath: agency?.logoPath ?? null,
      contactDial: agency?.contactDial ?? null,
      contactPhone: agency?.contactPhone ?? null,
      memberCount,
      code: code?.code ?? null,
      maxMembers: AGENCY_MAX_MEMBERS,
    };
  }

  async enable(userId: bigint, actorId: bigint): Promise<AgencyProfileModel> {
    await this.assertUser(userId);
    const code = await this.prisma.referralCode.findFirst({
      where: { ownerUserId: userId },
      select: { id: true },
    });
    if (!code) {
      // The branded link needs a code: make one (staff can rename it later).
      await this.prisma.referralCode.create({ data: { code: `agency${userId}`, ownerUserId: userId } });
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
      const user = await tx.user.findFirst({
        where: { id: userId, deletedAt: null },
        select: { agencyId: true, roles: { select: { role: { select: { id: true, key: true, scope: true } } } } },
      });
      if (!user) throw AppException.notFound('That user no longer exists.');
      if (user.roles.some((r) => r.role.scope === 'admin')) {
        throw AppException.validation('A staff account cannot be an agency.');
      }
      if (user.agencyId !== null) {
        throw AppException.validation('This account is a member of another agency. Detach it first.');
      }
      const agencyRole = await tx.role.findFirst({ where: { key: AGENCY_ROLE, deletedAt: null }, select: { id: true } });
      if (!agencyRole) throw AppException.validation('The agency role is missing — run roles:sync.');

      await tx.agency.upsert({
        where: { userId },
        create: { userId, active: true, createdBy: actorId },
        update: { active: true },
      });
      await this.swapRole(tx, userId, user.roles.map((r) => r.role), MERCHANT_ROLE, agencyRole.id, actorId);
    });
    await this.afterMembershipChange(userId);
    this.activity.record({
      action: 'agency.enabled',
      entityType: 'user',
      entityId: userId,
      summary: `Agency enabled for user #${userId}`,
      actorId,
    });
    return this.profile(userId);
  }

  async disable(userId: bigint, actorId: bigint): Promise<AgencyProfileModel> {
    await this.assertUser(userId);
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
      const row = await tx.agency.findUnique({ where: { userId }, select: { userId: true } });
      if (!row) throw AppException.validation('This account is not an agency.');
      const user = await tx.user.findFirst({
        where: { id: userId },
        select: { roles: { select: { role: { select: { id: true, key: true, scope: true } } } } },
      });
      const merchantRole = await tx.role.findFirst({ where: { key: MERCHANT_ROLE, deletedAt: null }, select: { id: true } });
      if (!merchantRole) throw AppException.validation('The merchant role is missing.');
      await tx.agency.update({ where: { userId }, data: { active: false } });
      await this.swapRole(tx, userId, (user?.roles ?? []).map((r) => r.role), AGENCY_ROLE, merchantRole.id, actorId);
    });
    await this.afterMembershipChange(userId);
    this.activity.record({
      action: 'agency.disabled',
      entityType: 'user',
      entityId: userId,
      summary: `Agency disabled for user #${userId}`,
      actorId,
    });
    return this.profile(userId);
  }

  /** Idempotent upsert of the editable fields. Dial and phone go together. */
  async saveSettings(input: AgencySettingsInput, actorId: bigint): Promise<AgencyProfileModel> {
    const userId = BigInt(input.userId);
    const dial = input.contactDial?.replace(/^\+/, '') || null;
    const phone = input.contactPhone?.trim() || null;
    if ((dial === null) !== (phone === null)) {
      throw AppException.validation('Enter both the dial code and the phone number, or neither.', {
        field: 'contactPhone',
      });
    }
    const existing = await this.prisma.agency.findUnique({ where: { userId } });
    if (!existing) throw AppException.validation('Enable the agency first.');
    const before = {
      billingOnAgency: existing.billingOnAgency,
      logoPath: existing.logoPath,
      contactPhone: existing.contactPhone,
    };
    await this.prisma.agency.update({
      where: { userId },
      data: {
        billingOnAgency: input.billingOnAgency,
        logoPath: input.logoPath === undefined ? existing.logoPath : input.logoPath,
        contactDial: dial,
        contactPhone: phone,
      },
    });
    await this.scope.bump(); // branding + contact documents
    this.activity.record({
      action: 'agency.settings_saved',
      entityType: 'user',
      entityId: userId,
      summary: `Agency settings saved for user #${userId}`,
      diff: {
        billingOnAgency: [before.billingOnAgency, input.billingOnAgency],
        contactPhone: [before.contactPhone, phone],
      },
      actorId,
    });
    return this.profile(userId);
  }

  async members(agencyId: bigint, search: string | null, page: number, pageSize: number): Promise<AgencyMemberPage> {
    const q = search?.trim();
    const where: Prisma.UserWhereInput = {
      agencyId,
      deletedAt: null,
      ...(q
        ? {
            OR: [
              { email: { contains: q } },
              { firstName: { contains: q } },
              { lastName: { contains: q } },
              { phone: { contains: q } },
            ],
          }
        : {}),
    };
    const take = Math.min(Math.max(pageSize, 1), 100);
    const [total, rows] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        orderBy: { id: 'desc' },
        skip: Math.max(page - 1, 0) * take,
        take,
        select: { id: true, firstName: true, lastName: true, email: true, phone: true },
      }),
    ]);
    return {
      total,
      items: rows.map((r) => ({
        id: r.id.toString(),
        name: `${r.firstName} ${r.lastName}`.trim(),
        email: r.email,
        phone: r.phone ?? null,
      })),
    };
  }

  /** Merchants with no agency yet — feeds the "Attach merchants" picker. */
  async attachable(search: string | null): Promise<AgencyMemberPage> {
    const q = search?.trim();
    const where: Prisma.UserWhereInput = {
      agencyId: null,
      deletedAt: null,
      roles: { some: { role: { key: MERCHANT_ROLE } }, none: { role: { scope: { in: ['admin', 'agency'] } } } },
      ...(q
        ? { OR: [{ email: { contains: q } }, { firstName: { contains: q } }, { lastName: { contains: q } }, { phone: { contains: q } }] }
        : {}),
    };
    const rows = await this.prisma.user.findMany({
      where,
      orderBy: { id: 'desc' },
      take: 20,
      select: { id: true, firstName: true, lastName: true, email: true, phone: true },
    });
    return {
      total: rows.length,
      items: rows.map((r) => ({
        id: r.id.toString(),
        name: `${r.firstName} ${r.lastName}`.trim(),
        email: r.email,
        phone: r.phone ?? null,
      })),
    };
  }

  /** Every agency (active or not) as a picker option — for the staff profile forms. A few rows. */
  async options(): Promise<{ id: string; label: string }[]> {
    const rows = await this.prisma.agency.findMany({ select: { userId: true, active: true }, orderBy: { userId: 'asc' }, take: 500 });
    if (rows.length === 0) return [];
    const users = await this.prisma.user.findMany({
      where: { id: { in: rows.map((r) => r.userId) } },
      select: { id: true, username: true, firstName: true, lastName: true },
    });
    const byId = new Map(users.map((u) => [u.id.toString(), u]));
    return rows.map((r) => {
      const u = byId.get(r.userId.toString());
      const name = u ? `${u.firstName} ${u.lastName}`.trim() || u.username : '';
      return { id: r.userId.toString(), label: `#${r.userId} ${name}${r.active ? '' : ' (disabled)'}`.trim() };
    });
  }

  async attach(agencyId: bigint, userIds: string[], actorId: bigint): Promise<AgencyAttachResult> {
    const ids = [...new Set(userIds.map((u) => BigInt(u)))];
    const skipped: string[] = [];
    let changed = 0;
    await this.prisma.$transaction(async (tx) => {
      // Serialises concurrent attaches to the SAME agency, so the cap holds.
      const row = await tx.$queryRaw<{ active: number }[]>`SELECT active FROM agencies WHERE user_id = ${agencyId} FOR UPDATE`;
      if (row.length === 0 || !row[0].active) {
        throw AppException.validation('That account is not an active agency.');
      }
      let count = await tx.user.count({ where: { agencyId, deletedAt: null } });
      for (const id of ids) {
        if (id === agencyId) {
          skipped.push(`${id}: an agency cannot be its own member`);
          continue;
        }
        if (count >= AGENCY_MAX_MEMBERS) {
          skipped.push(`${id}: agency is at the ${AGENCY_MAX_MEMBERS}-merchant limit`);
          continue;
        }
        // Conditional claim — only a live, agency-less, plain merchant.
        const res = await tx.user.updateMany({
          where: {
            id,
            agencyId: null,
            deletedAt: null,
            roles: { some: { role: { key: MERCHANT_ROLE } }, none: { role: { scope: { in: ['admin', 'agency'] } } } },
          },
          data: { agencyId },
        });
        if (res.count === 1) {
          changed++;
          count++;
        } else {
          skipped.push(`${id}: not a free merchant`);
        }
      }
    });
    if (changed > 0) await this.afterMembershipChange(agencyId);
    this.activity.record({
      action: 'agency.attached',
      entityType: 'user',
      entityId: agencyId,
      summary: `${changed} merchant(s) attached to agency #${agencyId}`,
      actorId,
    });
    return { changed, skipped };
  }

  async detach(agencyId: bigint, userIds: string[], actorId: bigint): Promise<AgencyAttachResult> {
    const ids = [...new Set(userIds.map((u) => BigInt(u)))];
    const res = await this.prisma.user.updateMany({
      where: { id: { in: ids }, agencyId },
      data: { agencyId: null },
    });
    const skipped = res.count === ids.length ? [] : ['Some accounts were not members of this agency.'];
    if (res.count > 0) await this.afterMembershipChange(agencyId);
    this.activity.record({
      action: 'agency.detached',
      entityType: 'user',
      entityId: agencyId,
      summary: `${res.count} merchant(s) detached from agency #${agencyId}`,
      actorId,
    });
    return { changed: res.count, skipped };
  }

  // ── helpers ────────────────────────────────────────────────────────────────

  /** Drop `fromKey` membership, add `toRoleId`, point the primary role at it. */
  private async swapRole(
    tx: Prisma.TransactionClient,
    userId: bigint,
    roles: { id: bigint; key: string }[],
    fromKey: string,
    toRoleId: bigint,
    actorId: bigint,
  ): Promise<void> {
    const from = roles.find((r) => r.key === fromKey);
    if (from) await tx.userRole.deleteMany({ where: { userId, roleId: from.id } });
    const has = await tx.userRole.findFirst({ where: { userId, roleId: toRoleId }, select: { userId: true } });
    if (!has) await tx.userRole.create({ data: { userId, roleId: toRoleId, assignedBy: actorId } });
    await tx.user.update({ where: { id: userId }, data: { roleId: toRoleId } });
  }

  /** Permissions, member lists, branding, contact and the cached Users list. */
  private async afterMembershipChange(agencyId: bigint): Promise<void> {
    await this.authz.invalidateUserPerms(agencyId);
    await this.scope.bump();
    await this.cache.bumpVersion('admincount');
  }

  private async assertUser(userId: bigint): Promise<void> {
    const u = await this.prisma.user.findFirst({ where: { id: userId, deletedAt: null }, select: { id: true } });
    if (!u) throw AppException.notFound('That user no longer exists.');
  }
}
